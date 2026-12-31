"""Precomputed bounded random access for immutable gzip terminal history.

Index construction is deliberately a Housekeeping/compression operation. An
interactive Output request only validates and opens already-published sidecars;
it never inflates historical gzip content or starts background indexing work.
"""

from __future__ import annotations

import gzip
import os
import secrets
import stat
import struct
import sys
import threading
import zlib
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Iterator, Literal

from cli_agent_orchestrator.utils.platform_files import read_at, write_at
from cli_agent_orchestrator.utils.platform_locks import lock_exclusive

if sys.platform == "win32":
    from cli_agent_orchestrator.utils import windows_files

CHUNK_BYTES = 256 * 1024
MAX_INDEXED_RAW_BYTES = 8 * 1024 * 1024 * 1024
_MAGIC = b"TCGZIDX1"
_VERSION = 1
_HEADER = struct.Struct(">8sBQQQQQII")
_ENTRY = struct.Struct(">QQII")
_locks_guard = threading.Lock()
_locks: dict[str, threading.Lock] = {}


def _lock_for(terminal_id: str) -> threading.Lock:
    with _locks_guard:
        return _locks.setdefault(terminal_id, threading.Lock())


def _write_all(descriptor: int, payload: bytes) -> None:
    view = memoryview(payload)
    while view:
        written = os.write(descriptor, view)
        if written <= 0:
            raise OSError("short write while building compressed output index")
        view = view[written:]


@dataclass
class CompressedOutputIndex:
    """Two regular-file descriptors bound to one exact gzip source."""

    index_descriptor: int
    data_descriptor: int
    raw_size: int
    chunk_count: int

    def close(self) -> None:
        os.close(self.index_descriptor)
        os.close(self.data_descriptor)

    def _entry(self, number: int) -> tuple[int, int, int, int]:
        if not 0 <= number < self.chunk_count:
            raise ValueError("compressed output chunk is outside the index")
        payload = read_at(self.index_descriptor, _ENTRY.size, _HEADER.size + number * _ENTRY.size)
        if len(payload) != _ENTRY.size:
            raise OSError("compressed output index entry is incomplete")
        raw_start, data_start, compressed_size, raw_size = _ENTRY.unpack(payload)
        if (
            raw_start != number * CHUNK_BYTES
            or not 0 < raw_size <= CHUNK_BYTES
            or compressed_size <= 0
            or compressed_size > CHUNK_BYTES + 4096
        ):
            raise OSError("compressed output index entry is invalid")
        return raw_start, data_start, compressed_size, raw_size

    def read(self, start: int, length: int) -> bytes:
        """Read at most two page widths without inflating unrelated history."""
        if start < 0 or length < 0 or start + length > self.raw_size:
            raise ValueError("compressed output range is invalid")
        if length > 1024 * 1024 + 8:
            raise ValueError("compressed output range exceeds the bounded reader")
        if length == 0:
            return b""
        first = start // CHUNK_BYTES
        last = (start + length - 1) // CHUNK_BYTES
        output = bytearray()
        for number in range(first, last + 1):
            raw_start, data_start, compressed_size, raw_size = self._entry(number)
            compressed = read_at(self.data_descriptor, compressed_size, data_start)
            if len(compressed) != compressed_size:
                raise OSError("compressed output data is incomplete")
            inflater = zlib.decompressobj()
            raw = inflater.decompress(compressed, raw_size + 1)
            # Do not call ``flush`` while compressed input remains: on a corrupt
            # high-ratio sidecar that would discard the output ceiling above.
            if (
                len(raw) != raw_size
                or inflater.unconsumed_tail
                or not inflater.eof
                or inflater.unused_data
            ):
                raise OSError("compressed output data failed validation")
            if inflater.flush():
                raise OSError("compressed output data has trailing output")
            left = max(start, raw_start) - raw_start
            right = min(start + length, raw_start + raw_size) - raw_start
            output.extend(raw[left:right])
        if len(output) != length:
            raise OSError("compressed output index returned a short range")
        return bytes(output)


def _source_identity(source: os.stat_result) -> tuple[int, int, int, int]:
    return source.st_dev, source.st_ino, source.st_size, source.st_mtime_ns


