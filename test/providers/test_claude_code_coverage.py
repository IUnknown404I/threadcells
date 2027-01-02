"""Additional model-based MCP and database tests."""

from unittest.mock import MagicMock, patch

import pytest


@pytest.fixture
def provider():
    """Create a ClaudeCodeProvider with mocked dependencies."""
    with patch("cli_agent_orchestrator.providers.claude_code.tmux_client"):
        from cli_agent_orchestrator.providers.claude_code import ClaudeCodeProvider

        p = ClaudeCodeProvider("tid1", "ses", "win", "test-agent")
        yield p


class TestBuildCommandMcpServerModelDump:
    """Test the model_dump branch in _build_claude_command (line 93)."""

    @patch("cli_agent_orchestrator.providers.claude_code.load_agent_profile")
    def test_mcp_server_with_model_dump(self, mock_load, provider):
        """When mcpServers contains a Pydantic model (not dict), model_dump is called."""
        mock_mcp = MagicMock()
        mock_mcp.model_dump.return_value = {
            "command": "node",
            "args": ["server.js"],
            "env": {},
        }
        # isinstance(mock_mcp, dict) returns False, so the model_dump branch triggers
        mock_profile = MagicMock()
        mock_profile.model = None
        mock_profile.system_prompt = "Test prompt"
        mock_profile.mcpServers = {"my-mcp": mock_mcp}
        mock_profile.allowedTools = None
        mock_load.return_value = mock_profile

        cmd = provider._build_claude_command()

        assert "--mcp-config" in cmd
        mock_mcp.model_dump.assert_called_once_with(exclude_none=True)


class TestDatabaseListAllTerminals:
    """Test list_all_terminals database function (lines 149-151)."""

    def test_list_all_terminals(self, monkeypatch):
        from sqlalchemy import create_engine
        from sqlalchemy.orm import sessionmaker

        from cli_agent_orchestrator.clients import database

        engine = create_engine("sqlite://")
        monkeypatch.setattr(database, "engine", engine)
        monkeypatch.setattr(database, "SessionLocal", sessionmaker(bind=engine))
        try:
            database.Base.metadata.create_all(engine)
            database.create_terminal("tid1", "ses", "win", "kiro_cli", "dev")
            result = database.list_all_terminals()
        finally:
            engine.dispose()

        assert len(result) == 1
        assert result[0]["id"] == "tid1"
        assert result[0]["provider"] == "kiro_cli"
