"""Validate MCP receipts at the actual JSON boundary, including ambiguous sends."""

import asyncio
import inspect
import json
import runpy
from unittest.mock import patch

import pytest
import requests

from cli_agent_orchestrator.mcp_server import server
from cli_agent_orchestrator.models.inbox import OrchestrationType
from cli_agent_orchestrator.models.result import HandoffResultDocumentV1


def _response(payload: object, status: int = 200) -> requests.Response:
    response = requests.Response()
    response.status_code = status
    response._content = json.dumps(payload).encode()
    response.headers["Content-Type"] = "application/json"
    return response


@pytest.mark.parametrize("enabled", [False, True])
def test_delegation_tool_names_and_schemas_are_stable(monkeypatch, enabled):
    monkeypatch.setenv("CAO_ENABLE_WORKING_DIRECTORY", str(enabled))
    # Build each registry in isolation, without reloading the process-wide module.
    namespace = runpy.run_path(server.__file__)
    for name in ("handoff", "assign"):
        tool = asyncio.run(namespace["mcp"].get_tool(name))
        assert tool.name == name
        assert tool.fn is namespace[name]
        assert set(tool.parameters["required"]) == {"logical_turn_id", "agent_profile", "message"}
        properties = tool.parameters["properties"]
        assert ("working_directory" in properties) is enabled
        assert ("## Working Directory" in tool.description) is enabled
        parameters = inspect.signature(namespace[name]).parameters
        if enabled:
            assert parameters["working_directory"].default is None
        if name == "handoff":
            assert "replaces_assignment_id" in properties
            assert properties["timeout"]["default"] == 600
            assert properties["timeout"]["minimum"] == 1
            assert properties["timeout"]["maximum"] == 3600
            assert parameters["timeout"].default == 600
            assert set(tool.output_schema["required"]) == {"success", "message"}
        else:
            assert {"reviewer_terminal_id", "review_revision"} <= properties.keys()


def test_skill_tool_keeps_plain_markdown_and_unwrapped_errors():
    tool = asyncio.run(server.mcp.get_tool("load_skill"))
    assert tool.output_schema is None
    with patch.object(server.requests, "get", return_value=_response({"content": "# Hello"})):
        result = asyncio.run(tool.run({"name": "example"}))
    assert result.structured_content is None
    assert result.content[0].text == "# Hello"
    with patch.object(server.requests, "get", return_value=_response({"detail": "missing"}, 404)):
        result = asyncio.run(tool.run({"name": "example"}))
    assert result.structured_content == {"success": False, "error": "missing"}


@pytest.mark.parametrize(
    "receipt",
    [
        {"success": True},
        {
            "success": True,
            "queued": True,
            "status": "queued_provider_execution",
            "reason_code": "PROVIDER_EXECUTION_CAPACITY_EXHAUSTED",
        },
        {
            "success": True,
            "queued": True,
            "status": "queued_runtime_recovery",
            "reason_code": "runtime_recovery",
            "turn_id": 57,
        },
    ],
)
def test_direct_input_preserves_immediate_and_deferred_receipts(receipt):
    with patch.object(server.requests, "post", return_value=_response(receipt)):
        result = server._send_direct_input("worker", "task", OrchestrationType.HANDOFF, "binding")
    assert result == receipt


@pytest.mark.parametrize(
    "payload",
    [
        None,
        [],
        {},
        {"success": False},
        {"success": "false"},
        {"success": True, "queued": "false"},
        {"success": True, "accepted": False},
        {"success": True, "queued": True, "status": {}},
        {"success": True, "queued": True, "reason_code": []},
    ],
)
@pytest.mark.parametrize("persisted", [False, True])
def test_uncertain_assignment_checks_the_exact_binding_without_resending(
    payload, persisted, monkeypatch
):
    monkeypatch.setenv("CAO_TERMINAL_ID", "parent")
    retained = {"accepted": True, "queued": True} if persisted else None
    with (
        patch.object(server, "_create_terminal", return_value=("worker", "codex")),
        patch.object(server, "wait_until_terminal_status", return_value=True),
        patch.object(server, "register_child_assignment", return_value=True),
        patch.object(server, "issue_workflow_input_binding", return_value="binding"),
        patch.object(server.requests, "post", return_value=_response(payload)) as post,
        patch.object(server, "get_workflow_input_binding_delivery", return_value=retained) as read,
        patch.object(server, "cancel_child_assignments_for_terminal") as cancel,
    ):
        result = server._assign_impl("developer", "review changes")
    post.assert_called_once()
    read.assert_called_once_with(
        "worker", "binding", expected_payload=post.call_args.kwargs["json"]["message"]
    )
    assert result["success"] is persisted
    if persisted:
        assert result["queued"] is True
        cancel.assert_not_called()
    else:
        cancel.assert_called_once_with("worker")


@pytest.mark.parametrize(
    "payload",
    [
        [],
        {"success": "true"},
        {"success": True, "receiver_id": "not-this-worker"},
        {"success": True, "accepted": False},
        {"success": True, "message_id": []},
        {"success": True, "message_id": True},
        {"success": True, "duplicate": "false"},
    ],
)
def test_unconfirmed_inbox_response_is_not_a_success(payload, monkeypatch):
    monkeypatch.setenv("CAO_TERMINAL_ID", "parent")
    with patch.object(server.requests, "post", return_value=_response(payload)) as post:
        result = server._send_message_impl("worker", "message")
    assert result["success"] is False
    post.assert_called_once()


def test_inbox_preserves_the_server_receipt(monkeypatch):
    monkeypatch.setenv("CAO_TERMINAL_ID", "parent")
    receipt = {
        "success": True,
        "duplicate": False,
        "message_id": 12,
        "sender_id": "parent",
        "receiver_id": "worker",
        "created_at": "2026-01-01T00:00:00Z",
    }
    with patch.object(server.requests, "post", return_value=_response(receipt)):
        assert server._send_message_impl("worker", "message") == receipt


@pytest.mark.parametrize(
    ("status", "payload"),
    [(200, []), (200, {"content": {"private": "sample-text"}}), (404, ["sample-text"])],
)
def test_invalid_skill_payload_returns_a_structured_error_not_the_raw_body(status, payload):
    with patch.object(server.requests, "get", return_value=_response(payload, status)):
        result = server._load_skill_impl("missing")
    assert isinstance(result, dict)
    assert result["success"] is False
    assert "sample-text" not in result["error"]


@pytest.mark.parametrize(
    ("status", "receipt", "accepted"),
    [
        (200, {"accepted": True, "result_id": "r1", "duplicate": True}, True),
        (200, {"accepted": "true", "result_id": "r1"}, False),
        (200, {"accepted": True}, False),
        (200, None, False),
        (409, {"detail": "submission_conflict"}, False),
    ],
)
def test_structured_result_requires_a_valid_receipt(status, receipt, accepted, monkeypatch):
    monkeypatch.setenv("CAO_TERMINAL_AUTH_TOKEN", "local-test")
    document = HandoffResultDocumentV1(
        format="v1",
        body_markdown="reviewed",
        summary=None,
        changed_files=[],
        checks=[],
        risks=[],
        blockers=[],
    )
    with patch.object(server.requests, "post", return_value=_response(receipt, status)):
        result = asyncio.run(server.submit_handoff_result_v1(2, document))
    assert result["accepted"] is accepted
    if accepted:
        assert result == receipt
    elif status == 409:
        assert result["error"] == "submission_conflict"
