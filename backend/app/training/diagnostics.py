"""Local operator diagnostics with aggregate queue data, no tenant records."""

import asyncio
import json

from sqlalchemy import func, select

from app.core.config import Settings
from app.database.engine import create_database_engine
from app.database.session import create_session_factory
from app.models.training import Job, TrainingAttempt
from app.training.queue import ACTIVE, database_now


async def report():
    settings = Settings()
    engine = create_database_engine(settings)
    try:
        async with create_session_factory(engine)() as session:
            now = await database_now(session)
            counts = dict(
                (await session.execute(select(Job.status, func.count()).group_by(Job.status))).all()
            )
            expired = await session.scalar(
                select(func.count())
                .select_from(Job)
                .where(Job.status.in_(ACTIVE), Job.lease_expires_at <= now)
            )
            retries = await session.scalar(
                select(func.count()).select_from(Job).where(Job.attempt_count > 1)
            )
            cleanup = await session.scalar(
                select(func.count())
                .select_from(TrainingAttempt)
                .where(TrainingAttempt.status == "cleanup_pending")
            )
            print(
                json.dumps(
                    {
                        "status_counts": counts,
                        "active": sum(counts.get(status, 0) for status in ACTIVE),
                        "expired_leases": expired,
                        "retried_jobs": retries,
                        "pending_cleanup": cleanup,
                        "worker_availability": "Inspect independent worker health and recent job heartbeats.",
                    }
                )
            )
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(report())
