import asyncio
from pathlib import Path
from uuid import uuid4

import numpy as np
import pandas as pd
import pytest
from scipy import sparse
from sklearn.datasets import load_diabetes, load_iris

from app.training.admission import assess
from app.training.contracts import ExperimentConfig
from app.training.evaluation import evaluate, split_indices
from app.training.executor import StageError, execute, supervised
from app.training.pipeline import REGISTRY, build_pipeline
from app.training.selection import choose_winner
from app.training.worker import fit_and_evaluate


def config(task="classification", **overrides):
    values = dict(
        name="Test experiment",
        dataset_id=uuid4(),
        dataset_version=1,
        target="target",
        task=task,
        metric="f1" if task == "classification" else "rmse",
        features=["x", "category"],
        algorithms=["logistic"] if task == "classification" else ["ridge"],
    )
    return ExperimentConfig(**(values | overrides))


def test_reproducible_nonoverlapping_stratified_partitions():
    y = np.array(["yes"] * 20 + ["no"] * 80)
    partitions = split_indices(y, config())
    assert partitions == split_indices(y, config())
    assert {name: len(indices) for name, indices in partitions.items()} == {
        "train": 60,
        "validation": 20,
        "test": 20,
    }
    assert sorted(sum(partitions.values(), [])) == list(range(100))
    assert [sum(y[index] == "yes") for index in partitions.values()] == [12, 4, 4]
    with pytest.raises(ValueError, match="class"):
        split_indices(np.array(["yes"] + ["no"] * 99), config())


@pytest.mark.parametrize(
    "overrides",
    [
        {"features": ["target"]},
        {"features": []},
        {"test_percent": 30},
        {"metric": "mae"},
        {"algorithms": ["ridge"]},
        {"budget_seconds": 121},
    ],
)
def test_invalid_configurations(overrides):
    with pytest.raises(ValueError):
        config(**overrides)


def test_preprocessing_leakage_and_unknown_categories():
    frame = pd.DataFrame(
        {
            "x": [1.0, 3.0, np.nan, 999.0, np.inf],
            "category": ["a", "b", None, "test-only", "unknown"],
        }
    )
    pipeline = build_pipeline(config(), {"x": "numerical", "category": "categorical"}, "logistic")
    prep = pipeline["preprocess"]
    transformed = prep.fit_transform(frame.iloc[:3])
    assert sparse.issparse(transformed)
    assert prep.named_transformers_["numeric"]["impute"].statistics_.tolist() == [2.0]
    encoder = prep.named_transformers_["categorical"]["encode"]
    assert set(encoder.categories_[0]) == {"a", "b"}
    assert np.isfinite(prep.transform(frame.iloc[3:]).toarray()).all()
    bounded = build_pipeline(
        config(max_categories=4), {"x": "numerical", "category": "categorical"}, "logistic"
    )
    wide = pd.DataFrame({"x": np.ones(50), "category": [str(i) for i in range(50)]})
    assert bounded["preprocess"].fit_transform(wide).shape[1] <= 5


@pytest.mark.parametrize("algorithm", ["baseline", *REGISTRY])
def test_registry_algorithms_real_data(algorithm):
    task = REGISTRY[algorithm].task if algorithm != "baseline" else "classification"
    dataset = load_iris() if task == "classification" else load_diabetes()
    frame = pd.DataFrame(dataset.data[:, :2], columns=["x", "second"])
    y = dataset.target.astype(str) if task == "classification" else dataset.target
    cfg = config(
        task,
        features=["x", "second"],
        algorithms=["logistic"] if task == "classification" else ["ridge"],
    )
    split = split_indices(y, cfg)
    _, _, result = fit_and_evaluate(
        frame,
        y,
        split["train"],
        split["validation"],
        cfg,
        {"x": "numerical", "second": "numerical"},
        algorithm,
    )
    assert result["evaluation"]["metrics"][cfg.metric] is not None
    assert result["prediction_rows"] == len(split["validation"])


def test_metrics_and_directions():
    result = evaluate(
        "classification",
        np.array(["no", "no", "yes", "yes"]),
        np.array(["no", "yes", "yes", "yes"]),
        np.array([[0.9, 0.1], [0.3, 0.7], [0.2, 0.8], [0.1, 0.9]]),
        np.array(["no", "yes"]),
        charts=True,
    )
    assert result["metrics"]["accuracy"] == 0.75
    assert result["metrics"]["precision"] == pytest.approx(2 / 3)
    assert result["metrics"]["recall"] == 1
    assert result["metrics"]["roc_auc"] == 1
    assert result["charts"]["positive_class"] == "yes"
    regression = evaluate("regression", np.array([0.0, 2.0, 4.0]), np.array([1.0, 2.0, 3.0]))
    assert regression["metrics"]["mae"] == pytest.approx(2 / 3)
    assert regression["metrics"]["mse"] == pytest.approx(2 / 3)
    assert regression["metrics"]["mape"] is None
    candidates = [
        {
            "algorithm": "ridge",
            "status": "completed",
            "evaluation": {"metrics": {"rmse": 2, "r2": 0.7}},
        },
        {
            "algorithm": "regression_tree",
            "status": "completed",
            "evaluation": {"metrics": {"rmse": 3, "r2": 0.8}},
        },
        {"algorithm": "regression_forest", "status": "failed"},
        {
            "algorithm": "baseline",
            "status": "completed",
            "evaluation": {"metrics": {"rmse": 1, "r2": 1}},
        },
    ]
    assert choose_winner(candidates, "rmse")["algorithm"] == "ridge"
    assert choose_winner(candidates, "r2")["algorithm"] == "regression_tree"
    candidates[1]["evaluation"]["metrics"]["rmse"] = 2
    assert choose_winner(candidates, "rmse")["algorithm"] == "ridge"


