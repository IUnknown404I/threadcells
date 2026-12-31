"""Regular-file access and positioned I/O for managed local runtime files."""

from __future__ import annotations

import os
import stat
import sys
from pathlib import Path

if sys.platform == "win32":
    import threading

    from cli_agent_orchestrator.utils import windows_files

    _position_lock = threading.Lock()


def read_at(fd: int, size: int, offset: int) -> bytes:
    """Read a slice without changing the descriptor offset."""
    if sys.platform != "win32":
        return os.pread(fd, size, offset)
    else:
        with _position_lock:
            original = os.lseek(fd, 0, os.SEEK_CUR)
            try:
                os.lseek(fd, offset, os.SEEK_SET)
                return os.read(fd, size)
            finally:
                os.lseek(fd, original, os.SEEK_SET)


def write_at(fd: int, data: bytes, offset: int) -> int:
    """Update a slice of a seekable file without moving the current offset."""
    if sys.platform != "win32":
        return os.pwrite(fd, data, offset)
    else:
        with _position_lock:
            original = os.lseek(fd, 0, os.SEEK_CUR)
            try:
                os.lseek(fd, offset, os.SEEK_SET)
                return os.write(fd, data)
            finally:
                os.lseek(fd, original, os.SEEK_SET)


def open_regular(
    path: Path, *, append: bool = False, owned: bool = False, private: bool = False
) -> int:
    """Open an existing regular file without following its link. Caller closes fd."""
    if sys.platform == "win32":
        return windows_files.open_file(path, append=append, owned=owned, private=private)
    flags = os.O_WRONLY | os.O_APPEND if append else os.O_RDONLY
    fd = os.open(path, flags | os.O_CLOEXEC | os.O_NOFOLLOW | os.O_NONBLOCK)
    try:
        metadata = os.fstat(fd)
        if not stat.S_ISREG(metadata.st_mode):
            raise OSError("Expected a regular file")
        if (owned or private) and metadata.st_uid != os.geteuid():
            raise PermissionError("Unexpected file owner")
        if private and metadata.st_mode & 0o077:
            raise PermissionError("File is not private")
        return fd
    except BaseException:
        os.close(fd)
        raise


def read_text(path: Path, *, owned: bool = False, private: bool = False) -> str:
    """Read UTF-8 text from a validated regular file."""
    with os.fdopen(open_regular(path, owned=owned, private=private), encoding="utf-8") as file:
        return file.read()
