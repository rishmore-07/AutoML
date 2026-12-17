import asyncio

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

READINESS_TIMEOUT_SECONDS = 2.0


async def database_is_ready(session: AsyncSession) -> bool:
    try:
        async with asyncio.timeout(READINESS_TIMEOUT_SECONDS):
            result = await session.scalar(select(1))
            await session.rollback()
    except (SQLAlchemyError, OSError, TimeoutError):
        return False
    return result == 1
