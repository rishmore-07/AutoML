import asyncio
from contextlib import asynccontextmanager

import pytest

from app.database import health


@pytest.mark.anyio
async def test_readiness_deadline_and_cleanup_with_stalled_driver(monkeypatch):
    monkeypatch.setattr(health, "READINESS_TIMEOUT_SECONDS", 0.05)
    cleanup_started = asyncio.Event()
    release_cleanup = asyncio.Event()
    sessions = 0

    class ProbeSession:
        async def scalar(self, statement):
            if sessions == 1:
                try:
                    await asyncio.Future()
                except asyncio.CancelledError:
                    cleanup_started.set()
                    await release_cleanup.wait()
                    raise
            return 1

        async def rollback(self):
            pass

    @asynccontextmanager
    async def session_factory():
        nonlocal sessions
        sessions += 1
        yield ProbeSession()

    readiness = health.DatabaseReadiness(session_factory)
    try:
        async with asyncio.timeout(2):
            assert not await readiness.check()
            await cleanup_started.wait()
            assert await asyncio.gather(readiness.check(), readiness.check()) == [False, False]
            assert sessions == 1

            release_cleanup.set()
            assert await readiness.check()
            assert sessions == 2
    finally:
        release_cleanup.set()
        await readiness.close()
