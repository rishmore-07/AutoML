import asyncio
import json
import os
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from shutil import rmtree

from fastapi import Request

from app.core.config import Settings
from app.core.exceptions import DomainError


def processing_limits(settings: Settings) -> dict:
    return {
        "rows": settings.dataset_max_rows,
        "columns": settings.dataset_max_columns,
        "field_chars": settings.dataset_max_field_chars,
        "row_chars": settings.dataset_max_row_chars,
        "parquet_bytes": settings.parquet_max_bytes,
        "memory_mb": settings.profiling_memory_mb,
        "scratch_mb": settings.profiling_scratch_mb,
        "categories": settings.profile_categories,
        "histogram_bins": settings.profile_histogram_bins,
        "correlation_width": settings.profile_correlation_width,
    }


@asynccontextmanager
async def processing_slot(request: Request):
    slot = request.app.state.dataset_slot
    try:
        await asyncio.wait_for(slot.acquire(), timeout=0.1)
    except TimeoutError as exc:
        raise DomainError(
            429, "PROCESSING_BUSY", "Dataset processing is busy. Retry shortly."
        ) from exc
    try:
        yield
    finally:
        slot.release()


async def process(settings: Settings, directory: Path, operation: str, **parameters) -> dict:
    payload = json.dumps(
        {
            "directory": str(directory),
            "limits": processing_limits(settings),
            "operation": operation,
            **parameters,
        }
    ).encode()
    env = {
        "PATH": os.defpath,
        "LANG": "C.UTF-8",
        "PYTHONUNBUFFERED": "1",
        "OPENBLAS_NUM_THREADS": "1",
        "OMP_NUM_THREADS": "1",
        "MKL_NUM_THREADS": "1",
    }
    child = await asyncio.create_subprocess_exec(
        sys.executable,
        "-m",
        "app.dataset_processing",
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.DEVNULL,
        env=env,
    )
    try:
        stdout, _ = await asyncio.wait_for(
            child.communicate(payload), timeout=settings.dataset_processing_timeout
        )
    except (TimeoutError, asyncio.CancelledError) as exc:
        if child.returncode is None:
            child.kill()
        await child.wait()
        await asyncio.to_thread(rmtree, directory / "spill", ignore_errors=True)
        if isinstance(exc, asyncio.CancelledError):
            raise
        raise DomainError(
            422, "PROCESSING_TIMEOUT", "The dataset exceeded the processing deadline."
        ) from exc
    if child.returncode != 0:
        raise DomainError(
            422,
            "PROCESSING_FAILED",
            "Dataset processing stopped. Review the file and resource limits.",
        )
    try:
        data = json.loads(stdout)
    except (ValueError, UnicodeError) as exc:
        raise DomainError(
            422, "PROCESSING_FAILED", "Dataset processing returned an invalid result."
        ) from exc
    if "error" in data:
        raise DomainError(
            422, "DATASET_INVALID" if operation == "ingest" else "PROCESSING_FAILED", data["error"]
        )
    return data["result"]
