"""Read public GitHub releases without sending installation or account details."""

import asyncio
import re
import time
from datetime import datetime, timezone
from typing import Any

import httpx

from cli_agent_orchestrator.constants import SERVER_VERSION

RELEASES = "https://api.github.com/repos/IUnknown404I/threadcells/releases"
_VERSION = re.compile(
    r"v?(\d{1,8})\.(\d{1,8})\.(\d{1,8})(?:-(alpha|beta|rc)(?:\.?(\d{1,8}))?)?", re.ASCII
)


def _key(value: str) -> tuple[int, ...] | None:
    match = _VERSION.fullmatch(value)
    if not match:
        return None
    major, minor, patch, stage, number = match.groups()
    rank = ("alpha", "beta", "rc", None).index(stage)
    return int(major), int(minor), int(patch), rank, int(number or 0)


def select_release(current: str, releases: Any) -> dict[str, Any]:
    installed = _key(current)
    if not installed or not isinstance(releases, list):
        raise ValueError("Unknown release format")
    candidates = []
    for item in releases:
        if not isinstance(item, dict) or item.get("draft") is not False:
            continue
        tag = item.get("tag_name")
        version = _key(tag) if isinstance(tag, str) else None
        if not version:
            continue
        if installed[3] == 3 and (version[3] != 3 or item.get("prerelease") is not False):
            continue
        candidates.append((version, tag))
    if not candidates:
        raise ValueError("No matching releases")
    latest, tag = max(candidates)
    return {
        "current": current,
        "tag": tag,
        "status": "available" if latest > installed else "current",
        "checked_at": datetime.now(timezone.utc).isoformat(),
    }


async def _fetch() -> dict[str, Any]:
    async with httpx.AsyncClient(timeout=5) as client:
        response = await client.get(RELEASES, params={"per_page": 100})
        response.raise_for_status()
        return select_release(SERVER_VERSION, response.json())


class ReleaseCheck:
    """Share one check across tabs and throttle manual refreshes per server."""

    def __init__(self) -> None:
        self._lock = asyncio.Lock()
        self._result: dict[str, Any] | None = None
        self._time = 0.0

    async def read(self, refresh: bool = False) -> dict[str, Any]:
        async with self._lock:
            if self._result:
                cooldown, interval = self._delays()
                ttl = cooldown if refresh else interval
                age = time.monotonic() - self._time
                if age < ttl:
                    return self._response(age)
            try:
                self._result = await asyncio.wait_for(_fetch(), timeout=7)
            except (httpx.HTTPError, OSError, ValueError, TimeoutError):
                self._result = {"current": SERVER_VERSION, "status": "unavailable"}
            self._time = time.monotonic()
            return self._response(0)

    def _delays(self) -> tuple[int, int]:
        assert self._result is not None
        return (10, 900) if self._result["status"] == "unavailable" else (60, 43200)

    def _response(self, age: float) -> dict[str, Any]:
        assert self._result is not None
        cooldown, interval = self._delays()
        return {
            **self._result,
            "retry_after": max(0, cooldown - int(age)),
            "next_check": max(1, interval - int(age)),
        }


release_check = ReleaseCheck()