def test_admission_explicit_resource_decisions():
    columns = [
        {"name": name, "type": kind, "distinct": distinct, "missing": 0, "identifier": False}
        for name, kind, distinct in [
            ("x", "numerical", 100),
            ("category", "categorical", 700),
            ("target", "categorical", 2),
        ]
    ]
    assert assess(config(), columns, 1000, 5000, 5000).decision == "accepted_with_warnings"
    assert assess(config(profile="large"), columns, 1000, 5000, 5000).decision == "rejected"
    columns[1]["identifier"] = True
    assert assess(config(), columns, 1000, 5000, 5000).decision == "modification_recommended"


def test_subprocess_deadline(monkeypatch):
    original = asyncio.create_subprocess_exec
    children = []

    async def record(*args, **kwargs):
        child = await original(*args, **kwargs)
        children.append(child)
        return child

    monkeypatch.setattr(asyncio, "create_subprocess_exec", record)
    with pytest.raises(StageError, match="wall-clock"):
        asyncio.run(supervised({}, 0.001))
    assert children[0].returncode is not None
    assert not Path(f"/proc/{children[0].pid}").exists()


def test_final_test_values_do_not_change_candidate_fit_or_selection():
    frame = pd.DataFrame({"x": np.arange(100, dtype=float), "category": ["a", "b"] * 50})
    y = np.array([float(i * 3 + 2) for i in range(100)])
    cfg = config("regression", numeric_imputation="mean")
    schema = {"x": "numerical", "category": "categorical"}
    split = split_indices(y, cfg)
    pipeline, _, candidate = fit_and_evaluate(
        frame, y, split["train"], split["validation"], cfg, schema, "ridge"
    )
    altered = frame.copy()
    altered.loc[split["test"], "x"] = 100000
    altered.loc[split["test"], "category"] = "held-out-only"
    altered_y = y.copy()
    altered_y[split["test"]] = -100000
    repeat, _, unchanged = fit_and_evaluate(
        altered, altered_y, split["train"], split["validation"], cfg, schema, "ridge"
    )
    assert candidate["evaluation"]["metrics"] == unchanged["evaluation"]["metrics"]
    assert np.array_equal(pipeline["estimator"].coef_, repeat["estimator"].coef_)
    development = split["train"] + split["validation"]
    final, _, _ = fit_and_evaluate(
        altered, altered_y, development, split["test"], cfg, schema, "ridge", final=True
    )
    assert final["preprocess"].named_transformers_["numeric"]["impute"].statistics_[
        0
    ] == pytest.approx(frame.iloc[development].x.mean())
    assert (
        "held-out-only"
        not in final["preprocess"].named_transformers_["categorical"]["encode"].categories_[0]
    )


def test_executor_isolates_candidate_failure_and_never_publishes_failed_refit(
    monkeypatch, tmp_path
):
    async def fake_stage(payload, seconds):
        if payload["stage"] == "prepare":
            return {"split": {"sizes": {"train": 60, "validation": 20, "test": 20}}}
        if payload["stage"] == "final":
            raise StageError("failed", "Simulated artifact publication error.")
        if payload["algorithm"] == "classification_tree":
            raise StageError("timed_out", "Candidate deadline exceeded.")
        return {
            "evaluation": {"metrics": {"f1": 0.2 if payload["algorithm"] == "baseline" else 0.8}}
        }

    async def update(stage, results):
        pass

    monkeypatch.setattr("app.training.executor.supervised", fake_stage)
    cfg = config(algorithms=["classification_tree", "logistic"])
    result = asyncio.run(execute(cfg, tmp_path / "unused", tmp_path, {}, update))
    assert result["status"] == "failed"
    assert result["winner"] == "logistic"
    assert result["final"] is None
    assert result["candidates"][1]["status"] == "timed_out"
    assert result["candidates"][2]["outperforms_baseline"] is True
    assert not list(tmp_path.iterdir())


@pytest.mark.parametrize(("budget", "prepare_cap"), [(20, 12), (90, 20)])
def test_split_preparation_preserves_finalization_budget(
    monkeypatch, tmp_path, budget, prepare_cap
):
    observed = []

    async def fake_stage(payload, seconds):
        assert payload["stage"] == "prepare"
        observed.append(seconds)
        raise StageError("timed_out", "Simulated preparation timeout.")

    async def update(stage, results):
        pass

    monkeypatch.setattr("app.training.executor.supervised", fake_stage)
    cfg = config(budget_seconds=budget)
    result = asyncio.run(execute(cfg, tmp_path / "unused", tmp_path, {}, update))
    assert result["status"] == "failed" and result["failure_code"] == "TRAINING_TIMEOUT"
    assert len(observed) == 1 and prepare_cap - 0.5 <= observed[0] <= prepare_cap
