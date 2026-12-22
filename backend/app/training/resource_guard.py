"""A shared-volume process lifetime guard for single-host local workers and intake."""

import fcntl
import hashlib
import os
from contextlib import contextmanager
from contextvars import ContextVar
from pathlib import Path

guard_fd: ContextVar[int | None] = ContextVar("resource_guard_fd", default=None)


@contextmanager
def resource_guard(root: str):
    directory = Path(root).resolve()
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    descriptor = os.open(directory, os.O_RDONLY | os.O_DIRECTORY)
    token = None
    try:
        try:
            fcntl.flock(descriptor, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            yield None
            return
        stat = os.fstat(descriptor)
        boot_id = Path("/proc/sys/kernel/random/boot_id").read_text().strip()
        identity = hashlib.sha256(f"{boot_id}:{stat.st_dev}:{stat.st_ino}".encode()).hexdigest()
        token = guard_fd.set(descriptor)
        yield identity
    finally:
        if token is not None:
            guard_fd.reset(token)
        # Closing rather than explicit LOCK_UN preserves the lock while inherited child FDs exist.
        os.close(descriptor)


def inherited_guard() -> tuple[int, ...]:
    fd = guard_fd.get()
    return () if fd is None else (fd,)
