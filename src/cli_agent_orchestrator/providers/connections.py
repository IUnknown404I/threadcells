"""Server-side provider connections. No credentials in any launch snapshot or argv."""

from __future__ import annotations

import json
import os
import re
import secrets
import shutil
import stat
import sys
import time
from pathlib import Path

from cli_agent_orchestrator.constants import CAO_HOME_DIR
from cli_agent_orchestrator.utils.platform_files import open_regular

DEEPSEEK_MODELS = ("deepseek-flash", "deepseek-v4-pro")
DEEPSEEK_IDS = {"deepseek_api", "deepseek_harness"}
_KEY_NAMES = ("THREADCELLS_DEEPSEEK_API_KEY", "DEEPSEEK_API_KEY")


class ConnectionFailure(RuntimeError):
    """Only fixed, public error codes cross the connection API."""

    def __init__(self, code: str):
        self.code = code
        super().__init__(code)


def _directory(create: bool = False) -> Path:
    root = CAO_HOME_DIR / "connections"
    if create:
        root.mkdir(mode=0o700, parents=True, exist_ok=True)
    if root.is_symlink() or (root.exists() and root.resolve() != root.absolute()):
        raise PermissionError("Unsafe provider storage path")
    if sys.platform != "win32" and root.exists():
        meta = root.stat()
        if meta.st_uid != os.geteuid() or stat.S_IMODE(meta.st_mode) & 0o077:
            raise PermissionError("Private provider storage required")
    return root


def _protect(data: bytes) -> bytes:
    if sys.platform == "win32":
        import win32crypt

        return bytes(win32crypt.CryptProtectData(data, "ThreadCells", None, None, None, 1))
    return data


def _unprotect(data: bytes) -> bytes:
    if sys.platform == "win32":
        import win32crypt

        return bytes(win32crypt.CryptUnprotectData(data, None, None, None, 1)[1])
    return data


def _store(path: Path, data: bytes) -> None:
    payload = _protect(data)
    tmp = path.with_name(secrets.token_hex(24) + ".tmp")
    if sys.platform == "win32":
        from cli_agent_orchestrator.utils.windows_files import open_file

        fd = open_file(tmp, create=True, private=True, owned=True)
    else:
        fd = os.open(tmp, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW, 0o600)
    try:
        with os.fdopen(fd, "wb") as file:
            file.write(payload)
            file.flush()
            os.fsync(file.fileno())
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def _load(path: Path) -> bytes:
    with os.fdopen(open_regular(path, private=True, owned=True), "rb") as file:
        data = file.read(8193)
    if len(data) > 8192:
        raise ConnectionFailure("PROVIDER_STORAGE_FAILED")
    return _unprotect(data)


def validate_key(key: str) -> str:
    if not re.fullmatch(r"sk-[A-Za-z0-9_.-]{12,256}", key):
        raise ConnectionFailure("DEEPSEEK_KEY_INVALID")
    return key


def key_source() -> str:
    if any(os.environ.get(k) for k in _KEY_NAMES):
        return "environment"
    return "local" if (_directory() / "deepseek.key").is_file() else "none"


def deepseek_key() -> str | None:
    try:
        for name in _KEY_NAMES:
            key = os.environ.get(name)
            if key:
                return validate_key(key)
        path = _directory() / "deepseek.key"
        return validate_key(_load(path).decode("ascii")) if path.is_file() else None
    except ConnectionFailure:
        raise
    except Exception:
        raise ConnectionFailure("PROVIDER_STORAGE_FAILED") from None


def set_deepseek_key(key: str | None) -> None:
    if key_source() == "environment":
        raise ConnectionFailure("DEEPSEEK_KEY_MANAGED")
    path = _directory(create=True) / "deepseek.key"
    if key is None:
        path.unlink(missing_ok=True)
    else:
        _store(path, validate_key(key).encode("ascii"))


def _ticket_path(ticket: str) -> Path:
    if not re.fullmatch("[a-f0-9]{48}", ticket):
        raise ConnectionFailure("PROVIDER_STORAGE_FAILED")
    return _directory() / (ticket + ".ticket")


def make_deepseek_ticket(terminal_id: str, *, connection_id: str | None = None) -> str:
    """Transfer an environment key to just one agent without exporting it to tmux."""
    key = None if connection_id else deepseek_key()
    if connection_id is None and not key:
        raise ConnectionFailure("DEEPSEEK_KEY_INVALID")
    now = time.time()
    directory = _directory(create=True)
    for old in directory.glob("*.ticket"):
        try:
            if old.lstat().st_mtime < now - 180:
                old.unlink(missing_ok=True)
        except OSError:
            continue
    ticket = secrets.token_hex(24)
    # Store only a reference when a persistent per-user connection exists.
    payload = [
        terminal_id,
        now,
        key if key and key_source() == "environment" else None,
        connection_id,
    ]
    _store(_ticket_path(ticket), json.dumps(payload).encode())
    return ticket


def consume_deepseek_ticket(
    terminal_id: str, ticket: str, *, connection_id: str | None = None
) -> str:
    path = _ticket_path(ticket)
    claimed = path.with_name(secrets.token_hex(24) + ".claimed")
    try:
        os.rename(path, claimed)
        try:
            owner, issued, key, bound_model = json.loads(_load(claimed))
        finally:
            claimed.unlink(missing_ok=True)
        if (
            owner == terminal_id
            and 0 <= time.time() - issued < 120
            and bound_model == connection_id
        ):
            if connection_id:
                return ""
            return validate_key(key or deepseek_key() or "")
    except Exception:
        pass
    raise ConnectionFailure("PROVIDER_STORAGE_FAILED")


def cleanup_deepseek_ticket(ticket: str) -> None:
    _ticket_path(ticket).unlink(missing_ok=True)


def managed_program(name: str) -> list[str] | None:
    if name not in {"claude", "codex", "dsh"}:
        return None
    folder = CAO_HOME_DIR / "provider-tools" / name
    exe = ".exe" if sys.platform == "win32" else ""
    if name == "dsh":
        program = [
            folder / ("node" + exe),
            folder / "node_modules" / "@deepseek-ai" / "dsh" / "lib" / "bin.js",
        ]
    else:
        program = [folder / (name + exe)]
    if all(p.is_file() and p.absolute() == p.resolve() for p in program):
        return [str(p) for p in program]
    return None


def resolve_cli(name: str) -> list[str] | None:
    managed = managed_program(name)
    if managed:
        return managed
    if sys.platform == "win32":
        from cli_agent_orchestrator.providers.native_windows import resolve_program

        return resolve_program(name)
    binary = shutil.which(name)
    return [binary] if binary and Path(binary).is_absolute() else None