@dataclass(frozen=True)
class _IndexDirectory:
    path: Path
    fd: int | None

    def open(self, name: str, mode: Literal["read", "create", "lock"] = "read") -> int:
        if not name or Path(name).name != name or name in (".", ".."):
            raise ValueError("Invalid compressed terminal history filename")
        if sys.platform == "win32":
            return windows_files.open_file(
                self.path / name, create=mode == "create", lock=mode == "lock", owned=True
            )
        flags = {
            "read": os.O_RDONLY,
            "create": os.O_WRONLY | os.O_CREAT | os.O_EXCL,
            "lock": os.O_RDWR | os.O_CREAT,
        }[mode]
        return os.open(name, flags | os.O_CLOEXEC | os.O_NOFOLLOW, 0o600, dir_fd=self.fd)

    def publish(self, temporary: str, name: str) -> None:
        if sys.platform == "win32":
            os.replace(self.path / temporary, self.path / name)
        else:
            os.replace(temporary, name, src_dir_fd=self.fd, dst_dir_fd=self.fd)

    def remove(self, name: str) -> None:
        if sys.platform == "win32":
            windows_files.remove(self.path / name)
        else:
            os.unlink(name, dir_fd=self.fd)


@contextmanager
def _index_directory(path: Path) -> Iterator[_IndexDirectory]:
    if sys.platform == "win32":
        with windows_files.directory_guard(path, owned=True) as pinned:
            yield _IndexDirectory(pinned, None)
        return
    fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY | os.O_CLOEXEC | os.O_NOFOLLOW)
    try:
        yield _IndexDirectory(path, fd)
    finally:
        os.close(fd)


def _open_regular(directory: _IndexDirectory, name: str) -> tuple[int, os.stat_result]:
    descriptor = directory.open(name)
    metadata = os.fstat(descriptor)
    if not stat.S_ISREG(metadata.st_mode):
        os.close(descriptor)
        raise OSError("compressed output index is not a regular file")
    return descriptor, metadata


