"""Generated and bundled fixtures, with separately measured controlled/native comparisons."""

import argparse
import asyncio
import json
import os
import signal
import subprocess
import sys
import tempfile
from pathlib import Path
from time import monotonic, sleep

MODES = ("quick", "optimised", "flaml-controlled", "flaml-native")
NAMES = (
    "Iris",
    "Breast Cancer",
    "Diabetes",
    "Synthetic 1000",
    "Synthetic 10000",
    "Synthetic 25000",
)


def fixture(name):
    import pandas as pd
    from sklearn.datasets import load_breast_cancer

    from tests.benchmark_training import fixtures

    if name == "Breast Cancer":
        data = load_breast_cancer()
        features = [f"x{i}" for i in range(data.data.shape[1])]
        frame = pd.DataFrame(data.data, columns=features)
        frame["target"] = data.target
        return frame, "classification", features, dict.fromkeys(features, "numerical")
    return next(item[1:] for item in fixtures() if item[0] == name)


async def studio(config, dataset, directory, schema, started):
    from app.training.executor import execute, supervised

    observations = []

    async def progress(stage, results):
        pass

    async def event(record):
        if record["status"] == "started":
            observations.append(record | {"status": "running"})
        else:
            observations[-1].update(record)

    result = await execute(
        config,
        dataset,
        directory,
        schema,
        progress,
        on_event=event,
        absolute_deadline=started + 120,
    )
    training_elapsed = monotonic() - started
    explanation = None
    if result["final"]:
        from uuid import uuid4

        output = directory.parent / "explanation"
        output.mkdir()
        try:
            explanation = await supervised(
                {
                    "stage": "explain",
                    "config": config.model_dump(mode="json"),
                    "dataset": str(dataset),
                    "directory": str(output),
                    "schema": schema,
                    "model_directory": str(directory),
                    "model_sha256": result["final"]["sha256"],
                    "model_bytes": result["final"]["artifact_bytes"],
                    "split_sha256": result["preparation"]["split"]["sha256"],
                    "explanation": {
                        "model_id": str(uuid4()),
                        "method": "shap" if config.task == "regression" else "permutation",
                    },
                },
                45,
            )
        except Exception as exc:
            explanation = {"error": str(exc)}
    return {
        "execution": result,
        "trials": observations,
        "explanation": explanation,
        "training_end_to_end_seconds": training_elapsed,
    }


