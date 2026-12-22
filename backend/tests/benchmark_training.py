"""Run representative resource-bounded training measurements without committing datasets."""

import asyncio
import json
import tempfile
from pathlib import Path
from uuid import uuid4

import duckdb
import numpy as np
import pandas as pd
from sklearn.datasets import load_diabetes, load_iris

from app.training.admission import assess
from app.training.contracts import ExperimentConfig
from app.training.executor import execute


async def benchmark(name, frame, task, features, schema):
    with tempfile.TemporaryDirectory() as temp:
        root = Path(temp)
        raw = root / "fixture.csv"
        frame.to_csv(raw, index=False)
        with duckdb.connect() as connection:
            connection.register("fixture", frame)
            connection.execute(f"COPY fixture TO '{root / 'data.parquet'}' (FORMAT PARQUET)")
        work = root / "work"
        work.mkdir()
        cfg = ExperimentConfig(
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
            budget_seconds=120,
        )
        columns = [
            {
                "name": column,
                "type": schema.get(column, "numerical" if task == "regression" else "categorical"),
                "distinct": int(frame[column].nunique()),
                "missing": int(frame[column].isna().sum()),
                "identifier": False,
            }
            for column in frame.columns
        ]
        admission = assess(
            cfg, columns, len(frame), raw.stat().st_size, (root / "data.parquet").stat().st_size
        )
        if not admission.decision.startswith("accepted"):
            raise RuntimeError(f"Benchmark admission: {admission.model_dump()}")

        async def update(stage, results):
            pass

        result = await execute(cfg, root / "data.parquet", work, schema, update)
        stages = [result["preparation"], *result["candidates"], result["final"]]
        measured = [
            {
                key: stage.get(key)
                for key in (
                    "algorithm",
                    "status",
                    "preprocessing_seconds",
                    "fit_seconds",
                    "prediction_seconds",
                    "prediction_rows",
                    "duration_seconds",
                    "peak_rss_kib",
                    "cpu_seconds",
                    "artifact_bytes",
                    "reload_verified",
                    "sampled_peak_work_bytes",
                )
            }
            | {"metrics": stage.get("evaluation", {}).get("metrics")}
            for stage in stages
            if stage
        ]
        print(
            json.dumps(
                {
                    "name": name,
                    "rows": len(frame),
                    "features": len(features),
                    "task": task,
                    "parquet_bytes": (root / "data.parquet").stat().st_size,
                    "raw_bytes": raw.stat().st_size,
                    "admission": admission.decision,
                    "scratch_bytes_end": sum(
                        p.stat().st_size for p in work.rglob("*") if p.is_file()
                    ),
                    "status": result["status"],
                    "error": result["error"],
                    "winner": result["winner"],
                    "duration_seconds": result["duration_seconds"],
                    "stages": measured,
                },
                allow_nan=False,
            ),
            flush=True,
        )
        if result["status"] != "completed":
            raise RuntimeError(f"Benchmark failed: {name}")


def fixtures():
    for name, data, task in [
        ("Iris", load_iris(), "classification"),
        ("Diabetes", load_diabetes(), "regression"),
    ]:
        features = [f"x{i}" for i in range(data.data.shape[1])]
        frame = pd.DataFrame(data.data, columns=features)
        frame["target"] = data.target
        yield name, frame, task, features, dict.fromkeys(features, "numerical")
    for rows, count, task in [
        (1000, 5, "classification"),
        (10000, 15, "regression"),
        (25000, 30, "classification"),
    ]:
        rng = np.random.default_rng(42)
        features = [f"x{i}" for i in range(count)]
        frame = pd.DataFrame(rng.normal(size=(rows, count)).round(4), columns=features)
        signal = frame["x0"] * 3 + frame["x1"] * 2 + rng.normal(size=rows)
        frame["target"] = (
            np.where(signal > 2.5, "yes", "no") if task == "classification" else signal
        )
        frame.loc[::19, "x0"] = np.nan
        frame["category"] = [f"group-{i % 251}" for i in range(rows)]
        frame.loc[::23, "category"] = None
        yield (
            f"Synthetic {rows}",
            frame,
            task,
            features + ["category"],
            dict.fromkeys(features, "numerical") | {"category": "categorical"},
        )


async def main():
    for fixture in fixtures():
        await benchmark(*fixture)


if __name__ == "__main__":
    asyncio.run(main())
