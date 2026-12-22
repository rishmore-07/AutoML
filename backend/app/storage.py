import hashlib
from pathlib import Path
from shutil import rmtree
from typing import Protocol
from uuid import UUID


def file_checksum(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


class ArtifactStorage(Protocol):
    """Private object namespace. A cloud adapter may materialize objects in bounded scratch."""

    def create(self, key: UUID) -> Path: ...
    def directory(self, key: UUID) -> Path: ...
    def publish(self, key: UUID, raw_bytes: int, raw_checksum: str, parquet_bytes: int) -> None: ...
    def delete(self, key: UUID) -> None: ...


class LocalStorage:
    def __init__(self, root: str):
        self.root = Path(root).resolve()

    def directory(self, key: UUID) -> Path:
        path = self.root / key.hex
        if path.is_symlink() or path.resolve().parent != self.root:
            raise OSError("Invalid private artifact directory.")
        return path

    def create(self, key: UUID) -> Path:
        self.root.mkdir(mode=0o700, parents=True, exist_ok=True)
        path = self.directory(key)
        path.mkdir(mode=0o700, exist_ok=False)
        return path

    def delete(self, key: UUID) -> None:
        path = self.directory(key)
        if path.exists():
            try:
                rmtree(path)
            except FileNotFoundError:
                if path.exists():
                    raise

    def publish(self, key: UUID, raw_bytes: int, raw_checksum: str, parquet_bytes: int) -> None:
        directory = self.directory(key)
        raw, parquet = directory / "raw.csv", directory / "data.parquet"
        if raw.stat().st_size != raw_bytes or parquet.stat().st_size != parquet_bytes:
            raise OSError("Artifact size changed before publication.")
        if file_checksum(raw) != raw_checksum:
            raise OSError("Artifact checksum changed before publication.")
