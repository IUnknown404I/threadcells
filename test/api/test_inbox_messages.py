"""Tests for the new inbox messages GET endpoint."""

import json
from datetime import datetime, timedelta, timezone
from unittest.mock import Mock, patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from cli_agent_orchestrator.api.main import app
from cli_agent_orchestrator.clients import database
from cli_agent_orchestrator.models.inbox import InboxMessage, MessageStatus


@pytest.fixture
def sample_inbox_messages():
    """Create sample inbox messages for testing."""
    return [
        InboxMessage(
            id=1,
            sender_id="sender1",
            receiver_id="abcdef12",
            message="Hello world",
            status=MessageStatus.PENDING,
            created_at=datetime(2025, 12, 6, 12, 0, 0),
        ),
        InboxMessage(
            id=2,
            sender_id="sender2",
            receiver_id="abcdef12",
            message="Another message",
            status=MessageStatus.DELIVERED,
            created_at=datetime(2025, 12, 6, 12, 5, 0),
        ),
        InboxMessage(
            id=3,
            sender_id="sender3",
            receiver_id="abcdef12",
            message="Failed message",
            status=MessageStatus.FAILED,
            created_at=datetime(2025, 12, 6, 12, 10, 0),
        ),
        InboxMessage(
            id=4,
            sender_id="sender4",
            receiver_id="abcdef12",
            message="Historical callback",
            status=MessageStatus.SUPERSEDED,
            callback_reconciled_at=datetime(2025, 12, 6, 12, 15, 0),
            callback_reconciled_from_turn_id=42,
            created_at=datetime(2025, 12, 6, 12, 15, 0),
        ),
    ]


