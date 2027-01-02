"""Antigravity ACP contract with a subprocess, no credentials or remote requests."""

import asyncio
import sys

import pytest

from cli_agent_orchestrator.models.provider_selection import AgentChoice
from cli_agent_orchestrator.providers import antigravity as agy
from cli_agent_orchestrator.providers.connections import ConnectionFailure
from cli_agent_orchestrator.providers.deepseek_terminal import TurnContext
from cli_agent_orchestrator.services.control_plane_registry import _valid_effort


@pytest.fixture
def acp(tmp_path, monkeypatch):
    script = tmp_path / "cli.py"
    script.write_text(
        r"""
import json,sys,os
assert sys.argv[1]=="acp" and "--dangerously-skip-permissions" not in sys.argv
assert not os.getenv("CAO_TERMINAL_AUTH_TOKEN")
def emit(**data):
    print(json.dumps(dict(jsonrpc="2.0",**data)),flush=True)
state={"model":"fast","thought_level":"low"}
for line in sys.stdin:
    msg=json.loads(line)
    key=msg["method"]
    params=msg["params"]
    answer={}
    if key=="initialize":
        answer={"protocolVersion":1}
    elif key in ("session/new","session/set_config_option"):
        if key=="session/new":
            answer["sessionId"]="sample"
        else:
            state[params["configId"]]=params["value"]
        levels=["none","low"] if state["model"]=="fast" else ["high","extra"]
        answer["configOptions"]=[dict(id=k,currentValue=state[k],options=[dict(value=v,name=v.title()) for v in items]) for k,items in [("model",["fast","deep"]),("thought_level",levels)]]
    elif key=="session/set_mode":
        assert params["modeId"]=="plan"
    elif key=="session/prompt":
        assert state=={"model":"deep","thought_level":"extra"}
        if params["prompt"][0]["text"].endswith("permission"):
            emit(method="session/request_permission",id=22,params={})
            assert json.loads(sys.stdin.readline())["result"]["outcome"]["outcome"]=="cancelled"
        for kind in ("agent_thought_chunk","agent_message_chunk"):
            emit(method="session/update",params=dict(sessionId="sample",update=dict(sessionUpdate=kind,content=dict(type="text",text=kind))))
        answer={"stopReason":"end_turn"}
    else:
        raise AssertionError(key)
    emit(id=msg["id"],result=answer)
""",
        encoding="utf8",
    )
    monkeypatch.setattr(agy, "resolve_cli", lambda name: [sys.executable, str(script)])
    monkeypatch.setattr(agy, "_cache", None)
    return TurnContext(
        "1234abcd",
        "test",
        tmp_path,
        "reviewer",
        "deep",
        "xhigh",
        "read-only",
        "Review",
        frozenset(),
        frozenset(),
        None,
        {},
        "",
    )


def test_catalog_validation_and_legacy_team(acp):
    agy.refresh()
    assert agy.catalog()["default_model"] == "fast"
    assert _valid_effort("antigravity", "fast", "none")
    assert not _valid_effort("antigravity", "fast", "xhigh")
    assert _valid_effort("antigravity", "deep", "xhigh")
    assert not _valid_effort("antigravity", "gone", None)
    assert (
        AgentChoice(provider="antigravity", model="fast", reasoning_level="xhigh").model == "fast"
    )
    assert not _valid_effort("codex", "unknown", "none")


def test_verified_turn_and_denied_permission(acp):
    async def exercise():
        client = agy.Antigravity(acp)
        try:
            await client.start()
            assert await client.handle_turn("review") == "agent_message_chunk"
            with pytest.raises(ConnectionFailure, match="ANTIGRAVITY_PERMISSION_REQUIRED"):
                await client.handle_turn("permission")
        finally:
            await client.close()
        assert client.child.returncode is not None

    asyncio.run(exercise())


def test_recheck_effort_before_prompt(acp):
    acp.model = "fast"

    async def exercise():
        client = agy.Antigravity(acp)
        try:
            with pytest.raises(ConnectionFailure, match="INVALID_PROVIDER_SELECTION"):
                await client.start()
        finally:
            await client.close()

    asyncio.run(exercise())
