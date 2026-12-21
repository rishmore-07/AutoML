import asyncio
import json
import os
import signal
import sys
from collections.abc import Awaitable, Callable
from pathlib import Path
from time import monotonic

from app.training.admission import WORKER_RSS_MB
from app.training.contracts import LOWER_IS_BETTER, ExperimentConfig
from app.training.selection import choose_winner


class StageError(Exception):
    def __init__(self, status: str, message: str):
        super().__init__(message)
        self.status = status


async def supervised(payload: dict, seconds: float) -> dict:
    if seconds <= 0:
        raise StageError("timed_out", "Stage budget exhausted.")
    deadline = monotonic() + seconds
    env = {
        "PATH": os.defpath,
        "LANG": "C.UTF-8",
        "PYTHONUNBUFFERED": "1",
        "OPENBLAS_NUM_THREADS": "1",
        "OMP_NUM_THREADS": "1",
        "MKL_NUM_THREADS": "1",
        "NUMEXPR_NUM_THREADS": "1",
        "BLIS_NUM_THREADS": "1",
    }
    child = await asyncio.create_subprocess_exec(
        sys.executable,
        "-m",
        "app.training.worker",
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.DEVNULL,
        env=env,
        start_new_session=True,
    )
    communicate = asyncio.create_task(child.communicate(json.dumps(payload).encode()))
    scratch_peak = 0
    directory = Path(payload["directory"]) if "directory" in payload else None

    def scratch_bytes():
        if directory is None:
            return 0
        try:
            return sum(path.stat().st_size for path in directory.rglob("*") if path.is_file())
        except OSError:
            return 0

    try:
        while not communicate.done():
            if monotonic() >= deadline:
                raise StageError("timed_out", "Stage exceeded its wall-clock budget.")
            try:
                status = Path(f"/proc/{child.pid}/status").read_text()
                rss = next(
                    (
                        int(line.split()[1])
                        for line in status.splitlines()
                        if line.startswith("VmRSS:")
                    ),
                    0,
                )
                if rss > WORKER_RSS_MB * 1024:
                    raise StageError("failed", "Stage exceeded the worker memory limit.")
            except FileNotFoundError:
                pass
            scratch_peak = max(scratch_peak, scratch_bytes())
            await asyncio.wait({communicate}, timeout=0.05)
        output, _ = await communicate
        if monotonic() > deadline:
            raise StageError("timed_out", "Stage exceeded its wall-clock budget.")
        if child.returncode:
            raise StageError("failed", "Training subprocess stopped unexpectedly.")
        result = json.loads(output)
        if "error" in result:
            raise StageError("failed", result["error"])
        if result["result"]["peak_rss_kib"] > WORKER_RSS_MB * 1024:
            raise StageError("failed", "Stage exceeded the measured worker memory limit.")
        result["result"]["sampled_peak_work_bytes"] = max(scratch_peak, scratch_bytes())
        return result["result"]
    except (ValueError, KeyError) as exc:
        raise StageError("failed", "Training subprocess returned an invalid result.") from exc
    finally:
        try:
            os.killpg(child.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        await communicate
        await child.wait()


async def execute(
    config: ExperimentConfig,
    dataset: Path,
    directory: Path,
    schema: dict[str, str],
    update: Callable[[str, list[dict]], Awaitable[None]],
    absolute_deadline: float | None = None,
) -> dict:
    # Import no numerical libraries in the serving process.
    started = monotonic()
    deadline = min(started + config.budget_seconds, absolute_deadline or float("inf"))
    candidate_deadline = deadline - max(8, config.budget_seconds * 0.30)
    payload = {
        "config": config.model_dump(mode="json"),
        "dataset": str(dataset),
        "directory": str(directory),
        "schema": schema,
    }
    results = []
    preparation = None
    final = None
    winner = None
    error = None
    try:
        await update("Preparing deterministic splits", results)
        preparation = await supervised(
            {**payload, "stage": "prepare"}, min(12, candidate_deadline - monotonic())
        )
        algorithms = ["baseline", *config.algorithms]
        for index, algorithm in enumerate(algorithms):
            remaining = candidate_deadline - monotonic()
            if remaining < 2:
                results.append(
                    {
                        "algorithm": algorithm,
                        "status": "skipped",
                        "reason": "Finalization budget reserved.",
                    }
                )
                continue
            await update(f"Evaluating {algorithm} on validation data", results)
            try:
                measured = await supervised(
                    {**payload, "stage": "candidate", "algorithm": algorithm},
                    min(remaining, max(2, remaining / (len(algorithms) - index) * 1.3)),
                )
                results.append({"algorithm": algorithm, "status": "completed", **measured})
            except StageError as exc:
                results.append({"algorithm": algorithm, "status": exc.status, "reason": str(exc)})
        # Deterministic direction, simplicity, then identifier. Test data never enters this decision.
        direction = 1 if config.metric in LOWER_IS_BETTER else -1
        eligible = [
            r
            for r in results
            if r["algorithm"] != "baseline"
            and r["status"] == "completed"
            and r["evaluation"]["metrics"].get(config.metric) is not None
        ]
        winner = choose_winner(results, config.metric)
        if winner is None:
            raise StageError(
                "failed", "No candidate completed with an available primary validation metric."
            )
        baseline = next(
            (r for r in results if r["algorithm"] == "baseline" and r["status"] == "completed"),
            None,
        )
        if baseline is None:
            raise StageError("failed", "Baseline did not complete within the resource budget.")
        reference = baseline["evaluation"]["metrics"].get(config.metric)
        for item in eligible:
            item["outperforms_baseline"] = (
                None
                if reference is None
                else direction * item["evaluation"]["metrics"][config.metric]
                < direction * reference
            )
        await update(f"Refitting {winner['algorithm']} and evaluating held-out test", results)
        final = await supervised(
            {**payload, "stage": "final", "algorithm": winner["algorithm"]},
            deadline - monotonic() - 2,
        )
        if monotonic() >= deadline:
            raise StageError("timed_out", "Final publication deadline exceeded.")
    except StageError as exc:
        error = str(exc)
        final = None
    except OSError:
        error = "Private training storage is unavailable."
        final = None
    if error:
        attempted = {item["algorithm"] for item in results}
        results.extend(
            {
                "algorithm": algorithm,
                "status": "skipped",
                "reason": "Execution stopped before evaluation.",
            }
            for algorithm in ["baseline", *config.algorithms]
            if algorithm not in attempted
        )
    return {
        "status": "completed" if final else "failed",
        "error": error,
        "preparation": preparation,
        "candidates": results,
        "winner": winner["algorithm"] if winner else None,
        "final": final,
        "selection": f"Best available validation {config.metric}; ties use fixed model simplicity and identifier.",
        "duration_seconds": monotonic() - started,
    }