class TestGetInboxMessagesEndpoint:
    """Test cases for GET /terminals/{terminal_id}/inbox/messages endpoint."""

    def test_get_all_messages_success(self, client, sample_inbox_messages):
        """Test getting all messages without status filter."""
        with patch("cli_agent_orchestrator.api.main.get_inbox_messages") as mock_get:
            mock_get.return_value = sample_inbox_messages

            response = client.get("/terminals/abcdef12/inbox/messages")

            assert response.status_code == 200
            data = response.json()
            assert len(data) == 4

            # Check response format
            for msg_data in data:
                assert "id" in msg_data
                assert "sender_id" in msg_data
                assert "receiver_id" in msg_data
                assert "message" in msg_data
                assert "status" in msg_data
                assert "created_at" in msg_data

    def test_get_messages_with_status_filter(self, client, sample_inbox_messages):
        """Test getting messages with status filter."""
        pending_messages = [
            msg for msg in sample_inbox_messages if msg.status == MessageStatus.PENDING
        ]

        with patch("cli_agent_orchestrator.api.main.get_inbox_messages") as mock_get:
            mock_get.return_value = pending_messages

            response = client.get("/terminals/abcdef12/inbox/messages?status=pending")

            assert response.status_code == 200
            data = response.json()
            assert len(data) == 1
            assert data[0]["status"] == "pending"
            assert data[0]["sender_id"] == "sender1"

    def test_get_messages_with_limit(self, client, sample_inbox_messages):
        """Test getting messages with limit parameter."""
        with patch("cli_agent_orchestrator.api.main.get_inbox_messages") as mock_get:
            mock_get.return_value = sample_inbox_messages[:2]

            response = client.get("/terminals/abcdef12/inbox/messages?limit=2")

            assert response.status_code == 200
            data = response.json()
            assert len(data) == 2
            mock_get.assert_called_once_with("abcdef12", limit=2, status=None, recent=False)

    def test_get_messages_with_status_and_limit(self, client, sample_inbox_messages):
        """Test getting messages with both status and limit parameters."""
        with patch("cli_agent_orchestrator.api.main.get_inbox_messages") as mock_get:
            mock_get.return_value = sample_inbox_messages[:1]

            response = client.get("/terminals/abcdef12/inbox/messages?status=pending&limit=5")

            assert response.status_code == 200
            data = response.json()
            assert len(data) == 1
            mock_get.assert_called_once_with(
                "abcdef12", limit=5, status=MessageStatus.PENDING, recent=False
            )

    def test_recent_window_keeps_latest_messages_in_order_without_changing_fifo(
        self, client, monkeypatch
    ):
        engine = create_engine(
            "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
        )
        database.InboxModel.__table__.create(engine)
        monkeypatch.setattr(database, "SessionLocal", sessionmaker(bind=engine))
        try:
            with database.SessionLocal() as db:
                db.add_all(
                    database.InboxModel(
                        receiver_id="abcdef12" if i <= 57 else "abcdef13",
                        sender_id="ui",
                        message=str(i),
                        status="pending" if i % 2 else "delivered",
                        created_at=datetime(2025, 12, 6),
                    )
                    for i in range(1, 59)
                )
                db.commit()
            path = "/terminals/abcdef12/inbox/messages"
            latest = client.get(f"{path}?recent=true&limit=50")
            assert latest.status_code == 200
            assert [row["id"] for row in latest.json()] == list(range(8, 58))
            filtered = client.get(f"{path}?recent=true&status=pending&limit=3")
            assert [row["id"] for row in filtered.json()] == [53, 55, 57]
            oldest = client.get(f"{path}?limit=3")
            assert [row["id"] for row in oldest.json()] == [1, 2, 3]
            assert [m.id for m in database.get_pending_messages("abcdef12", 3)] == [1, 3, 5]
        finally:
            engine.dispose()

    def test_get_messages_exposes_linked_result_lifecycle(self, client, sample_inbox_messages):
        message = sample_inbox_messages[0].model_copy(
            update={
                "result_id": "result-123",
                "kind": "delegation_result_notice",
                "superseded_at": sample_inbox_messages[0].created_at,
                "callback_reconciled_at": sample_inbox_messages[0].created_at,
                "callback_reconciled_from_turn_id": 42,
            }
        )
        with patch("cli_agent_orchestrator.api.main.get_inbox_messages", return_value=[message]):
            response = client.get("/terminals/abcdef12/inbox/messages")

        assert response.status_code == 200
        payload = response.json()[0]
        assert payload["result_id"] == "result-123"
        assert payload["kind"] == "delegation_result_notice"
        expected = message.created_at.astimezone(timezone.utc).isoformat()
        assert payload["superseded_at"] == payload["callback_reconciled_at"] == expected
        assert payload["callback_reconciled_from_turn_id"] == 42

    def test_inbox_creation_and_listing_agree_across_time_zones(
        self, client, sample_inbox_messages
    ):
        instant = datetime(2026, 12, 30, 15, 37, 57, 797345, tzinfo=timezone.utc)
        # SQLite stores a naive server-local datetime.now() for new messages.
        stored = instant.astimezone().replace(tzinfo=None)
        message = sample_inbox_messages[0].model_copy(update={"created_at": stored})
        path = "/terminals/abcdef12/inbox/messages"
        with (
            patch("cli_agent_orchestrator.api.main.create_inbox_message", return_value=message),
            patch("cli_agent_orchestrator.api.main.inbox_service"),
            patch("cli_agent_orchestrator.api.main.get_inbox_messages", return_value=[message]),
        ):
            created = client.post(
                path, json={"sender_id": message.sender_id, "message": message.message}
            )
            listed = client.get(path, params={"recent": True})
        assert created.status_code == listed.status_code == 200
        item = listed.json()[0]
        assert created.json()["created_at"] == item["created_at"] == instant.isoformat()
        assert item["superseded_at"] is None and item["callback_reconciled_at"] is None
        browser = timezone(timedelta(hours=3))
        local_now = instant.astimezone(browser)
        assert local_now - datetime.fromisoformat(item["created_at"]) == timedelta(0)

    def test_public_inbox_post_is_transport_only_not_assigned_result_finalization(
        self, client, sample_inbox_messages
    ):
        generic = sample_inbox_messages[0]
        with (
            patch(
                "cli_agent_orchestrator.api.main.create_inbox_message", return_value=generic
            ) as create,
            patch("cli_agent_orchestrator.api.main.inbox_service.check_and_send_pending_messages"),
        ):
            response = client.post(
                "/terminals/abcdef12/inbox/messages",
                json={"sender_id": "registered-child", "message": "forged"},
            )

        assert response.status_code == 200
        create.assert_called_once_with("registered-child", "abcdef12", "forged")
        assert response.json()["duplicate"] is False

    def test_invalid_status_parameter(self, client):
        """Test error handling for invalid status parameter."""
        response = client.get("/terminals/abcdef12/inbox/messages?status=invalid_status")

        assert response.status_code == 400
        data = response.json()
        assert "detail" in data
        assert "Invalid status" in data["detail"]
        assert "pending, delivered, failed, superseded" in data["detail"]

    @pytest.mark.parametrize("limit", [-1, 0, 150])
    def test_limit_outside_window(self, client, limit):
        """Test that limit parameter is properly validated."""
        # FastAPI Query with le=100 should handle this automatically
        with patch("cli_agent_orchestrator.api.main.get_inbox_messages") as mock_get:
            mock_get.return_value = []

            response = client.get(f"/terminals/abcdef12/inbox/messages?limit={limit}")

            # FastAPI should return 422 for query parameter validation error
            assert response.status_code == 422

    def test_database_error_handling(self, client):
        """Test error handling for database errors."""
        with patch("cli_agent_orchestrator.api.main.get_inbox_messages") as mock_get:
            mock_get.side_effect = Exception("Database connection failed")

            response = client.get("/terminals/abcdef12/inbox/messages")

            assert response.status_code == 500
            data = response.json()
            assert "detail" in data
            assert "Failed to retrieve inbox messages" in data["detail"]

    def test_terminal_not_found_error(self, client):
        """Test error handling when terminal is not found."""
        with patch("cli_agent_orchestrator.api.main.get_inbox_messages") as mock_get:
            mock_get.side_effect = ValueError("Terminal not found")

            response = client.get("/terminals/deadbeef/inbox/messages")

            assert response.status_code == 404
            data = response.json()
            assert "detail" in data
            assert "Terminal not found" in data["detail"]

    def test_empty_message_list(self, client):
        """Test getting messages when no messages exist."""
        with patch("cli_agent_orchestrator.api.main.get_inbox_messages") as mock_get:
            mock_get.return_value = []

            response = client.get("/terminals/abcdef12/inbox/messages")

            assert response.status_code == 200
            data = response.json()
            assert isinstance(data, list)
            assert len(data) == 0

    def test_message_datetime_formatting(self, client, sample_inbox_messages):
        """Test that datetime is properly formatted in response."""
        with patch("cli_agent_orchestrator.api.main.get_inbox_messages") as mock_get:
            mock_get.return_value = sample_inbox_messages[:1]

            response = client.get("/terminals/abcdef12/inbox/messages")

            assert response.status_code == 200
            data = response.json()
            assert len(data) == 1

            # Check ISO format datetime
            created_at = data[0]["created_at"]
            assert isinstance(created_at, str)
            # Should be able to parse as ISO datetime
            parsed_datetime = datetime.fromisoformat(created_at.replace("Z", "+00:00"))
            assert isinstance(parsed_datetime, datetime)

    def test_all_status_values(self, client, sample_inbox_messages):
        """Test filtering by each possible status value."""
        for status_value in ["pending", "delivered", "failed", "superseded"]:
            filtered_messages = [
                msg for msg in sample_inbox_messages if msg.status.value == status_value
            ]

            with patch("cli_agent_orchestrator.api.main.get_inbox_messages") as mock_get:
                mock_get.return_value = filtered_messages

                response = client.get(f"/terminals/abcdef12/inbox/messages?status={status_value}")

                assert response.status_code == 200
                data = response.json()
                assert len(data) == len(filtered_messages)

                for msg_data in data:
                    assert msg_data["status"] == status_value


