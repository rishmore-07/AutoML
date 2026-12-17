from sqlalchemy.ext.asyncio import AsyncSession

from app.models.system import SystemMetadata


class SystemMetadataRepository:
    """The caller owns the transaction. Flushes surface errors without committing."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def create(self, key: str, value: str) -> SystemMetadata:
        record = SystemMetadata(key=key, value=value)
        self.session.add(record)
        await self.session.flush()
        return record

    async def get(self, key: str) -> SystemMetadata | None:
        return await self.session.get(SystemMetadata, key)

    async def update(self, key: str, value: str) -> SystemMetadata | None:
        record = await self.get(key)
        if record is not None:
            record.value = value
            await self.session.flush()
        return record

    async def delete(self, key: str) -> bool:
        record = await self.get(key)
        if record is None:
            return False
        await self.session.delete(record)
        await self.session.flush()
        return True
