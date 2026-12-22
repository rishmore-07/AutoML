import asyncio
from uuid import uuid4

import duckdb
import numpy as np
import pandas as pd
import pytest

from app.training.contracts import ExperimentConfig
from app.training.evaluation import split_indices
from app.training.executor import execute, supervised
from app.training.optimisation import development_folds
from app.training.search_space import SPACES, validate_parameters


def configuration(task="classification", **overrides):
    return ExperimentConfig.model_validate(
        {
            "name": "Advanced fixture",
            "dataset_id": str(uuid4()),
            "dataset_version": 1,
            "target": "target",
            "task": task,
            "metric": "f1" if task == "classification" else "rmse",
            "features": ["x", "category"],
            "algorithms": ["logistic", "classification_tree"]
            if task == "classification"
            else ["ridge", "regression_tree"],
            "strategy": "optimised",
            "trial_budget": 3,
            "budget_seconds": 90,
            **overrides,
        }
    )


def test_advanced_contract_and_search_bounds():
    for algorithm, space in SPACES.items():
        valid = {name: values[0] for name, values in space.items()}
        assert validate_parameters(algorithm, valid) == valid
        with pytest.raises(ValueError):
            validate_parameters(algorithm, valid | {"n_jobs": 99})
    with pytest.raises(ValueError):
        configuration(trial_budget=6)
    with pytest.raises(ValueError):
        configuration(cv_folds=4)


def test_development_folds_exclude_test():
    y = np.array(["a", "b"] * 60)
    config = configuration()
    splits = split_indices(y, config)
    folds = development_folds(y, splits, config)
    assert folds == development_folds(y, splits, config)
    development = set(splits["train"] + splits["validation"])
    assert sorted(index for _, val in folds for index in val) == sorted(development)
    for train, validation in folds:
        assert not set(train) & set(validation)
        assert set(train) | set(validation) == development


def test_rare_class_and_undefined_fold_are_explicit():
    from app.training.optimisation import aggregate

    config = configuration()
    y = np.array(["a"] * 8 + ["b"] * 2)
    with pytest.raises(ValueError, match="class counts"):
        development_folds(
            y, {"train": list(range(5)) + [8], "validation": [5, 9], "test": [6, 7]}, config
        )
    assert aggregate([{"f1": 0.5}, {"f1": None}])["metrics"]["f1"] is None


@pytest.mark.parametrize("task,sampler", [("classification", "random"), ("regression", "tpe")])
def test_actual_optimisation_and_explanation(tmp_path, task, sampler):
    config = configuration(task, sampler=sampler)
    frame = pd.DataFrame(
        {
            "x": np.arange(150) % 15,
            "category": ["group-" + str(i % 3) for i in range(150)],
            "target": ["no" if i % 15 < 7 else "yes" for i in range(150)]
            if task == "classification"
            else np.arange(150) % 15 * 2.0,
        }
    )
    dataset = tmp_path / "data.parquet"
    with duckdb.connect() as connection:
        connection.register("fixture", frame)
        connection.execute("COPY fixture TO ? (FORMAT PARQUET)", [str(dataset)])
    directory = tmp_path / "training"
    directory.mkdir()
    history = []
    schema = {"x": "numerical", "category": "categorical"}

    async def progress(stage, candidates):
        pass

    async def event(observation):
        if observation["status"] == "started":
            history.append(observation | {"status": "running"})
        else:
            history[-1].update(observation)

    result = asyncio.run(execute(config, dataset, directory, schema, progress, on_event=event))
    assert result["status"] == "completed", result
    assert len(history) == 3
    assert [item["algorithm"] for item in history] == [*config.algorithms, config.algorithms[0]]
    assert result["final"]["reload_verified"]
    assert result["preparation"]["split"]["cv"]["folds"] == 3
    assert all(item["status"] in {"completed", "pruned"} for item in history)
    metadata = result["final"]
    explanation = tmp_path / "explanation"
    explanation.mkdir()
    payload = {
        "stage": "explain",
        "config": config.model_dump(mode="json"),
        "dataset": str(dataset),
        "directory": str(explanation),
        "schema": schema,
        "model_directory": str(directory),
        "model_sha256": metadata["sha256"],
        "model_bytes": metadata["artifact_bytes"],
        "split_sha256": result["preparation"]["split"]["sha256"],
        "explanation": {"model_id": str(uuid4()), "method": "permutation"},
    }
    measurement = asyncio.run(supervised(payload, 60))
    assert measurement["artifact_bytes"] > 0
    payload["explanation"]["method"] = "shap"
    measurement = asyncio.run(supervised(payload, 60))
    assert measurement["method"] == "shap"
    payload["model_sha256"] = "0" * 64
    from app.training.executor import StageError

    with pytest.raises(StageError):
        asyncio.run(supervised(payload, 60))


@pytest.mark.parametrize(
    "algorithm",
    [
        "classification_tree",
        "classification_forest",
        "regression_tree",
        "regression_forest",
    ],
)
def test_native_tree_shap_grouped_additivity(algorithm):
    from app.training.explanation import shap_values
    from app.training.pipeline import build_pipeline

    task = "classification" if algorithm.startswith("classification") else "regression"
    config = configuration(task, algorithms=[algorithm])
    frame = pd.DataFrame({"x": np.arange(100) % 10, "category": ["a", "b"] * 50})
    y = np.where(frame.x > 4, "yes", "no") if task == "classification" else frame.x.to_numpy() * 2.0
    schema = {"x": "numerical", "category": "categorical"}
    pipeline = build_pipeline(config, schema, algorithm).fit(frame.iloc[:80], y[:80])
    result = shap_values(pipeline, frame.iloc[80:], frame.iloc[:24], schema, config)
    assert result["local"]["additivity_verified"]
    assert [row["feature"] for row in result["global"]] == config.features
    assert result["output_scale"] == ("probability" if task == "classification" else "prediction")
    assert np.isclose(
        result["local"]["base_value"]
        + sum(item["contribution"] for item in result["local"]["contributions"]),
        result["local"]["output"],
        rtol=1e-4,
        atol=1e-5,
    )
