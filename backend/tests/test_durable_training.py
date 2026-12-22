import asyncio
import subprocess
import sys
import time
from pathlib import Path

import pytest

from app.core.config import Settings
from app.training.executor import StageError, supervised
from app.training.queue import configuration_checksum
from app.training.resource_guard import inherited_guard, resource_guard


def test_guard_is_inherited_until_child_exits(tmp_path):
    with resource_guard(str(tmp_path)) as first:
        assert first
        with resource_guard(str(tmp_path)) as second:
            assert second is None
        child = subprocess.Popen(
            [sys.executable, "-c", "import time; time.sleep(0.4)"],
            pass_fds=inherited_guard(),
        )
    try:
        with resource_guard(str(tmp_path)) as second:
            assert second is None
        child.wait(timeout=3)
        with resource_guard(str(tmp_path)) as third:
            assert third == first
    finally:
        if child.poll() is None:
            child.kill()
            child.wait()


def test_actual_subprocess_cleanup_after_cancellation(monkeypatch):
    async def check():
        original = asyncio.create_subprocess_exec
        launched = asyncio.Event()
        children = []

        async def record(*args, **kwargs):
            child = await original(*args, **kwargs)
            children.append(child)
            launched.set()
            return child

        monkeypatch.setattr(asyncio, "create_subprocess_exec", record)
        task = asyncio.create_task(supervised({}, 30))
        await asyncio.wait_for(launched.wait(), 5)
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
        assert children[0].returncode is not None
        assert not Path(f"/proc/{children[0].pid}").exists()

    asyncio.run(check())


def test_supervisor_enforces_memory_threshold():
    started = time.monotonic()
    with pytest.raises(StageError, match="memory"):
        asyncio.run(supervised({"rss_mb": 1}, 15))
    assert time.monotonic() - started < 15


def test_supervisor_enforces_deadline_and_scratch_threshold(tmp_path):
    with pytest.raises(StageError, match="wall-clock"):
        asyncio.run(supervised({}, 0.05))
    (tmp_path / "spill").write_bytes(b"x")
    with pytest.raises(StageError, match="working-directory"):
        asyncio.run(supervised({"directory": str(tmp_path), "scratch_mb": 0}, 15))


def test_queue_configuration_and_canonical_checksum():
    for values in (
        {"worker_lease_seconds": 3, "worker_heartbeat_seconds": 2},
        {"queue_capacity": 1, "user_queue_limit": 2},
        {"worker_max_attempts": 4},
        {"worker_rss_mb": 341},
    ):
        with pytest.raises(ValueError):
            Settings(_env_file=None, app_env="test", **values)
    assert configuration_checksum({"b": 2, "a": 1}) == configuration_checksum({"a": 1, "b": 2})
    assert configuration_checksum({"a": 1}) != configuration_checksum({"a": 2})
