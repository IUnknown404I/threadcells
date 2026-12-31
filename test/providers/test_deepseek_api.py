import json

import httpx
import pytest

from cli_agent_orchestrator.providers.connections import ConnectionFailure
from cli_agent_orchestrator.providers.deepseek_api import create_driver
from cli_agent_orchestrator.providers.deepseek_terminal import TurnContext
from cli_agent_orchestrator.providers.deepseek_tools import AgentTools, Workspace


def context(root, role="reviewer"):
    return TurnContext(
        "deadbeef",
        "session",
        root,
        role,
        "deepseek-flash",
        None,
        "workspace-write",
        "Test",
        frozenset({"fs_*"}),
        frozenset(),
        None,
        {},
        "sk-for-tests-only",
    )


@pytest.mark.asyncio
async def test_conversation_round_trip_and_accounting(tmp_path, monkeypatch):
    (tmp_path / "README.md").write_text("unique content", encoding="utf-8")
    steps = []

    def respond(request):
        assert request.url == httpx.URL("https://api.deepseek.com/chat/completions")
        body = json.loads(request.content)
        assert {tool["function"]["name"] for tool in body["tools"]} == {"read_file", "list_files"}
        steps.append(body)
        answer = {"content": "Finished"}
        reason = "stop"
        if len(steps) == 1:
            reason = "tool_calls"
            answer = {
                "tool_calls": [
                    {
                        "type": "function",
                        "id": "call1",
                        "function": {
                            "name": "read_file",
                            "arguments": json.dumps({"path": "README.md"}),
                        },
                    }
                ]
            }
        return httpx.Response(
            200,
            json={
                "choices": [{"finish_reason": reason, "message": answer}],
                "usage": {"prompt_tokens": 10, "completion_tokens": 4},
            },
        )

    real = httpx.AsyncClient
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        lambda **kwargs: real(transport=httpx.MockTransport(respond), **kwargs),
    )
    ctx = context(tmp_path)
    driver = create_driver(ctx)
    await driver.start()
    try:
        assert await driver.handle_turn("Review") == "Finished"
        assert steps[1]["messages"][-1]["content"] == "unique content"
        assert ctx._usage == (20, 8)
        assert await driver.handle_turn("Continue") == "Finished"
        assert steps[-1]["messages"][-2]["content"] == "Finished"
    finally:
        await driver.close()


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("code", "failure"),
    [
        (401, "KEY_INVALID"),
        (402, "INSUFFICIENT_BALANCE"),
        (429, "RATE_LIMIT"),
        (307, "REQUEST_FAILED"),
    ],
)
async def test_errors_never_replay_or_disclose_provider_data(tmp_path, code, failure, monkeypatch):
    calls = []

    def respond(req):
        calls.append(req.url)
        return httpx.Response(
            code, headers={"location": "https://untrusted.invalid/"}, text="untrusted"
        )

    real = httpx.AsyncClient
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        lambda **kwargs: real(transport=httpx.MockTransport(respond), **kwargs),
    )
    driver = create_driver(context(tmp_path))
    try:
        with pytest.raises(ConnectionFailure, match=failure) as error:
            await driver.handle_turn("Review")
        assert "untrusted" not in str(error.value) and len(calls) == 1
    finally:
        await driver.close()


@pytest.mark.asyncio
async def test_roles_and_write_conflicts(tmp_path):
    tools = AgentTools(context(tmp_path))
    args = {"path": "hello.txt", "content": "first"}
    assert "not available" in await tools.call("write_file", args)
    assert not (tmp_path / "hello.txt").exists()
    developer = AgentTools(context(tmp_path, "developer"))
    assert await developer.call("write_file", args) == "Saved"
    (tmp_path / "hello.txt").write_text("external edit")
    assert await developer.call("write_file", args) != "Saved"
    assert await developer.call("read_file", {"path": "hello.txt"}) == "external edit"
    assert await developer.call("write_file", args) == "Saved"
    assert (tmp_path / "hello.txt").read_text() == "first"


def test_workspace_rejects_links_private_state_and_unsafe_paths(tmp_path, monkeypatch):
    from cli_agent_orchestrator import constants

    monkeypatch.setattr(constants, "CAO_HOME_DIR", tmp_path / "state")
    root = Workspace(tmp_path)
    (tmp_path / "state").mkdir()
    (tmp_path / "state/file").write_text("private")
    assert "state" not in root.run("list_files", {})
    for path in (
        "state/file",
        ".env",
        "../x",
        "x/..",
        "keys.pem",
        "a:b",
        "/root",
        "con",
        "dir\\file",
    ):
        with pytest.raises((ValueError, OSError)):
            root.run("write_file", {"path": path, "content": "test"})
    real = tmp_path / "file"
    real.write_text("private")
    (tmp_path / "link").hardlink_to(real)
    with pytest.raises((OSError, ValueError)):
        root.run("read_file", {"path": "link"})


def test_exit_requires_the_exact_deepseek_adapter():
    from cli_agent_orchestrator.providers.contracts import ProviderLaunchContext
    from cli_agent_orchestrator.providers.deepseek_terminal import DeepSeekProvider
    from cli_agent_orchestrator.services import terminal_service

    target = {
        "id": "deadbeef",
        "tmux_session": "demo",
        "tmux_window": "review",
        "provider": "deepseek_api",
    }
    instance = DeepSeekProvider(
        ProviderLaunchContext(target["id"], target["tmux_session"], target["tmux_window"]),
        "deepseek_api",
        "deepseek-flash",
    )
    terminal_service._validate_exit_provider(target, instance)
    target["provider"] = "deepseek_harness"
    with pytest.raises(terminal_service.ExitAuthorityError, match="provider"):
        terminal_service._validate_exit_provider(target, instance)
