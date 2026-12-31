"""Cross-process locks for dedicated ThreadCells lock files."""

from __future__ import annotations

import errno
import sys
from pathlib import Path
from typing import IO, TextIO

if sys.platform == "win32":
    import msvcrt
    import os
    import time

    from cli_agent_orchestrator.utils import windows_files
else:
    import fcntl


def open_lock(path: Path) -> TextIO:
    """Open the durable lock file, creating it if absent."""
    if sys.platform == "win32":
        return os.fdopen(windows_files.open_file(path, owned=True, lock=True), "r+")
    return path.open("a+")


def lock_exclusive(handle_or_fd: IO[str] | IO[bytes] | int, *, blocking: bool = False) -> None:
    """Lock the same byte for every opener, including empty append-mode files."""
    fd = handle_or_fd if isinstance(handle_or_fd, int) else handle_or_fd.fileno()
    if sys.platform != "win32":
        fcntl.flock(fd, fcntl.LOCK_EX | (0 if blocking else fcntl.LOCK_NB))
    else:
        os.lseek(fd, 0, os.SEEK_SET)
        while True:
            try:
                msvcrt.locking(fd, msvcrt.LK_NBLCK, 1)
                return
            except OSError as exc:
                if exc.errno not in {errno.EACCES, errno.EAGAIN, errno.EDEADLK}:
                    raise
                if not blocking:
                    raise BlockingIOError(errno.EAGAIN, "Lock already held") from exc
                time.sleep(0.05)


def unlock(handle_or_fd: IO[str] | IO[bytes] | int) -> None:
    """Release the dedicated file lock; closing the handle also releases it."""
    fd = handle_or_fd if isinstance(handle_or_fd, int) else handle_or_fd.fileno()
    if sys.platform == "win32":
        os.lseek(fd, 0, os.SEEK_SET)
        msvcrt.locking(fd, msvcrt.LK_UNLCK, 1)
    else:
        fcntl.flock(fd, fcntl.LOCK_UN)
