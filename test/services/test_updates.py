import asyncio
from unittest.mock import AsyncMock

import httpx
import pytest

from cli_agent_orchestrator.services import updates


def release(tag: str, preview: bool = False) -> dict[str, object]:
    return {"tag_name": tag, "draft": False, "prerelease": preview}


def test_channels_and_numeric_order():
    releases = [
        release("v1.9.0"),
        release("v1.10.0-beta.10", True),
        release("v1.10.0-beta.2", True),
        release("v1.9.0-rc.1"),
        dict(release("v2.0.0"), draft=True),
        release("https://example.org/"),
    ]
    assert updates.select_release("1.9.0", releases)["status"] == "current"
    assert updates.select_release("1.9.0-beta", releases)["tag"] == "v1.10.0-beta.10"
    assert updates.select_release("1.10.0-beta.10", releases)["status"] == "current"
    releases.append(release("v1.10.0"))
    assert updates.select_release("1.10.0-beta", releases)["tag"] == "v1.10.0"
    assert updates.select_release("1.11.0", releases)["status"] == "current"


@pytest.mark.parametrize(
    "response", [[], {}, None, [release("not-a-version")], [release("v2.0.0", True)]]
)
def test_unusable_response_is_not_current(response):
    with pytest.raises(ValueError):
        updates.select_release("1.0.0", response)


@pytest.mark.asyncio
async def test_refresh_is_coalesced_and_offline_is_not_current(monkeypatch):
    fetch = AsyncMock(side_effect=[httpx.ConnectError("offline"), {"status": "current"}])
    monkeypatch.setattr(updates, "_fetch", fetch)
    check = updates.ReleaseCheck()
    one, two = await asyncio.gather(check.read(), check.read(True))
    assert one == two and one["status"] == "unavailable"
    assert fetch.await_count == 1
    check._time -= 61
    assert (await check.read())["status"] == "unavailable"
    assert (await check.read(True))["status"] == "current"
    assert fetch.await_count == 2
