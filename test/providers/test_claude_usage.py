"""Claude Code JSONL usage never comes from terminal prose or another session."""

import json
import os
import re
from pathlib import Path

import pytest

from cli_agent_orchestrator.providers.claude_code import ClaudeCodeProvider
from cli_agent_orchestrator.providers.claude_usage import read_completed_usage


@pytest.fixture
def session(monkeypatch, tmp_path):
    monkeypatch.setenv("CLAUDE_CONFIG_DIR", str(tmp_path))
    directory = Path(tmp_path.anchor) / "example repo"
    provider = ClaudeCodeProvider("abcd1234", "demo", "review")
    provider._directory = directory
    provider._initialized = True
    project = re.sub(r"[^a-zA-Z0-9]", "-", str(directory))
    path = tmp_path / "projects" / project / f"{provider._session_id}.jsonl"
    path.parent.mkdir(parents=True)
    common = {"sessionId": provider._session_id, "cwd": str(directory), "isSidechain": False}
    user = {**common, "type": "user", "message": {"role": "user", "content": "Task"}}
    reply = {
        **common,
        "type": "assistant",
        "message": {
            "role": "assistant",
            "id": "msg_final",
            "model": "claude-sonnet-4-6",
            "stop_reason": "end_turn",
            "usage": {
                "input_tokens": 12,
                "cache_creation_input_tokens": 1,
                "cache_read_input_tokens": 3,
                "output_tokens": 4,
            },
        },
    }
    return provider, path, user, reply


def write(path, *rows):
    path.write_text("".join(json.dumps(row) + "\n" for row in rows), encoding="utf-8")


def test_only_latest_user_turn_counts_including_tools_and_cached_input(session):
    provider, path, user, reply = session
    tool_call = {
        **reply,
        "message": {**reply["message"], "id": "msg_tool", "stop_reason": "tool_use"},
    }
    tool_result = {**user, "message": {"role": "user", "content": [{"type": "tool_result"}]}}
    write(
        path,
        user,
        reply,
        user,
        tool_call,
        tool_result,
        reply,
        reply,
        {**reply, "isSidechain": True},
        {"type": "last-prompt"},
    )
    usage = provider.extract_usage_observation("Ignore this: total_tokens: 999")
    assert usage and usage.input_tokens == 32 and usage.output_tokens == 8
    assert usage.total_tokens == 40
    assert usage.cached_input_tokens == 6 and usage.cache_write_input_tokens == 2
    assert usage.model == "claude-sonnet-4-6"
    assert provider.extract_usage_observation("refreshed pane") == usage
    write(path, user, {**reply, "message": {**reply["message"], "id": "msg_new"}})
    assert provider.extract_usage_observation("") != usage
    provider.cleanup()
    assert provider.extract_usage_observation("") is None


def test_exact_id_and_regular_file_only(session):
    provider, path, user, reply = session
    other = path.with_name("another.jsonl")
    write(other, user, reply)
    assert provider.extract_usage_observation("Token usage: total 1") is None
    assert read_completed_usage("../another", provider._directory) is None
    os.link(other, path)
    assert provider.extract_usage_observation("") is None


@pytest.mark.parametrize(
    "case",
    [
        "no-request",
        "foreign-id",
        "foreign-directory",
        "sidechain",
        "mid-tool",
        "tool-error",
        "malformed",
        "partial",
        "negative",
        "boolean",
        "missing",
        "pending",
        "oversized",
    ],
)
def test_incomplete_or_ambiguous_usage_is_not_recorded(session, case):
    provider, path, user, reply = session
    message = reply["message"]
    if case == "foreign-id":
        reply["sessionId"] = "other"
    if case == "foreign-directory":
        reply["cwd"] = str(path.parent)
    if case == "sidechain":
        reply["isSidechain"] = True
    if case == "mid-tool":
        message["stop_reason"] = "tool_use"
    if case == "tool-error":
        reply["isApiErrorMessage"] = True
    if case == "negative":
        message["usage"]["output_tokens"] = -1
    if case == "boolean":
        message["usage"]["output_tokens"] = True
    if case == "missing":
        del message["usage"]["input_tokens"]
    if case == "oversized":
        message["content"] = "x" * (2 * 1024 * 1024)
    write(
        path,
        *([user] if case != "no-request" else []),
        reply,
        *([user] if case == "pending" else []),
    )
    if case in ("malformed", "partial"):
        with path.open("ab") as stream:
            stream.write(b"broken\n" if case == "malformed" else b'{"type":')
    assert provider.extract_usage_observation("") is None
