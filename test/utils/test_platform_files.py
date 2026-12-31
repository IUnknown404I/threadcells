"""Native filesystem and cross-process lock regressions."""

import gzip
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

import pytest

from cli_agent_orchestrator.services import compressed_output_index as index
from cli_agent_orchestrator.utils.platform_files import open_regular, read_at, write_at
from cli_agent_orchestrator.utils.platform_locks import lock_exclusive, open_lock, unlock


def test_positioned_io_preserves_offsets_and_binary_content(tmp_path):
    path = tmp_path / "output.bin"
    data = bytes(range(256)) * 128
    path.write_bytes(data)
    with path.open("r+b", buffering=0) as handle:
        handle.seek(64)
        fd = handle.fileno()
        assert write_at(fd, b"\r\n", 311) == 2
        expected = data[:311] + b"\r\n" + data[313:]
        with ThreadPoolExecutor(max_workers=4) as workers:
            offsets = range(0, 5000, 11)
            assert list(workers.map(lambda offset: read_at(fd, 43, offset), offsets)) == [
                expected[offset : offset + 43] for offset in offsets
            ]
        assert handle.tell() == 64


def test_append_requires_existing_regular_file(tmp_path):
    path = tmp_path / "output.log"
    with pytest.raises(FileNotFoundError):
        open_regular(path, append=True)
    with pytest.raises(OSError):
        open_regular(tmp_path)
    path.write_bytes(b"one")
    for payload in (b"\r\ntwo", bytes(range(256))):
        with os.fdopen(open_regular(path, append=True), "wb") as handle:
            handle.write(payload)
    assert path.read_bytes() == b"one\r\ntwo" + bytes(range(256))


def test_byte_lock_excludes_other_openers_and_is_released_on_exit(tmp_path):
    path = tmp_path / "capacity.lock"
    script = """
import os, sys
from pathlib import Path
from cli_agent_orchestrator.utils.platform_locks import open_lock, lock_exclusive
with open_lock(Path(sys.argv[1])) as handle:
    try:
        lock_exclusive(handle)
    except BlockingIOError:
        sys.exit(9)
    os._exit(0)
"""
    command = [sys.executable, "-c", script, str(path)]
    with open_lock(path) as first, open_lock(path) as second:
        lock_exclusive(first)
        with pytest.raises(BlockingIOError):
            lock_exclusive(second)
        assert subprocess.run(command, check=False, timeout=15).returncode == 9
        unlock(first)
        assert subprocess.run(command, check=False, timeout=15).returncode == 0
        lock_exclusive(second)
        unlock(second)


def test_precomputed_output_binary_history_bound_to_exact_source(tmp_path):
    raw = bytes(range(256)) * 2551
    source = tmp_path / "abcd1234.log.gz"
    source.write_bytes(gzip.compress(raw))
    paths = index.precompute_compressed_output_index(source, expected_raw_size=len(raw))
    assert paths == index.precompute_compressed_output_index(source, expected_raw_size=len(raw))
    with source.open("rb") as handle:
        opened = index.open_compressed_output_index(
            tmp_path, "abcd1234", handle.fileno(), os.fstat(handle.fileno())
        )
        try:
            start = index.CHUNK_BYTES - 33
            assert opened.read(start, 301234) == raw[start : start + 301234]
        finally:
            opened.close()
        with pytest.raises(ValueError, match="Invalid compressed terminal history filename"):
            index.open_compressed_output_index(
                tmp_path, "../escape", handle.fileno(), source.stat()
            )
    source.write_bytes(gzip.compress(raw[:37]))
    with source.open("rb") as handle, pytest.raises(OSError, match="precomputed"):
        index.open_compressed_output_index(tmp_path, "abcd1234", handle.fileno(), source.stat())


def test_incomplete_index_not_published(tmp_path):
    source = tmp_path / "abcd1234.log.gz"
    source.write_bytes(gzip.compress(b"0123456789"))
    with pytest.raises(OSError, match="exact source size"):
        index.precompute_compressed_output_index(source, expected_raw_size=9)
    assert not list(tmp_path.glob("*.tc?"))
