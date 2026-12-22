"""Run Phase 3 fixtures through the actual authenticated durable API and worker."""

import argparse
import asyncio
import json
import math
import os
import statistics
import tempfile
from datetime import datetime
from pathlib import Path
from time import perf_counter

import httpx
import joblib
from sqlalchemy import select

from app.core.config import Settings
from app.core.local_identity import issue_token
from app.database.engine import create_database_engine
from app.database.session import create_session_factory
from app.models.training import Experiment, Job, ModelVersion
from app.models.workspace import Dataset
from app.storage import LocalStorage, file_checksum
from app.training.contracts import ExperimentConfig
from app.training.evaluation import evaluate
from app.training.worker import load_data
from tests.benchmark_training import fixtures

NAME = "Durable benchmark verification"


def summary(samples):
    return {
        name: {
            "n": len(values),
            "median_ms": round(statistics.median(values), 3),
            "p95_ms": round(sorted(values)[max(0, (95 * len(values) + 99) // 100 - 1)], 3),
        }
        for name, values in samples.items()
        if values
    }


async def call(client, method, route, expected=200, **kwargs):
    response = await client.request(method, route, **kwargs)
    if response.status_code != expected:
        raise RuntimeError(
            f"{method} {route.rsplit('/', 1)[-1]} returned {response.status_code}: {response.text[:300]}"
        )
    return response.json()


async def probe(client, routes, samples):
    async def one(name, route):
        started = perf_counter()
        await call(client, "GET", route)
        samples.setdefault(name, []).append((perf_counter() - started) * 1000)

    await asyncio.gather(*(one(name, route) for name, route in routes.items()))


async def run(client, quick=False, advanced=False):
    project = await call(client, "POST", "/api/v1/projects", 201, json={"name": NAME})
    base = "/api/v1/projects/" + project["id"]
    for name, frame, task, features, _ in fixtures():
        raw = frame.to_csv(index=False).encode()
        dataset = await call(
            client,
            "POST",
            base + "/datasets/upload",
            201,
            params={"filename": name.replace(" ", "-") + ".csv"},
            content=raw,
        )
        dataset_path = base + "/datasets/" + dataset["id"]
        routes = {
            "health": "/health",
            "ready": "/ready",
            "projects": "/api/v1/projects",
            "datasets": base + "/datasets",
            "history": base + "/experiments",
        }
        profiling = asyncio.create_task(call(client, "POST", dataset_path + "/profile"))
        profile_latencies = {}
        while not profiling.done():
            await probe(client, routes, profile_latencies)
            await asyncio.sleep(0.05)
        profile = await profiling
        await call(
            client, "PATCH", dataset_path + "/target", json={"column": "target", "task": task}
        )
        config = {
            "name": name,
            "dataset_id": dataset["id"],
            "dataset_version": 1,
            "target": "target",
            "task": task,
            "metric": "f1" if task == "classification" else "rmse",
            "features": features,
            "algorithms": ["logistic", "classification_tree"]
            if task == "classification"
            else ["ridge", "regression_tree"],
            "budget_seconds": 120,
        }
        if advanced:
            config.update(strategy="optimised", sampler="random", trial_budget=3, cv_folds=3)
        experiment = await call(client, "POST", base + "/experiments", 201, json=config)
        detail = base + "/experiments/" + experiment["id"]
        idle, active = {}, {}
        for _ in range(10):
            await probe(client, routes | {"experiment": detail}, idle)
        started = perf_counter()
        submitted = await call(client, "POST", detail + "/start", 202)
        latency = (perf_counter() - started) * 1000
        job_id = submitted["job"]["id"]
        job_path = base + "/jobs/" + job_id
        competitor_path = None
        cancellation_ms = None
        competing_processing = {}
        if name == "Iris":
            competitor = await call(
                client,
                "POST",
                base + "/experiments",
                201,
                json=config | {"name": "Concurrency cancellation probe"},
            )
            other = await call(
                client, "POST", base + "/experiments/" + competitor["id"] + "/start", 202
            )
            competitor_path = base + "/jobs/" + other["job"]["id"]
        while True:
            job = await call(client, "GET", job_path)
            if job["status"] not in {
                "queued",
                "claimed",
                "running",
                "retry_wait",
                "cancel_requested",
            }:
                break
            if perf_counter() - started > 150:
                raise RuntimeError("Durable benchmark exceeded its client deadline")
            if job["status"] == "running":
                if competitor_path:
                    other = await call(client, "GET", competitor_path)
                    assert other["status"] == "queued", "Global slot allowed overlapping executions"
                    t0 = perf_counter()
                    cancelled = await call(client, "POST", competitor_path + "/cancel")
                    cancellation_ms = (perf_counter() - t0) * 1000
                    assert cancelled["job"]["status"] == "cancelled"
                    competitor_path = None
                    for label, method, route, arguments in (
                        ("preview", "GET", dataset_path + "/preview", {}),
                        ("profile", "POST", dataset_path + "/profile", {}),
                        (
                            "upload",
                            "POST",
                            base + "/datasets/upload",
                            {"params": {"filename": "competing.csv"}, "content": b"x,y\n1,2\n"},
                        ),
                    ):
                        t0 = perf_counter()
                        rejected = await call(client, method, route, 429, **arguments)
                        assert rejected["error"]["code"] == "PROCESSING_BUSY"
                        competing_processing[label] = round((perf_counter() - t0) * 1000, 3)
                await probe(client, routes | {"experiment": detail, "job": job_path}, active)
            await asyncio.sleep(0.25)
        full = await call(client, "GET", detail)
        if job["status"] != "completed" or not full["model"]["reload_verified"]:
            raise RuntimeError(
                f"Benchmark {name} failed: {job['status']} {job.get('failure_message')}"
            )
        training_elapsed = perf_counter() - started
        for _ in range(5):
            await probe(client, {"job": job_path}, idle)
        result = job["result"]
        explanation_measurement = None
        explanation_latencies = {}
        if advanced:
            method = "permutation" if task == "classification" else "shap"
            explanation = await call(
                client,
                "POST",
                detail + "/explanations",
                202,
                json={
                    "model_id": full["model"]["id"],
                    "method": method,
                },
            )
            explanation_path = base + "/jobs/" + explanation["id"]
            explanation_started = perf_counter()
            while True:
                explanation = await call(client, "GET", explanation_path)
                if explanation["status"] not in {
                    "queued",
                    "claimed",
                    "running",
                    "retry_wait",
                    "cancel_requested",
                }:
                    break
                if perf_counter() - explanation_started > 90:
                    raise RuntimeError("Explanation benchmark client deadline exceeded")
                if explanation["status"] == "running":
                    await probe(
                        client, routes | {"explanation": explanation_path}, explanation_latencies
                    )
                await asyncio.sleep(0.25)
            assert explanation["status"] == "completed", explanation
            artifact = await call(
                client, "GET", detail + "/explanations/" + explanation["id"] + "/result"
            )
            explanation_measurement = explanation["result"] | {
                "sample_rows": artifact["sample_rows"],
                "method": method,
                "elapsed_seconds": perf_counter() - explanation_started,
            }
        stages = [result["preparation"], *result["candidates"], result["final"]]
        measures = [
            {
                key: stage.get(key)
                for key in (
                    "algorithm",
                    "status",
                    "dataset_load_seconds",
                    "split_seconds",
                    "preprocessing_seconds",
                    "fit_seconds",
                    "prediction_seconds",
                    "stage_seconds",
                    "cpu_seconds",
                    "subprocess_wall_seconds",
                    "startup_overhead_seconds",
                    "serialization_seconds",
                    "verification_seconds",
                    "peak_rss_kib",
                    "sampled_peak_work_bytes",
                    "artifact_bytes",
                    "reload_verified",
                )
            }
            | {"metrics": stage.get("evaluation", {}).get("metrics")}
            for stage in stages
        ]
        print(
            json.dumps(
                {
                    "name": name,
                    "rows": len(frame),
                    "features": len(features),
                    "raw_bytes": len(raw),
                    "parquet_bytes": dataset["processed_bytes"],
                    "profile_seconds": profile["statistics"]["profile_seconds"],
                    "submission_ms": latency,
                    "queued_cancellation_ms": cancellation_ms,
                    "competing_processing_429_ms": competing_processing,
                    "queue_seconds": (
                        datetime.fromisoformat(job["started_at"])
                        - datetime.fromisoformat(job["created_at"])
                    ).total_seconds(),
                    "elapsed_seconds": training_elapsed,
                    "execution_seconds": result["duration_seconds"],
                    "winner": result["winner"],
                    "split": result["preparation"]["split"],
                    "stages": measures,
                    "idle_api": summary(idle),
                    "active_api": summary(active),
                    "profiling_api": summary(profile_latencies),
                    "model_sha256": full["model"]["sha256"],
                    "optimisation": result.get("optimisation"),
                    "trials": job.get("trial_history", []),
                    "explanation": explanation_measurement,
                    "explanation_api": summary(explanation_latencies),
                },
                allow_nan=False,
            ),
            flush=True,
        )
        if (quick or advanced) and name == "Diabetes":
            return

    largest = await call(
        client,
        "POST",
        base + "/experiments",
        201,
        json=config
        | {
            "name": "Synthetic 25000 three candidates",
            "algorithms": ["logistic", "classification_tree", "classification_forest"],
        },
    )
    detail = base + "/experiments/" + largest["id"]
    started = perf_counter()
    submitted = await call(client, "POST", detail + "/start", 202)
    submission_ms = (perf_counter() - started) * 1000
    while True:
        item = await call(client, "GET", detail)
        if item["job"]["status"] not in {
            "queued",
            "claimed",
            "running",
            "cancel_requested",
            "retry_wait",
        }:
            break
        if perf_counter() - started > 150:
            raise RuntimeError("Largest benchmark exceeded its client deadline")
        await asyncio.sleep(0.25)
    assert item["job"]["status"] == "completed" and item["model"]["reload_verified"], item["job"][
        "stage"
    ]
    result = item["job"]["result"]
    print(
        json.dumps(
            {
                "name": "Synthetic 25000 three candidates",
                "rows": len(frame),
                "features": len(features),
                "submission_ms": submission_ms,
                "elapsed_seconds": perf_counter() - started,
                "winner": result["winner"],
                "validation": [
                    {
                        "algorithm": candidate["algorithm"],
                        "status": candidate["status"],
                        "metrics": candidate.get("evaluation", {}).get("metrics"),
                        "fit_seconds": candidate.get("fit_seconds"),
                        "peak_rss_kib": candidate.get("peak_rss_kib"),
                    }
                    for candidate in result["candidates"]
                ],
                "final_metrics": item["model"]["evaluation"]["metrics"],
                "peak_rss_kib": item["model"]["peak_rss_kib"],
                "artifact_bytes": item["model"]["artifact_bytes"],
                "reload_verified": item["model"]["reload_verified"],
            }
        ),
        flush=True,
    )


async def check_persisted(client, quick=False, advanced=False):
    projects = await call(client, "GET", "/api/v1/projects")
    project = next(item for item in projects["items"] if item["name"] == NAME)
    results = await call(client, "GET", f"/api/v1/projects/{project['id']}/experiments")
    completed = [item for item in results["items"] if item["job"]["status"] == "completed"]
    expected = 2 if quick or advanced else 6
    assert len(completed) == expected and len(results["items"]) == expected + 1
    assert all(item["model"]["reload_verified"] for item in completed)
    assert sum(item["job"]["status"] == "cancelled" for item in results["items"]) == 1
    if advanced:
        for item in completed:
            assert len(item["job"]["trial_history"]) == 3
            detail = f"/api/v1/projects/{project['id']}/experiments/{item['id']}"
            explanations = await call(client, "GET", detail + "/explanations")
            assert len(explanations["items"]) == 1
            explanation = explanations["items"][0]
            assert explanation["status"] == "completed"
            artifact = await call(
                client, "GET", detail + "/explanations/" + explanation["id"] + "/result"
            )
            assert artifact["model_id"] == item["model"]["id"] and artifact["global"]
        print(
            "Persisted optimisation trials and explanation artifacts verified after stack restart.",
            flush=True,
        )
    settings = Settings(
        _env_file=None, app_env="test", database_url=os.environ["TEST_DATABASE_URL"]
    )
    engine = create_database_engine(settings)
    storage = LocalStorage(settings.storage_directory)
    try:
        async with create_session_factory(engine)() as session:
            rows = (
                await session.execute(
                    select(ModelVersion, Dataset)
                    .join(Job, Job.id == ModelVersion.job_id)
                    .join(Experiment, Experiment.id == Job.experiment_id)
                    .join(Dataset, Dataset.id == Experiment.dataset_id)
                )
            ).all()
        assert len(rows) == expected
        for model, dataset in rows:
            metadata = model.metadata_json
            directory = storage.directory(model.storage_key)
            artifact = directory / "pipeline.joblib"
            assert file_checksum(artifact) == metadata["sha256"]
            assert artifact.stat().st_size == metadata["artifact_bytes"]
            pipeline = joblib.load(artifact)
            splits = json.loads((directory / "split.json").read_text())
            cfg = ExperimentConfig.model_validate(metadata["config"])
            with tempfile.TemporaryDirectory() as temp:
                frame, y = load_data(
                    storage.directory(dataset.storage_key) / "data.parquet", Path(temp), cfg
                )
                indices = splits["test"]
                predicted = pipeline.predict(frame.iloc[indices])
                probabilities = (
                    pipeline.predict_proba(frame.iloc[indices])
                    if cfg.task == "classification"
                    else None
                )
                actual = evaluate(
                    cfg.task,
                    y[indices],
                    predicted,
                    probabilities,
                    getattr(pipeline, "classes_", None),
                )
                expected_metric = metadata["evaluation"]["metrics"][cfg.metric]
                assert math.isclose(
                    actual["metrics"][cfg.metric], expected_metric, rel_tol=1e-10, abs_tol=1e-12
                )
        print(
            f"All {expected} completed jobs, private pipeline checksums and reloaded held-out metrics survived full stack restart.",
            flush=True,
        )
    finally:
        await engine.dispose()


async def main(persisted, quick, advanced):
    settings = Settings(
        _env_file=None,
        app_env="test",
        auth_mode="local-test",
        local_identity_secret=os.environ["STUDIO_LOCAL_IDENTITY_SECRET"],
    )
    async with httpx.AsyncClient(
        base_url=os.environ.get("BENCH_API_BASE_URL", "http://api:8000"),
        headers={"Authorization": "Bearer " + issue_token(settings, "alice")},
        timeout=60,
    ) as client:
        if persisted:
            await check_persisted(client, quick, advanced)
        else:
            await run(client, quick, advanced)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--check-persisted", action="store_true")
    parser.add_argument("--quick", action="store_true")
    parser.add_argument("--advanced", action="store_true")
    args = parser.parse_args()
    asyncio.run(main(args.check_persisted, args.quick, args.advanced))