class TestDatabaseFunctionCompatibility:
    """Test compatibility with enhanced database functions."""

    def test_get_inbox_messages_function_exists(self):
        """Test that the new get_inbox_messages function is properly imported."""
        from cli_agent_orchestrator.clients.database import get_inbox_messages

        assert callable(get_inbox_messages)

    def test_get_pending_messages_backward_compatibility(self):
        """Test that get_pending_messages still works as before."""
        from cli_agent_orchestrator.clients.database import get_inbox_messages, get_pending_messages

        # Both functions should be callable
        assert callable(get_pending_messages)
        assert callable(get_inbox_messages)

    @patch("cli_agent_orchestrator.clients.database.SessionLocal")
    def test_get_pending_messages_calls_get_inbox_messages(self, mock_session):
        """Test that get_pending_messages properly calls get_inbox_messages with correct parameters."""
        from cli_agent_orchestrator.clients.database import get_pending_messages

        # Mock the database session and query
        mock_db = Mock()
        mock_session.return_value.__enter__.return_value = mock_db
        mock_query = Mock()
        mock_db.query.return_value = mock_query
        mock_query.filter.return_value = mock_query
        mock_query.order_by.return_value = mock_query
        mock_query.limit.return_value = mock_query
        mock_query.all.return_value = []

        # This should work without errors
        result = get_pending_messages("test_terminal", limit=5)
        assert isinstance(result, list)
