from unittest.mock import patch

from fastapi import HTTPException


def test_legacy_takeover_and_grant_routes_are_not_registered(client):
    paths = {route.path for route in client.app.routes}
    assert "/operator/xhigh-grants" not in paths
    assert "/_internal/managed-attempts/{child_terminal_id}/fence" not in paths
    assert not any(
        "recovery-takeover" in p and p != "/recovery-takeovers/{takeover_id}" for p in paths
    )


def test_takeover_status_requires_operator_and_returns_durable_state(client):
    takeover_id = "b" * 32
    durable = {
        "id": takeover_id,
        "state": "dispatch_uncertain",
        "failure_reason": "RECOVERY_PROVIDER_DISPATCH_UNCERTAIN",
    }
    with (
        patch("cli_agent_orchestrator.api.main._require_operator", return_value="owner"),
        patch(
            "cli_agent_orchestrator.clients.database.get_recovery_takeover",
            return_value=durable,
        ),
    ):
        response = client.get(f"/recovery-takeovers/{takeover_id}")
    assert response.status_code == 200
    assert response.json() == durable

    with patch(
        "cli_agent_orchestrator.api.main._require_operator",
        side_effect=HTTPException(status_code=401, detail="operator required"),
    ):
        rejected = client.get(f"/recovery-takeovers/{takeover_id}")
    assert rejected.status_code == 401
