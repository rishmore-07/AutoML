"""Private generated-only scaling probes. Public admission limits remain unchanged."""

import asyncio
import json
import tempfile
from pathlib import Path
from uuid import uuid4

import duckdb
import numpy as np
import pandas as pd

from app.training.contracts import ExperimentConfig
from app.training.executor import execute


async def run():
    for rows in (50_000, 100_000, 250_000):
        rng = np.random.default_rng(42)
        features = [f"x{i}" for i in range(8)]
        frame = pd.DataFrame(rng.normal(size=(rows, len(features))).round(4), columns=features)
        frame["target"] = frame.x0 * 3 + frame.x1 * 2 + rng.normal(size=rows)
        frame["category"] = [f"group-{i % 251}" for i in range(rows)]
        frame.loc[::19, "x0"] = np.nan
        frame.loc[::23, "category"] = None
        config = ExperimentConfig(
            name=f"Private scaling {rows}",
            dataset_id=uuid4(),
            dataset_version=1,
            target="target",
            task="regression",
            metric="rmse",
            features=features + ["category"],
            algorithms=["ridge"],
            budget_seconds=120,
        )
        with tempfile.TemporaryDirectory() as name:
            root = Path(name)
            with duckdb.connect(config={"threads": "1", "memory_limit": "80MB"}) as connection:
                connection.register("fixture", frame)
                connection.execute(f"COPY fixture TO '{root / 'data.parquet'}' (FORMAT PARQUET)")
            del frame
            directory = root / "work"
            directory.mkdir()

            async def update(stage, results):
                pass

            result = await execute(
                config,
                root / "data.parquet",
                directory,
                dict.fromkeys(features, "numerical") | {"category": "categorical"},
                update,
            )
            measured = [result["preparation"], *result["candidates"], result["final"]]
            peak = max((item.get("peak_rss_kib", 0) for item in measured if item), default=0)
            print(
                json.dumps(
                    {
                        "rows": rows,
                        "input_width": len(features) + 1,
                        "status": result["status"],
                        "error": result["error"],
                        "duration_seconds": result["duration_seconds"],
                        "peak_child_kib": peak,
                        "final_rmse": result["final"]["evaluation"]["metrics"]["rmse"]
                        if result["final"]
                        else None,
                        "artifact_bytes": result["final"]["artifact_bytes"]
                        if result["final"]
                        else None,
                        "candidate_statuses": [
                            {
                                "algorithm": item["algorithm"],
                                "status": item["status"],
                                "reason": item.get("reason"),
                            }
                            for item in result["candidates"]
                        ],
                    }
                ),
                flush=True,
            )
            # Progress only while there is an observed margin below the 340 MiB child threshold.
            if result["status"] != "completed" or peak > 300 * 1024:
                print("Scaling stopped at the observed resource margin.", flush=True)
                break


if __name__ == "__main__":
    asyncio.run(run())
