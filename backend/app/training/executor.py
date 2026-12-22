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
from app.training.resource_guard import inherited_guard
from app.training.selection import choose_winner


class StageError(Exception):
    def __init__(self, status: str, message: str):
        super().__init__(message)
        self.status = status


async def read_output(child, payload: bytes) -> bytes:
    child.stdin.write(payload)
    await child.stdin.drain()
    child.stdin.close()
    output = bytearray()
    while chunk := await child.stdout.read(65536):
        output.extend(chunk)
        if len(output) > 1_048_576:
            raise StageError("failed", "Training output exceeded its bounded result size.")
    await child.wait()
    return bytes(output)


async def supervised(payload: dict, seconds: float, on_event=None) -> dict:
    if seconds <= 0:
        raise StageError("timed_out", "Stage budget exhausted.")
    started = monotonic()
    deadline = started + seconds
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
        "app.training.child_bootstrap",
        str(os.getpid()),
        "app.training.worker",
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.DEVNULL,
        env=env,
        start_new_session=True,
        pass_fds=inherited_guard(),
    )
    communicate = asyncio.create_task(read_output(child, json.dumps(payload).encode()))
    scratch_peak = 0
    directory = Path(payload["directory"]) if "directory" in payload else None
    sequence = 0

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
                if rss > payload.get("rss_mb", WORKER_RSS_MB) * 1024:
                    raise StageError("failed", "Stage exceeded the worker memory limit.")
            except FileNotFoundError:
                pass
            scratch_peak = max(scratch_peak, scratch_bytes())
            if scratch_peak > payload.get("scratch_mb", 64) * 1024**2:
                raise StageError("failed", "Stage exceeded its working-directory limit.")
            if on_event is not None:
                event_path = directory / "progress.json"
                if event_path.exists():
                    if event_path.stat().st_size > 65536:
                        raise StageError("failed", "Trial observation exceeded its size limit.")
                    observation = json.loads(event_path.read_text(encoding="utf-8"))
                    if observation["sequence"] == sequence + 1:
                        await on_event(observation["event"])
                        sequence += 1
                        ack = directory / "ack.tmp"
                        ack.write_text(str(sequence), encoding="utf-8")
                        ack.replace(directory / "progress.ack")
                    elif observation["sequence"] != sequence:
                        raise StageError("failed", "Invalid trial observation sequence.")
            await asyncio.wait({communicate}, timeout=0.05)
        output = await communicate
        if monotonic() > deadline:
            raise StageError("timed_out", "Stage exceeded its wall-clock budget.")
        if child.returncode:
            raise StageError("failed", "Training subprocess stopped unexpectedly.")
        result = json.loads(output)
        if "error" in result:
            raise StageError("failed", result["error"])
        if result["result"]["peak_rss_kib"] > payload.get("rss_mb", WORKER_RSS_MB) * 1024:
            raise StageError("failed", "Stage exceeded the measured worker memory limit.")
        result["result"]["sampled_peak_work_bytes"] = max(scratch_peak, scratch_bytes())
        result["result"]["subprocess_wall_seconds"] = monotonic() - started
        result["result"]["startup_overhead_seconds"] = max(
            0, monotonic() - started - result["result"]["stage_seconds"]
        )
        return result["result"]
    except (ValueError, KeyError) as exc:
        raise StageError("failed", "Training subprocess returned an invalid result.") from exc
    finally:
        try:
            if child.returncode is None:
                os.killpg(child.pid, signal.SIGTERM)
                try:
                    await asyncio.wait_for(asyncio.shield(communicate), timeout=0.3)
                except (TimeoutError, StageError, OSError):
                    os.killpg(child.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        await asyncio.gather(communicate, return_exceptions=True)
        await child.wait()


async def execute(
    config: ExperimentConfig,
    dataset: Path,
    directory: Path,
    schema: dict[str, str],
    update: Callable[[str, list[dict]], Awaitable[None]],
    absolute_deadline: float | None = None,
    rss_mb: int = WORKER_RSS_MB,
    scratch_mb: int = 64,
    on_event=None,
    trial_history=None,
) -> dict:
    # Import no numerical libraries in the serving process.
    started = monotonic()
    deadline = min(started + config.budget_seconds, absolute_deadline or float("inf"))
    candidate_deadline = deadline - max(8, (deadline - started) * 0.30)
    payload = {
        "config": config.model_dump(mode="json"),
        "dataset": str(dataset),
        "directory": str(directory),
        "schema": schema,
        "rss_mb": rss_mb,
        "scratch_mb": scratch_mb,
    }
    results = []
    preparation = None
    final = None
    winner = None
    error = None
    failure_code = None
    optimisation = None
    if config.strategy == "optimised":
        if on_event is None:
            raise ValueError(
                "Optimised execution requires a trial reservation and observation callback."
            )
        try:
            await update("Cross-validating baseline and bounded optimisation trials", [])
            search = await supervised(
                {
                    **payload,
                    "stage": "optimise",
                    "trial_history": trial_history or [],
                    "search_deadline": candidate_deadline - 2,
                },
                candidate_deadline - monotonic(),
                on_event,
            )
            results = search["candidates"]
            preparation = {"split": search["split"], "warnings": search["warnings"]}
            optimisation = search["optimisation"]
            winner = choose_winner(results, config.metric)
            if winner is None:
                raise StageError("failed", "No eligible optimisation trial completed.")
            optimisation.update(
                selected_trial=winner["trial_number"],
                reserved_finalisation_seconds=max(0, deadline - candidate_deadline),
                search_peak_rss_kib=search["peak_rss_kib"],
                search_cpu_seconds=search["cpu_seconds"],
                search_peak_work_bytes=search["sampled_peak_work_bytes"],
            )
            await update(f"Refitting {winner['algorithm']} on all development rows", results)
            final = await supervised(
                {
                    **payload,
                    "stage": "final",
                    "algorithm": winner["algorithm"],
                    "parameters": winner["hyperparameters"],
                },
                deadline - monotonic() - 2,
            )
        except StageError as exc:
            error = str(exc)
            failure_code = "TRAINING_TIMEOUT" if exc.status == "timed_out" else "TRAINING_FAILED"
        except OSError:
            error, failure_code = "Private training storage is unavailable.", "STORAGE_UNAVAILABLE"
        return {
            "status": "completed" if final else "failed",
            "error": error,
            "failure_code": failure_code,
            "preparation": preparation,
            "candidates": results,
            "winner": winner["algorithm"] if winner else None,
            "final": final,
            "optimisation": optimisation,
            "selection": f"Best mean cross-validation {config.metric}; final test is excluded from selection.",
            "duration_seconds": monotonic() - started,
        }
    try:
        await update("Preparing deterministic splits", results)
        preparation = await supervised(
            {**payload, "stage": "prepare"}, min(20, candidate_deadline - monotonic())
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
        failure_code = "TRAINING_TIMEOUT" if exc.status == "timed_out" else "TRAINING_FAILED"
        final = None
    except OSError:
        error = "Private training storage is unavailable."
        failure_code = "STORAGE_UNAVAILABLE"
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
        "failure_code": failure_code,
        "preparation": preparation,
        "candidates": results,
        "winner": winner["algorithm"] if winner else None,
        "final": final,
        "selection": f"Best available validation {config.metric}; ties use fixed model simplicity and identifier.",
        "duration_seconds": monotonic() - started,
    }