def comparator(config, frame, schema, directory, mode, started):
    import hashlib
    import resource

    import joblib
    import numpy as np

    from app.training.evaluation import evaluate, split_indices, split_provenance
    from app.training.optimisation import aggregate, development_folds
    from app.training.search_space import SPACES
    from app.training.worker import fit_and_evaluate

    y = frame.pop(config.target)
    y = y.astype(str).to_numpy() if config.task == "classification" else y.to_numpy(dtype=float)
    splits = split_indices(y, config)
    development = splits["train"] + splits["validation"]
    test = splits["test"]
    direction = "min" if config.task == "regression" else "max"
    remaining = 120 - (monotonic() - started) - 25
    if mode == "flaml-controlled":
        from flaml import tune
        from flaml.tune.searcher import CFO

        folds = development_folds(y, splits, config)
        choices = [
            {
                "algorithm": algorithm,
                "parameters": {
                    name: tune.choice(list(values)) for name, values in SPACES[algorithm].items()
                },
            }
            for algorithm in config.algorithms
        ]
        outcomes = []

        def objective(candidate):
            algorithm = candidate["candidate"]["algorithm"]
            params = candidate["candidate"]["parameters"]
            scores = []
            for train, validation in folds:
                _, _, measured = fit_and_evaluate(
                    frame, y, train, validation, config, schema, algorithm, overrides=params
                )
                scores.append(measured["evaluation"]["metrics"])
            evaluation = aggregate(scores)
            value = evaluation["metrics"][config.metric]
            outcomes.append(
                {"algorithm": algorithm, "parameters": params, "evaluation": evaluation}
            )
            if value is None:
                raise ValueError("Undefined primary metric")
            return {"objective": value}

        space = {"candidate": tune.choice(choices)}
        initial = [
            {
                "candidate": {
                    "algorithm": algorithm,
                    "parameters": {
                        name: values[len(values) // 2] for name, values in SPACES[algorithm].items()
                    },
                }
            }
            for algorithm in config.algorithms
        ]
        analysis = tune.run(
            objective,
            config=space,
            metric="objective",
            mode=direction,
            search_alg=CFO(
                space=space,
                metric="objective",
                mode=direction,
                seed=config.seed,
                points_to_evaluate=initial,
                num_samples=5,
                time_budget_s=remaining,
            ),
            num_samples=5,
            time_budget_s=remaining,
            verbose=0,
            use_ray=False,
        )
        best = analysis.best_config["candidate"]
        model, predictions, final = fit_and_evaluate(
            frame,
            y,
            development,
            test,
            config,
            schema,
            best["algorithm"],
            final=True,
            overrides=best["parameters"],
        )
        selection = {
            "algorithm": best["algorithm"],
            "parameters": best["parameters"],
            "cv_objective": analysis.best_result["objective"],
            "attempted_trials": len(outcomes),
            "outcomes": outcomes,
        }
    else:
        from flaml import AutoML

        model = AutoML()
        # Native FLAML owns preprocessing and internal CV/selection. It receives development only.
        metric = (
            "rmse"
            if config.task == "regression"
            else ("f1" if len(np.unique(y)) == 2 else "macro_f1")
        )
        model.fit(
            X_train=frame.iloc[development],
            y_train=y[development],
            task=config.task,
            metric=metric,
            time_budget=remaining,
            max_iter=5,
            eval_method="cv",
            n_splits=3,
            n_jobs=1,
            seed=config.seed,
            estimator_list=["rf", "extra_tree"],
            log_file_name=str(directory / "flaml-native.log"),
            log_type="all",
            verbose=0,
        )
        predictions = model.predict(frame.iloc[test])
        classes = getattr(model, "classes_", None)
        probabilities = (
            model.predict_proba(frame.iloc[test]) if config.task == "classification" else None
        )
        final = {"evaluation": evaluate(config.task, y[test], predictions, probabilities, classes)}
        selection = {
            "algorithm": model.best_estimator,
            "parameters": model.best_config,
            "native_metric": metric,
            "native_validation_loss": model.best_loss,
        }
        log_path = directory / "flaml-native.log"
        if log_path.exists():
            count = 0
            for line in log_path.read_text().splitlines():
                try:
                    record = json.loads(line)
                except ValueError:
                    continue
                if isinstance(record, dict) and "record_id" in record:
                    count += 1
            selection["logged_trials"] = count
    path = directory / "model.joblib"
    joblib.dump(model, path, compress=3)
    if not 0 < path.stat().st_size <= 20_000_000:
        raise ValueError("Comparator model exceeded the same private artifact size limit.")
    with path.open("rb") as stream:
        checksum = hashlib.file_digest(stream, "sha256").hexdigest()
    with path.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != checksum:
            raise OSError("Comparator artifact checksum changed.")
    start = monotonic()
    reloaded = joblib.load(path)
    load_seconds = monotonic() - start
    start = monotonic()
    replay = reloaded.predict(frame.iloc[test])
    cold = monotonic() - start
    start = monotonic()
    for _ in range(3):
        reloaded.predict(frame.iloc[test])
    warm = (monotonic() - start) / 3
    return {
        "status": "completed",
        "selection": selection,
        "final": final,
        "split": split_provenance(splits, y, config),
        "artifact_bytes": path.stat().st_size,
        "sha256": checksum,
        "reload_verified": bool(np.array_equal(predictions, replay))
        if config.task == "classification"
        else bool(np.allclose(predictions, replay, rtol=1e-10, atol=1e-12)),
        "peak_rss_kib": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
        "model_load_seconds": load_seconds,
        "cold_prediction_seconds": cold,
        "warm_prediction_seconds": warm,
    }


def child(name, mode, directory):
    started = monotonic()
    import hashlib
    import resource
    from time import process_time
    from uuid import uuid4

    import duckdb

    from app.training.contracts import ExperimentConfig

    frame, task, features, schema = fixture(name)
    rows = len(frame)
    dataset = directory / "data.parquet"
    with duckdb.connect(config={"threads": "1", "memory_limit": "80MB"}) as connection:
        connection.register("fixture", frame)
        connection.execute("COPY fixture TO ? (FORMAT PARQUET)", [str(dataset)])
    with dataset.open("rb") as stream:
        dataset_sha256 = hashlib.file_digest(stream, "sha256").hexdigest()
    config = ExperimentConfig(
        name=name,
        dataset_id=uuid4(),
        dataset_version=1,
        target="target",
        task=task,
        metric="f1" if task == "classification" else "rmse",
        features=features,
        algorithms=["logistic", "classification_tree"]
        if task == "classification"
        else ["ridge", "regression_tree"],
        strategy="quick" if mode == "quick" else "optimised",
        budget_seconds=120,
    )
    work = directory / "work"
    work.mkdir()
    data = (
        asyncio.run(studio(config, dataset, work, schema, started))
        if mode in ("quick", "optimised")
        else comparator(config, frame, schema, work, mode, started)
    )
    print(
        json.dumps(
            {
                "name": name,
                "mode": mode,
                "rows": rows,
                "features": len(features),
                "dataset_sha256": dataset_sha256,
                "seed": config.seed,
                "metric": config.metric,
                "cpu_seconds": process_time(),
                "parent_peak_rss_kib": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
                "duration_seconds": monotonic() - started,
                **data,
            },
            allow_nan=False,
            default=str,
        )
    )


def run(name, mode):
    with tempfile.TemporaryDirectory() as temporary:
        root = Path(temporary)
        output = root / "stdout"
        started = monotonic()
        peak = 0
        scratch = 0
        reason = None
        with output.open("w") as stream:
            process = subprocess.Popen(
                [
                    sys.executable,
                    "-m",
                    "tests.benchmark_advanced",
                    "--child",
                    name,
                    mode,
                    str(root),
                ],
                stdout=stream,
                stderr=subprocess.DEVNULL,
                start_new_session=True,
            )
            try:
                while process.poll() is None:
                    try:
                        rss = next(
                            int(line.split()[1])
                            for line in Path(f"/proc/{process.pid}/status").read_text().splitlines()
                            if line.startswith("VmRSS:")
                        )
                        peak = max(peak, rss)
                    except (OSError, StopIteration):
                        pass
                    try:
                        scratch = max(
                            scratch,
                            sum(path.stat().st_size for path in root.rglob("*") if path.is_file()),
                        )
                    except FileNotFoundError:
                        pass
                    total_limit = 165 if mode in ("quick", "optimised") else 120
                    if (
                        peak > 340 * 1024
                        or scratch > 64 * 1024**2
                        or monotonic() - started > total_limit
                    ):
                        reason = "External memory, scratch or elapsed-time threshold exceeded."
                        os.killpg(process.pid, signal.SIGKILL)
                        break
                    sleep(0.05)
            finally:
                if process.poll() is None:
                    os.killpg(process.pid, signal.SIGKILL)
                process.wait()
        try:
            data = (
                json.loads(output.read_text().splitlines()[-1]) if process.returncode == 0 else {}
            )
        except (IndexError, ValueError):
            data = {}
        cgroup_peak = Path("/sys/fs/cgroup/memory.peak")
        print(
            json.dumps(
                {
                    "name": name,
                    "mode": mode,
                    "external_wall_seconds": monotonic() - started,
                    "external_peak_parent_rss_kib": peak,
                    "scratch_peak_bytes": scratch,
                    "cumulative_container_peak_bytes": int(cgroup_peak.read_text())
                    if cgroup_peak.exists()
                    else None,
                    "exit_code": process.returncode,
                    "failure": reason or ("Child failed" if not data else None),
                    **data,
                },
                allow_nan=False,
            ),
            flush=True,
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--child", nargs=3)
    parser.add_argument("--names", nargs="+", default=NAMES)
    parser.add_argument("--modes", nargs="+", default=MODES)
    args = parser.parse_args()
    if args.child:
        try:
            child(args.child[0], args.child[1], Path(args.child[2]))
        except Exception as exc:
            print(
                json.dumps(
                    {"status": "failed", "error_type": type(exc).__name__, "error": str(exc)[:500]}
                )
            )
    else:
        for name in args.names:
            for mode in args.modes:
                run(name, mode)
