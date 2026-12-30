"""Local API contract for retained F14 result history."""

from datetime import datetime, timezone
from unittest.mock import patch


def _result(result_id="result-1"):
    return {
        "id": result_id,
        "delegation_kind": "assign",
        "status": "complete",
        "authorship": "child_submission",
        "document": {"body_markdown": "done", "format": "legacy_text"},
    }


def test_get_delegation_result_returns_artifact(client):
    with patch(
        "cli_agent_orchestrator.api.main.result_service.read_result", return_value=_result()
    ):
        response = client.get("/delegation-results/result-1")
    assert response.status_code == 200
    assert response.json()["id"] == "result-1"


def test_result_dates_are_explicit_and_document_is_not_rewritten(client):
    stamp = datetime(2026, 12, 30, 15, 37, 57, 797345, tzinfo=timezone.utc)
    stored = stamp.astimezone().replace(tzinfo=None)
    record = {
        **_result(),
        "created_at": stored,
        "updated_at": stored,
        "finalized_at": "2026-12-30T18:37:57.797345+03:00",
        "content_purged_at": None,
        "review": {"superseded_at": stored},
        "document": {"body_markdown": "2026-12-30T15:37:57", "format": "legacy_text"},
    }
    with (
        patch("cli_agent_orchestrator.api.main.result_service.read_result", return_value=record),
        patch("cli_agent_orchestrator.api.main.result_service.list_results", return_value=[record]),
    ):
        detail = client.get("/delegation-results/result-1")
        listing = client.get("/delegation-results")
    assert detail.status_code == listing.status_code == 200
    item = detail.json()
    assert item == listing.json()[0]
    for key in ("created_at", "updated_at", "finalized_at"):
        assert item[key] == stamp.isoformat()
    assert item["review"]["superseded_at"] == stamp.isoformat()
    assert item["content_purged_at"] is None
    assert item["document"]["body_markdown"] == "2026-12-30T15:37:57"
    assert record["created_at"] == record["review"]["superseded_at"] == stored


def test_get_missing_delegation_result_is_not_found(client):
    with patch("cli_agent_orchestrator.api.main.result_service.read_result", return_value=None):
        response = client.get("/delegation-results/missing")
    assert response.status_code == 404


def test_list_delegation_results_forwards_filters(client):
    with patch(
        "cli_agent_orchestrator.api.main.result_service.list_results", return_value=[_result()]
    ) as listed:
        response = client.get("/delegation-results?terminal_id=parent&status=complete&limit=2")
    assert response.status_code == 200
    assert response.json()[0]["status"] == "complete"
    listed.assert_called_once_with("parent", None, "complete", 2, None)
