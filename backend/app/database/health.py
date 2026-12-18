import asyncio

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.logging import logger

READINESS_TIMEOUT_SECONDS = 2.0


class DatabaseReadiness:
    def __init__(self, session_factory: async_sessionmaker[AsyncSession]):
        self._session_factory = session_factory
        self._task: asyncio.Task[bool] | None = None

    async def _probe(self) -> bool:
        try:
            async with asyncio.timeout(READINESS_TIMEOUT_SECONDS):
                async with self._session_factory() as session:
                    result = await session.scalar(select(1))
                    await session.rollback()
                return result == 1
        except (SQLAlchemyError, OSError, TimeoutError):
            return False
        except Exception as error:
            logger.warning("database.probe_failed", extra={"exception_type": type(error).__name__})
            return False

    async def check(self) -> bool:
        loop = asyncio.get_running_loop()
        deadline = loop.time() + READINESS_TIMEOUT_SECONDS
        task = self._task
        if task is not None and not task.done() and task.cancelling():
            # A new caller can wait for a timed-out probe to release its connection.
            completed, _ = await asyncio.wait({task}, timeout=READINESS_TIMEOUT_SECONDS)
            if not completed:
                return False

        remaining = deadline - loop.time()
        if remaining <= 0:
            return False
        if self._task is None or self._task.done():
            self._task = asyncio.create_task(self._probe())

        # Psycopg can spend additional time cancelling a stalled query. Keep its
        # session inside the shared task and enforce the HTTP deadline separately.
        task = self._task
        completed, _ = await asyncio.wait({task}, timeout=remaining)
        return task in completed and not task.cancelled() and task.result()

    async def close(self) -> None:
        task = self._task
        if task is not None and not task.done():
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
