"""Single bounded ML stage. Input is constructed by the application, never by users."""

import hashlib
import json
import resource
import sys
from importlib.metadata import version
from pathlib import Path
from time import perf_counter, process_time

import duckdb
import joblib
import numpy as np
from threadpoolctl import threadpool_limits

from app.training.admission import ARTIFACT_BYTES
from app.training.contracts import ExperimentConfig
from app.training.evaluation import SplitError, evaluate, split_indices, split_provenance
from app.training.pipeline import build_pipeline


def load_data(path: Path, directory: Path, config: ExperimentConfig):
    with duckdb.connect(
        config={
            "threads": "1",
            "memory_limit": "80MB",
            "max_temp_directory_size": "32MB",
            "temp_directory": str(directory / "spill"),
            "preserve_insertion_order": "true",
        }
    ) as connection:
        fields = ", ".join(
            '"' + name.replace('"', '""') + '"' for name in [*config.features, config.target]
        )
        frame = connection.execute(f"SELECT {fields} FROM read_parquet(?)", [str(path)]).df()
    target = frame.pop(config.target)
    if target.isna().any():
        raise ValueError("The target contains missing values.")
    if config.task == "classification":
        y = target.astype(str).to_numpy()
        if any(len(label) > 160 for label in y):
            raise ValueError("Classification labels must be at most 160 characters.")
    else:
        y = target.to_numpy(dtype=float)
        if not np.all(np.isfinite(y)):
            raise ValueError("The target contains non-finite values.")
    return frame, y


def fit_and_evaluate(
    frame, y, train, validation, config, schema, algorithm, final=False, overrides=None
):
    pipeline = build_pipeline(config, schema, algorithm, overrides)
    started = perf_counter()
    transformed = pipeline["preprocess"].fit_transform(frame.iloc[train])
    preprocess_seconds = perf_counter() - started
    fit_started = perf_counter()
    pipeline["estimator"].fit(transformed, y[train])
    fit_seconds = perf_counter() - fit_started
    del transformed
    predict_started = perf_counter()
    predicted = pipeline.predict(frame.iloc[validation])
    prediction_seconds = perf_counter() - predict_started
    classes = getattr(pipeline, "classes_", None)
    probabilities = (
        pipeline.predict_proba(frame.iloc[validation]) if config.task == "classification" else None
    )
    evaluation = evaluate(
        config.task, y[validation], predicted, probabilities, classes, charts=final
    )
    return (
        pipeline,
        predicted,
        {
            "evaluation": evaluation,
            "preprocessing_seconds": preprocess_seconds,
            "fit_seconds": fit_seconds,
            "prediction_seconds": prediction_seconds,
            "prediction_rows": len(validation),
            "duration_seconds": perf_counter() - started,
            "hyperparameters": pipeline["estimator"].get_params(deep=False),
        },
    )


def run_stage(payload: dict) -> dict:
    config = ExperimentConfig.model_validate(payload["config"])
    directory = Path(payload["directory"])
    started, cpu = perf_counter(), process_time()
    frame, y = load_data(Path(payload["dataset"]), directory, config)
    load_seconds = perf_counter() - started
    split_file = directory / "split.json"
    stage = payload["stage"]
    if stage == "explain":
        from app.training.explanation import explain

        result = explain(frame, y, config, payload, directory)
    elif stage == "optimise":
        from app.training.optimisation import optimise

        result = optimise(frame, y, config, payload, directory)
    elif stage == "prepare":
        split_started = perf_counter()
        splits = split_indices(y, config)
        split_file.write_text(json.dumps(splits, sort_keys=True), encoding="utf-8")
        result = {
            "split": split_provenance(splits, y, config),
            "warnings": [],
            "split_seconds": perf_counter() - split_started,
        }
        if config.task == "classification":
            counts = list(result["split"]["development_class_counts"]["train"].values())
            if max(counts) / min(counts) >= 4:
                result["warnings"].append(
                    "Training classes are imbalanced. Consider balanced class weights and F1 or balanced accuracy."
                )
    else:
        splits = json.loads(split_file.read_text(encoding="utf-8"))
        final = stage == "final"
        train = splits["train"] + splits["validation"] if final else splits["train"]
        validation = splits["test"] if final else splits["validation"]
        pipeline, predictions, result = fit_and_evaluate(
            frame,
            y,
            train,
            validation,
            config,
            payload["schema"],
            payload["algorithm"],
            final,
            payload.get("parameters"),
        )
        if final:
            if config.task == "classification":
                labels, counts = np.unique(y[validation], return_counts=True)
                result["test_class_counts"] = dict(
                    zip(labels.tolist(), counts.tolist(), strict=True)
                )
            artifact = directory / "pipeline.joblib"
            serialization_started = perf_counter()
            joblib.dump(pipeline, artifact, compress=3)
            serialization_seconds = perf_counter() - serialization_started
            size = artifact.stat().st_size
            if not 0 < size <= ARTIFACT_BYTES:
                raise ValueError("Fitted pipeline exceeds the private artifact size limit.")
            with artifact.open("rb") as stream:
                checksum = hashlib.file_digest(stream, "sha256").hexdigest()
            # Integrity check before deserializing the trusted, freshly generated artifact.
            with artifact.open("rb") as stream:
                if hashlib.file_digest(stream, "sha256").hexdigest() != checksum:
                    raise OSError("Fitted pipeline integrity check failed.")
            load_started = perf_counter()
            reloaded = joblib.load(artifact)
            model_load_seconds = perf_counter() - load_started
            cold_started = perf_counter()
            replay = reloaded.predict(frame.iloc[validation])
            cold_prediction_seconds = perf_counter() - cold_started
            matches = (
                np.array_equal(predictions, replay)
                if config.task == "classification"
                else np.allclose(predictions, replay, rtol=1e-10, atol=1e-12)
            )
            if not matches:
                raise ValueError("Reloaded pipeline did not reproduce held-out predictions.")
            warm_started = perf_counter()
            for _ in range(3):
                reloaded.predict(frame.iloc[validation])
            warm_prediction_seconds = (perf_counter() - warm_started) / 3
            result.update(
                serialization_seconds=serialization_seconds,
                verification_seconds=perf_counter() - serialization_started - serialization_seconds,
                artifact_bytes=size,
                sha256=checksum,
                reload_verified=True,
                model_load_seconds=model_load_seconds,
                cold_prediction_seconds=cold_prediction_seconds,
                warm_prediction_seconds=warm_prediction_seconds,
                dependencies={
                    name: version(name)
                    for name in (
                        "scikit-learn",
                        "numpy",
                        "pandas",
                        "scipy",
                        "duckdb",
                        "joblib",
                        "threadpoolctl",
                    )
                },
            )
    result.update(
        dataset_load_seconds=load_seconds,
        stage_seconds=perf_counter() - started,
        cpu_seconds=process_time() - cpu,
        peak_rss_kib=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
    )
    return result


def main():
    resource.setrlimit(resource.RLIMIT_FSIZE, (ARTIFACT_BYTES, ARTIFACT_BYTES))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    try:
        with threadpool_limits(limits=1):
            result = run_stage(json.load(sys.stdin))
        print(json.dumps({"result": result}, allow_nan=False))
    except SplitError as exc:
        print(json.dumps({"error": str(exc)}))
    except (ValueError, OSError, MemoryError):
        # Errors may contain data values, so only emit a generic, actionable diagnostic.
        print(
            json.dumps(
                {
                    "error": "Stage failed. Check target values, split class counts, feature types and resource limits."
                }
            )
        )


if __name__ == "__main__":
    main()