def _open_valid(
    directory: _IndexDirectory,
    terminal_id: str,
    source: os.stat_result,
) -> CompressedOutputIndex | None:
    index_descriptor = data_descriptor = -1
    try:
        index_descriptor, index_stat = _open_regular(directory, f"{terminal_id}.log.tci")
        data_descriptor, data_stat = _open_regular(directory, f"{terminal_id}.log.tcd")
        payload = read_at(index_descriptor, _HEADER.size, 0)
        if len(payload) != _HEADER.size:
            return None
        (
            magic,
            version,
            device,
            inode,
            source_size,
            source_mtime_ns,
            raw_size,
            chunk_size,
            chunk_count,
        ) = _HEADER.unpack(payload)
        if (
            magic != _MAGIC
            or version != _VERSION
            or (device, inode, source_size, source_mtime_ns) != _source_identity(source)
            or chunk_size != CHUNK_BYTES
            or raw_size > MAX_INDEXED_RAW_BYTES
            or chunk_count != ((raw_size + CHUNK_BYTES - 1) // CHUNK_BYTES if raw_size else 0)
            or index_stat.st_size != _HEADER.size + chunk_count * _ENTRY.size
        ):
            return None
        if chunk_count:
            last_payload = read_at(
                index_descriptor,
                _ENTRY.size,
                _HEADER.size + (chunk_count - 1) * _ENTRY.size,
            )
            if len(last_payload) != _ENTRY.size:
                return None
            _raw_start, data_start, compressed_size, _raw_chunk_size = _ENTRY.unpack(last_payload)
            if data_start + compressed_size != data_stat.st_size:
                return None
        elif data_stat.st_size != 0:
            return None
        opened = CompressedOutputIndex(index_descriptor, data_descriptor, raw_size, chunk_count)
        index_descriptor = data_descriptor = -1
        return opened
    except (FileNotFoundError, OSError, struct.error):
        return None
    finally:
        if index_descriptor >= 0:
            os.close(index_descriptor)
        if data_descriptor >= 0:
            os.close(data_descriptor)


def _build(
    directory: _IndexDirectory,
    terminal_id: str,
    source_descriptor: int,
    source: os.stat_result,
    expected_raw_size: int,
) -> None:
    token = secrets.token_hex(8)
    index_temp = f".{terminal_id}.{token}.tci"
    data_temp = f".{terminal_id}.{token}.tcd"
    index_descriptor = data_descriptor = -1
    try:
        index_descriptor = directory.open(index_temp, "create")
        data_descriptor = directory.open(data_temp, "create")
        _write_all(index_descriptor, bytes(_HEADER.size))
        duplicate = os.dup(source_descriptor)
        raw_offset = data_offset = chunk_count = 0
        with os.fdopen(duplicate, "rb") as raw_source, gzip.GzipFile(fileobj=raw_source) as stream:
            while True:
                raw = stream.read(CHUNK_BYTES)
                if not raw:
                    break
                if raw_offset + len(raw) > expected_raw_size:
                    raise OSError("compressed terminal output exceeds its exact source size")
                compressed = zlib.compress(raw, level=1)
                _write_all(data_descriptor, compressed)
                _write_all(
                    index_descriptor,
                    _ENTRY.pack(raw_offset, data_offset, len(compressed), len(raw)),
                )
                raw_offset += len(raw)
                data_offset += len(compressed)
                chunk_count += 1
        if raw_offset != expected_raw_size:
            raise OSError("compressed terminal output does not match its exact source size")
        if _source_identity(os.fstat(source_descriptor)) != _source_identity(source):
            raise OSError("compressed terminal output changed while indexing")
        header = _HEADER.pack(
            _MAGIC,
            _VERSION,
            source.st_dev,
            source.st_ino,
            source.st_size,
            source.st_mtime_ns,
            raw_offset,
            CHUNK_BYTES,
            chunk_count,
        )
        if write_at(index_descriptor, header, 0) != len(header):
            raise OSError("compressed output index header write was incomplete")
        for descriptor, name in ((data_descriptor, data_temp), (index_descriptor, index_temp)):
            # On Windows the open handles deny renames until publication.
            target = directory.path / name if sys.platform == "win32" else descriptor
            os.utime(target, ns=(source.st_atime_ns, source.st_mtime_ns))
        os.fsync(data_descriptor)
        os.fsync(index_descriptor)
        os.close(data_descriptor)
        data_descriptor = -1
        os.close(index_descriptor)
        index_descriptor = -1
        # The index is the publication boundary. Rebuilding the data first is
        # safe because every generation is deterministic and bound to the same
        # exact immutable source identity.
        directory.publish(data_temp, f"{terminal_id}.log.tcd")
        directory.publish(index_temp, f"{terminal_id}.log.tci")
        if directory.fd is not None:
            os.fsync(directory.fd)
    finally:
        if data_descriptor >= 0:
            os.close(data_descriptor)
        if index_descriptor >= 0:
            os.close(index_descriptor)
        for name in (data_temp, index_temp):
            try:
                directory.remove(name)
            except FileNotFoundError:
                pass


def open_compressed_output_index(
    directory: Path,
    terminal_id: str,
    source_descriptor: int,
    source: os.stat_result,
) -> CompressedOutputIndex:
    """Open a precomputed page index without doing source-sized work."""
    del source_descriptor  # The caller-owned descriptor only binds ``source``.
    with _index_directory(directory) as pinned:
        opened = _open_valid(pinned, terminal_id, source)
        if opened is None:
            raise OSError("compressed output index has not been precomputed")
        return opened


def precompute_compressed_output_index(
    source_path: Path, *, expected_raw_size: int
) -> tuple[Path, Path]:
    """Build page sidecars during canonical compression, never during viewing."""
    if not 0 <= expected_raw_size <= MAX_INDEXED_RAW_BYTES:
        raise ValueError("compressed terminal output exceeds the indexing ceiling")
    if source_path.name.endswith(".log.gz"):
        terminal_id = source_path.name[: -len(".log.gz")]
    else:
        raise ValueError("compressed terminal history must end with .log.gz")
    if not terminal_id or "/" in terminal_id or terminal_id in {".", ".."}:
        raise ValueError("compressed terminal history has an invalid identity")

    with _lock_for(terminal_id), _index_directory(source_path.parent) as pinned:
        source_descriptor = lock_descriptor = -1
        try:
            source_descriptor, source = _open_regular(pinned, source_path.name)
            lock_descriptor = pinned.open(f"{terminal_id}.log.output-index.lock", "lock")
            if not stat.S_ISREG(os.fstat(lock_descriptor).st_mode):
                raise OSError("compressed output index lock is not a regular file")
            lock_exclusive(lock_descriptor, blocking=True)
            opened = _open_valid(pinned, terminal_id, source)
            if opened is not None:
                try:
                    if opened.raw_size != expected_raw_size:
                        raise OSError(
                            "compressed terminal output index has a different source size"
                        )
                finally:
                    opened.close()
            else:
                _build(
                    pinned,
                    terminal_id,
                    source_descriptor,
                    source,
                    expected_raw_size,
                )
                opened = _open_valid(pinned, terminal_id, source)
                if opened is None:
                    raise OSError("compressed output index publication failed")
                opened.close()
            return (
                source_path.parent / f"{terminal_id}.log.tci",
                source_path.parent / f"{terminal_id}.log.tcd",
            )
        finally:
            if lock_descriptor >= 0:
                os.close(lock_descriptor)
            if source_descriptor >= 0:
                os.close(source_descriptor)
