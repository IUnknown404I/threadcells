"""Inventory of desktop-owned disposable files. Never traverse project or provider roots."""

from __future__ import annotations

import os
import re
import sys
from collections.abc import Iterator, Mapping
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from .models import HousekeepingCandidate, resource_fingerprint

_SERVER_LOG = re.compile(r"cao_\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d\.log(?:\.gz)?", re.ASCII)
_SETTINGS_TEMP = re.compile(r"desktop-settings\.json\.[0-9a-f]{32}\.tmp")
_CACHE_ENTRY = re.compile(r"(?:index|data_[0-3]|f_[0-9a-f]{6}|[0-9a-f]{16}_[01])")
_HTTP_CACHE = Path("WebView2/EBWebView/Default/Cache/Cache_Data")
_LIMIT = 100_000


def _category(home: Path, path: Path) -> str | None:
    if path.parent == home and (
        _SETTINGS_TEMP.fullmatch(path.name) or path.name == "desktop-server.tmp"
    ):
        return "ephemeral"
    if path.parent == home / "logs" and (
        _SERVER_LOG.fullmatch(path.name) or path.name in ("window.log", "desktop.log")
    ):
        return "logs"
    return None


def _identity(category: str, path: Path) -> str:
    return f"{category}:{path.absolute()}"


