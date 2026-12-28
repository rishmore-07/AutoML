"""Verify real search, refit, artifact and explanation components in one process.

The acknowledgement thread replaces the external supervisor only for this
generated-data architecture smoke check. The durable workflow is tested separately.
"""

import hashlib
import json
import platform
import resource
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Event, Thread
from time import monotonic
from uuid import uuid4

import joblib
import numpy as np
import pandas as pd
from threadpoolctl import threadpool_limits

from app.training.contracts import ExperimentConfig
from app.training.explanation import shap_values
from app.training.optimisation import optimise
from app.training.selection import choose_winner
from app.training.worker import fit_and_evaluate


def acknowledge(directory, stop, observations):
    latest = 0
    while not stop.wait(0.025):
        progress = directory / "progress.json"
        if not progress.exists():
            continue
        record = json.loads(progress.read_text())
        if record["sequence"] > latest:
            latest = record["sequence"]
            observations.append(record["event"])
            temporary = directory / "ack.tmp"
            temporary.write_text(str(latest))
            temporary.replace(directory / "progress.ack")


def run(task, algorithm):
    rng = np.random.default_rng(42)
    frame = pd.DataFrame({"x": rng.normal(size=150), "category": ["a", "b", "c"] * 50})
    y = (
        np.where(frame.x > 0, "yes", "no")
        if task == "classification"
        else (2 * frame.x + rng.normal(0, 0.1, size=150)).to_numpy()
    )
    schema = {"x": "numerical", "category": "categorical"}
    config = ExperimentConfig(
        name="Architecture component smoke",
        dataset_id=uuid4(),
        dataset_version=1,
        target="target",
        task=task,
        metric="f1" if task == "classification" else "rmse",
        features=list(schema),
        algorithms=[algorithm],
        strategy="optimised",
        trial_budget=3,
        budget_seconds=120,
    )
    started = monotonic()
    with TemporaryDirectory() as temporary:
        directory = Path(temporary)
        stop, observations = Event(), []
        thread = Thread(target=acknowledge, args=(directory, stop, observations), daemon=True)
        thread.start()
        try:
            result = optimise(
                frame,
                y,
                config,
                {"schema": schema, "search_deadline": started + 90},
                directory,
            )
        finally:
            stop.set()
            thread.join()
        winner = choose_winner(result["candidates"], config.metric)
        assert winner is not None, result
        splits = json.loads((directory / "split.json").read_text())
        development = splits["train"] + splits["validation"]
        test = splits["test"]
        pipeline, predictions, final = fit_and_evaluate(
            frame,
            y,
            development,
            test,
            config,
            schema,
            winner["algorithm"],
            final=True,
            overrides=winner["hyperparameters"],
        )
        artifact = directory / "pipeline.joblib"
        joblib.dump(pipeline, artifact, compress=3)
        digest = hashlib.sha256(artifact.read_bytes()).hexdigest()
        assert hashlib.sha256(artifact.read_bytes()).hexdigest() == digest
        reloaded = joblib.load(artifact)
        restored = reloaded.predict(frame.iloc[test])
        assert (
            np.array_equal(restored, predictions)
            if task == "classification"
            else np.allclose(restored, predictions, rtol=1e-10, atol=1e-12)
        )
        explanation = shap_values(
            reloaded, frame.iloc[test[:16]], frame.iloc[development[:20]], schema, config
        )
        assert explanation["local"]["additivity_verified"]
        assert len(explanation["global"]) == len(schema)
        print(
            json.dumps(
                {
                    "architecture": platform.machine(),
                    "task": task,
                    "winner": winner["algorithm"],
                    "parameters": winner["hyperparameters"],
                    "attempted_trials": result["optimisation"]["attempted_trials"],
                    "events": len(observations),
                    "cv_metric": winner["objective"],
                    "test_metric": final["evaluation"]["metrics"][config.metric],
                    "reload_verified": True,
                    "sha256": digest,
                    "additivity_verified": explanation["local"]["additivity_verified"],
                    "output_scale": explanation["output_scale"],
                    "peak_rss_kib": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
                    "seconds": monotonic() - started,
                },
                allow_nan=False,
            ),
            flush=True,
        )


if __name__ == "__main__":
    with threadpool_limits(limits=1):
        run("classification", "classification_tree")
        run("regression", "ridge")
