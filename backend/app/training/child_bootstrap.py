"""Install a Linux parent-death signal before importing numerical libraries."""

import ctypes
import os
import runpy
import signal
import sys


def main():
    parent = int(sys.argv[1])
    module = sys.argv[2]
    if module not in {"app.training.worker", "app.dataset_processing"}:
        raise SystemExit(2)
    libc = ctypes.CDLL(None, use_errno=True)
    if libc.prctl(1, signal.SIGKILL, 0, 0, 0) != 0 or os.getppid() != parent:
        raise SystemExit(3)
    sys.argv = [module]
    runpy.run_module(module, run_name="__main__")


if __name__ == "__main__":
    main()