if sys.platform == "win32":
    import ctypes
    import stat

    import pywintypes
    import win32con
    import win32file

    from cli_agent_orchestrator.utils.windows_files import _check_owner, directory_guard

    @contextmanager
    def _exclusive(path: Path) -> Iterator[tuple[int, str, int, float]]:
        """Caller pins the parent. Deny read/write/delete sharing until disposition."""
        try:
            handle = win32file.CreateFile(
                str(path),
                win32con.DELETE | win32con.GENERIC_READ,
                0,
                None,
                win32con.OPEN_EXISTING,
                win32file.FILE_FLAG_OPEN_REPARSE_POINT,
                None,
            )
            try:
                fd = int(handle)
                info = win32file.GetFileInformationByHandle(fd)
                if (
                    win32file.GetFileType(fd) != win32con.FILE_TYPE_DISK
                    or info[0]
                    & (
                        win32con.FILE_ATTRIBUTE_REPARSE_POINT
                        | win32con.FILE_ATTRIBUTE_DIRECTORY
                        | win32con.FILE_ATTRIBUTE_READONLY
                    )
                    or info[7] != 1
                ):
                    raise PermissionError("Unsafe desktop cleanup file")
                _check_owner(handle, private=False)
                # Native FILE_BASIC_INFO keeps 100 ns precision including ChangeTime,
                # which Python's datetime-based pywin32 conversion rounds down.
                basic = (ctypes.c_longlong * 5)()
                if not ctypes.windll.kernel32.GetFileInformationByHandleEx(
                    ctypes.c_void_p(fd),
                    win32file.FileBasicInfo,
                    ctypes.byref(basic),
                    ctypes.sizeof(basic),
                ):
                    raise ctypes.WinError()
                size = (info[5] << 32) | info[6]
                fingerprint = resource_fingerprint(
                    {
                        "path": str(path),
                        "volume": info[4],
                        "id": info[8:10],
                        "size": size,
                        "created": basic[0],
                        "modified": basic[2],
                        "changed": basic[3],
                    }
                )
                yield fd, fingerprint, size, info[3].timestamp()
            finally:
                handle.Close()
        except pywintypes.error as exc:
            raise ctypes.WinError(exc.winerror) from exc

    def _cache(home: Path) -> HousekeepingCandidate | None:
        # Chromium owns its index and cache blocks. Only the live profile API can
        # clear this data without damaging its internal consistency.
        path = home / _HTTP_CACHE
        size = 0
        try:
            with directory_guard(path, owned=True), os.scandir(path) as entries:
                for index, entry in enumerate(entries):
                    if index >= _LIMIT:
                        raise OSError("Desktop cache inventory limit exceeded")
                    if not _CACHE_ENTRY.fullmatch(entry.name):
                        continue
                    data = entry.stat(follow_symlinks=False)
                    if (
                        stat.S_ISREG(data.st_mode)
                        and not data.st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT
                    ):
                        size += data.st_size
        except FileNotFoundError:
            return None
        if not size:
            return None
        return HousekeepingCandidate(
            category="browser_cache",
            path=str(path),
            canonical_identity=_identity("browser_cache", path),
            fingerprint=resource_fingerprint({"path": str(path)}),
            bytes=size,
            estimated_reclaim_bytes=0,
            action="preserve",
            retention_reason="webview2_disk_cache",
            protection_reason="WEBVIEW2_MANAGED_CACHE",
            resource_kind="inventory",
        )

    def inventory(
        home: Path,
        *,
        now: float,
        full_cleanup: bool = False,
        policy: Mapping[str, Any] | None = None,
    ) -> list[HousekeepingCandidate]:
        home = home.absolute()
        policy = policy or {}
        result: list[HousekeepingCandidate] = []
        with directory_guard(home, owned=True):
            for directory in (home, home / "logs"):
                try:
                    with directory_guard(directory, owned=True), os.scandir(directory) as entries:
                        for index, entry in enumerate(entries):
                            if index >= _LIMIT:
                                raise OSError("Desktop file inventory limit exceeded")
                            path = directory / entry.name
                            category = _category(home, path)
                            if category is None:
                                continue
                            rule = policy.get(category, {})
                            if not full_cleanup and not rule.get("enabled", True):
                                continue
                            minimum = 60 if category == "ephemeral" else 0
                            default = 1440 if category == "ephemeral" else 10080
                            minutes = (
                                minimum
                                if full_cleanup
                                else max(minimum, int(rule.get("retain_minutes", default)))
                            )
                            reason = None
                            try:
                                with _exclusive(path) as (_, fingerprint, size, modified):
                                    if modified >= now - 60 * minutes:
                                        reason = "WITHIN_RETENTION"
                            except FileNotFoundError:
                                continue
                            except OSError:
                                reason = "WINDOWS_FILE_BUSY_OR_UNSAFE"
                                fingerprint = resource_fingerprint({"path": str(path)})
                                size = 0
                                try:
                                    data = entry.stat(follow_symlinks=False)
                                    if (
                                        stat.S_ISREG(data.st_mode)
                                        and not data.st_file_attributes
                                        & stat.FILE_ATTRIBUTE_REPARSE_POINT
                                    ):
                                        size = data.st_size
                                except OSError:
                                    pass
                            result.append(
                                HousekeepingCandidate(
                                    category=category,
                                    path=str(path),
                                    canonical_identity=_identity(category, path),
                                    fingerprint=fingerprint,
                                    bytes=size,
                                    estimated_reclaim_bytes=size if reason is None else 0,
                                    action="delete" if reason is None else "preserve",
                                    retention_reason=f"older_than_{minutes}_minutes",
                                    protection_reason=reason,
                                )
                            )
                except FileNotFoundError:
                    continue
            if full_cleanup or policy.get("browser_cache", {}).get("enabled", True):
                cache = _cache(home)
                if cache:
                    result.append(cache)
        return sorted(result, key=lambda item: item.canonical_identity)

    def delete(home: Path, item: HousekeepingCandidate) -> int:
        """Only execute the exact file selected by a freshly validated server-side plan."""
        home = home.absolute()
        path = Path(item.path)
        category = _category(home, path)
        if (
            category is None
            or item.category != category
            or item.action != "delete"
            or item.protection_reason is not None
            or item.canonical_identity != _identity(category, path)
        ):
            raise PermissionError("Unrecognized desktop cleanup file")
        with directory_guard(home, owned=True), directory_guard(path.parent, owned=True):
            with _exclusive(path) as (fd, fingerprint, size, _):
                if fingerprint != item.fingerprint or size != item.bytes:
                    raise PermissionError("Desktop cleanup file changed")
                win32file.SetFileInformationByHandle(fd, win32file.FileDispositionInfo, True)
        return size
