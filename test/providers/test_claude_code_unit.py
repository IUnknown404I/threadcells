"""Contract tests for interactive Claude Code on tmux and Windows ConPTY."""

import json
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest

from cli_agent_orchestrator.models.terminal import TerminalStatus
from cli_agent_orchestrator.providers import claude_code
from cli_agent_orchestrator.providers.claude_code import ClaudeCodeProvider, ProviderError

RULE = "─" * 82
READY = f"Claude Code v2.1.352\n{RULE}\n❯\xa0\n{RULE}\n ⏸ manual mode on · ? for shortcuts"
TRUST = (
    f"{RULE}\n Accessing workspace:\n\n /srv/repo\n"
    " Quick safety check: Is this a project you created or one you trust?\n"
    " ❯ No, exit\n   Yes, I trust this folder\n enter to confirm · esc to cancel"
)


@pytest.fixture
def client(monkeypatch):
    fake = MagicMock()
    monkeypatch.setattr(claude_code, "tmux_client", fake)
    monkeypatch.setattr(claude_code, "wait_for_shell", MagicMock(return_value=True))
    monkeypatch.setattr(claude_code, "sys", SimpleNamespace(platform="linux"))
    monkeypatch.setattr(claude_code, "resolve_cli", lambda name: None)
    monkeypatch.delenv("CLAUDE_CONFIG_DIR", raising=False)
    fake.get_history.side_effect = ["zsh ❯ ", READY]
    fake.get_pane_current_command.return_value = "bash"
    return fake


class TestClaudeCodeProviderInitialization:
    def test_initialize_success(self, client):
        provider = ClaudeCodeProvider("test123", "s", "w")
        assert provider.initialize() and provider.is_process_alive()
        assert provider.initialize()  # a repeated call cannot inject another command
        claude_code.wait_for_shell.assert_called_once()
        client.send_keys.assert_called_once()
        session, window, command = client.send_keys.call_args.args
        assert (session, window) == ("s", "w")
        assert "--permission-mode default" in command
        assert "--strict-mcp-config" in command
        assert "--dangerously-skip-permissions" not in command
        assert provider.paste_enter_count == 1

    def test_initialize_shell_timeout(self, client):
        claude_code.wait_for_shell.return_value = False
        with pytest.raises(TimeoutError, match="Shell initialization timed out"):
            ClaudeCodeProvider("test123", "s", "w").initialize()
        client.send_keys.assert_not_called()

    def test_initialize_timeout(self, client, monkeypatch):
        # A previous shell prompt and an incomplete banner are not readiness.
        client.get_history.side_effect = ["❯ ", "❯ ", "Welcome to Claude Code v2.1.352"]
        monkeypatch.setattr(claude_code, "time", MagicMock())
        claude_code.time.monotonic.side_effect = [0, 1, 2, 31]
        with pytest.raises(TimeoutError, match="Claude Code initialization timed out"):
            ClaudeCodeProvider("test123", "s", "w").initialize()

    def test_initialize_with_agent_profile_and_mcp(self, client, monkeypatch):
        profile = SimpleNamespace(
            model="sonnet",
            system_prompt="Review changes",
            mcpServers={"server1": {"command": "test", "args": ["--flag"]}},
        )
        load = MagicMock(return_value=profile)
        monkeypatch.setattr(claude_code, "load_agent_profile", load)
        assert ClaudeCodeProvider("test123", "s", "w", "test-agent").initialize()
        command = client.send_keys.call_args.args[2]
        load.assert_called_once_with("test-agent")
        assert "--model sonnet" in command
        assert "--append-system-prompt 'Review changes'" in command
        assert "--mcp-config" in command

    def test_initialize_with_invalid_agent_profile(self, client):
        with patch.object(claude_code, "load_agent_profile", side_effect=FileNotFoundError):
            with pytest.raises(ProviderError, match="Failed to load agent profile"):
                ClaudeCodeProvider("test123", "s", "w", "missing").initialize()
        client.send_keys.assert_not_called()

    @pytest.mark.parametrize(
        "screen",
        [
            TRUST,
            "❯ 1. No, exit\n  2. Yes, I accept",
            "Choose the text style that looks best with your terminal",
            "Select login method:\n❯ 1. Claude account with subscription",
            "Browser didn't open? Use the URL below to sign in\nPaste code here if prompted >",
            "Do you trust the files in this folder?\n❯ 1. Yes, proceed",
        ],
    )
    @pytest.mark.parametrize("platform", ["linux", "win32"])
    def test_startup_waits_without_keypresses_or_profile_edits(
        self, client, monkeypatch, tmp_path, platform, screen
    ):
        monkeypatch.setenv("CLAUDE_CONFIG_DIR", str(tmp_path))
        monkeypatch.setenv("CLAUDE_CODE_OAUTH_TOKEN", "local-placeholder")
        monkeypatch.setattr(claude_code.sys, "platform", platform)
        monkeypatch.setattr(claude_code.native_windows, "provider_argv", lambda args: args)
        client.get_history.side_effect = ([""] if platform == "linux" else []) + [
            screen,
            screen,
            READY,
        ]
        provider = ClaudeCodeProvider("test123", "s", "w")
        assert provider.initialize()
        assert provider.get_status() == TerminalStatus.WAITING_USER_ANSWER
        assert provider.get_status() == TerminalStatus.IDLE
        client.send_raw_keys.assert_not_called()
        client.send_special_key.assert_not_called()
        if platform == "linux":
            client.send_keys.assert_called_once()
            command = client.send_keys.call_args.args[2]
            assert "local-placeholder" not in command
        else:
            client.send_keys.assert_not_called()
            call = client.launch_provider.call_args
            assert call.kwargs["env"]["CLAUDE_CONFIG_DIR"] == str(tmp_path)
            assert call.kwargs["env"]["CLAUDE_CODE_OAUTH_TOKEN"] == "local-placeholder"
            assert "local-placeholder" not in str(call.args)
            assert call.kwargs["exit_marker"] == provider._exit_marker
        assert not list(tmp_path.iterdir())

    def test_network_startup_failure_does_not_echo_details(self, client):
        client.get_history.side_effect = ["", "Unable to connect to Anthropic services\nprivate"]
        with pytest.raises(ProviderError, match="Check connectivity") as error:
            ClaudeCodeProvider("test123", "s", "w").initialize()
        assert "private" not in str(error.value)

    @pytest.mark.parametrize(
        "code,status", [(0, TerminalStatus.COMPLETED), (2, TerminalStatus.ERROR)]
    )
    def test_exit_requires_exact_per_launch_marker(self, client, code, status):
        provider = ClaudeCodeProvider("test123", "s", "w")
        assert provider.initialize()
        marker = provider._exit_marker
        client.get_history.side_effect = [
            f"printf '{marker}:0'\n__CAO_CLAUDE_EXIT_old__:0\n{READY}",
            f"{READY}\n{marker}:{code}\n❯ ",
            "❯ ",
        ]
        assert provider.get_status() == TerminalStatus.IDLE
        assert provider.is_process_alive()
        assert provider.get_status() == status
        assert not provider.is_process_alive()
        assert provider.get_status() == status

    def test_startup_exit_is_not_a_shell_prompt(self, client):
        provider = ClaudeCodeProvider("test123", "s", "w")
        client.get_history.side_effect = lambda *_: (
            f"{provider._exit_marker}:1\n❯ " if client.send_keys.called else ""
        )
        with pytest.raises(ProviderError, match="closed before"):
            provider.initialize()
        assert not provider.is_process_alive()

    @pytest.mark.parametrize("host", ["bash", "threadcells-idle"])
    def test_recovered_terminal_requires_matching_exit_and_inactive_process(self, client, host):
        original = ClaudeCodeProvider("abcd1234", "s", "w")
        assert original.initialize()
        restored = ClaudeCodeProvider("abcd1234", "s", "w")
        different = ClaudeCodeProvider("abcde123", "s", "w")
        client.get_history.side_effect = None
        client.get_history.return_value = f"\n{original._exit_marker}:0\n"
        client.get_pane_current_command.return_value = "claude"
        restored.get_status()
        assert restored.is_process_alive()
        client.get_pane_current_command.return_value = host
        different.get_status()
        assert different.is_process_alive()
        assert restored.get_status() == TerminalStatus.COMPLETED
        assert not restored.is_process_alive()


class TestClaudeCodeProviderStatusDetection:
    """Tests for ClaudeCodeProvider status detection."""

    @patch("cli_agent_orchestrator.providers.claude_code.tmux_client")
    def test_get_status_idle_old_prompt(self, mock_tmux):
        """Test IDLE status detection with old '>' prompt."""
        mock_tmux.get_history.return_value = "> "

        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        status = provider.get_status()

        assert status == TerminalStatus.IDLE

    @patch("cli_agent_orchestrator.providers.claude_code.tmux_client")
    def test_get_status_idle_new_prompt(self, mock_tmux):
        """Test IDLE status detection with new '❯' prompt."""
        mock_tmux.get_history.return_value = "❯ "

        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        status = provider.get_status()

        assert status == TerminalStatus.IDLE

    @patch("cli_agent_orchestrator.providers.claude_code.tmux_client")
    def test_get_status_idle_with_ansi_codes(self, mock_tmux):
        """Test IDLE status detection with ANSI codes around prompt."""
        mock_tmux.get_history.return_value = (
            "\x1b[2m\x1b[38;2;136;136;136m────────────\n"
            '\x1b[0m❯ \x1b[7mT\x1b[0;2mry\x1b[0m \x1b[2m"hello"\x1b[0m\n'
            "\x1b[2m\x1b[38;2;136;136;136m────────────\x1b[0m"
        )

        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        status = provider.get_status()

        assert status == TerminalStatus.IDLE

    @patch("cli_agent_orchestrator.providers.claude_code.tmux_client")
    def test_get_status_completed(self, mock_tmux):
        """Test COMPLETED status detection."""
        mock_tmux.get_history.return_value = "⏺ Here is the response\n> "

        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        status = provider.get_status()

        assert status == TerminalStatus.COMPLETED

    @patch("cli_agent_orchestrator.providers.claude_code.tmux_client")
    def test_get_status_completed_with_new_prompt(self, mock_tmux):
        """Test COMPLETED status detection with new '❯' prompt."""
        mock_tmux.get_history.return_value = "⏺ Here is the response\n❯ "

        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        status = provider.get_status()

        assert status == TerminalStatus.COMPLETED

    @patch("cli_agent_orchestrator.providers.claude_code.tmux_client")
    def test_get_status_processing(self, mock_tmux):
        """Test PROCESSING status detection."""
        mock_tmux.get_history.return_value = "✶ Processing… (esc to interrupt)"

        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        status = provider.get_status()

        assert status == TerminalStatus.PROCESSING

    @patch("cli_agent_orchestrator.providers.claude_code.tmux_client")
    def test_get_status_processing_minimal_spinner(self, mock_tmux):
        """Test PROCESSING detection with minimal spinner format (no parenthesized text)."""
        mock_tmux.get_history.return_value = "✻ Orbiting…"

        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        status = provider.get_status()

        assert status == TerminalStatus.PROCESSING

    @patch("cli_agent_orchestrator.providers.claude_code.tmux_client")
    def test_get_status_processing_beats_stale_completed(self, mock_tmux):
        """Test that PROCESSING is detected even when stale ⏺ and ❯ markers are in scrollback."""
        mock_tmux.get_history.return_value = (
            "⏺ Previous response from init\n"
            "❯ user task message\n"
            "⏺ Let me read the file\n"
            "✻ Orbiting…"
        )

        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        status = provider.get_status()

        assert status == TerminalStatus.PROCESSING

    @patch("cli_agent_orchestrator.providers.claude_code.tmux_client")
    def test_get_status_completed_despite_stale_spinner_in_scrollback(self, mock_tmux):
        """Stale spinner in scrollback must not block COMPLETED detection (#104)."""
        mock_tmux.get_history.return_value = (
            "✻ Orbiting…\n"
            "⏺ Previous response\n"
            "❯ user sent new task\n"
            "⏺ Completed response\n"
            "❯ "
        )

        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        assert provider.get_status() == TerminalStatus.COMPLETED

    @patch("cli_agent_orchestrator.providers.claude_code.tmux_client")
    def test_get_status_idle_despite_stale_spinner_in_scrollback(self, mock_tmux):
        """Stale spinner in scrollback must not block IDLE detection (#104)."""
        mock_tmux.get_history.return_value = (
            "✶ Processing… (esc to interrupt)\n" "Some previous output\n" "❯ "
        )

        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        assert provider.get_status() == TerminalStatus.IDLE

    @patch("cli_agent_orchestrator.providers.claude_code.tmux_client")
    def test_get_status_processing_spinner_before_separator(self, mock_tmux):
        """Spinner immediately before ──────── separator → PROCESSING (structural check)."""
        mock_tmux.get_history.return_value = (
            "❯ do the task\n"
            "⏺ Let me read the file\n"
            "✢ Thinking…\n"
            "\n"
            "────────────────────────\n"
            "❯ "
        )
        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        assert provider.get_status() == TerminalStatus.PROCESSING

    @patch("cli_agent_orchestrator.providers.claude_code.tmux_client")
    def test_get_status_completed_no_spinner_before_separator(self, mock_tmux):
        """Response text (no spinner) before separator → COMPLETED, not PROCESSING."""
        mock_tmux.get_history.return_value = (
            "❯ do the task\n" "⏺ Here is the completed response\n" "────────────────────────\n" "❯ "
        )
        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        assert provider.get_status() == TerminalStatus.COMPLETED

    @patch("cli_agent_orchestrator.providers.claude_code.tmux_client")
    def test_get_status_stale_spinner_far_back_not_processing(self, mock_tmux):
        """Stale spinner far back in scrollback + current separator with no spinner → COMPLETED."""
        mock_tmux.get_history.return_value = (
            "✢ Thinking…\n"
            "⏺ Old response from first task line 1\n"
            "Old response from first task line 2\n"
            "Old response from first task line 3\n"
            "Old response from first task line 4\n"
            "────────────────────────\n"
            "❯ second task\n"
            "⏺ Completed second response\n"
            "────────────────────────\n"
            "❯ "
        )
        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        assert provider.get_status() == TerminalStatus.COMPLETED

    @patch("cli_agent_orchestrator.providers.claude_code.tmux_client")
    def test_get_status_processing_no_separator_yet(self, mock_tmux):
        """Early execution with spinner but no separator yet → position fallback PROCESSING."""
        mock_tmux.get_history.return_value = "✻ Orbiting…"
        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        assert provider.get_status() == TerminalStatus.PROCESSING

    @patch("cli_agent_orchestrator.providers.claude_code.tmux_client")
    def test_get_status_processing_ansi_separator(self, mock_tmux):
        """Spinner before separator with ANSI colour codes on separator → PROCESSING."""
        mock_tmux.get_history.return_value = (
            "❯ do the task\n"
            "⏺ Reading file…\n"
            "✽ Cooking…\n"
            "\n"
            "\x1b[38;5;244m────────────────────────\x1b[0m\n"
            "❯ "
        )
        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        assert provider.get_status() == TerminalStatus.PROCESSING

    @patch("cli_agent_orchestrator.providers.claude_code.tmux_client")
    def test_get_status_processing_middle_dot_spinner(self, mock_tmux):
        """New · Swirling… spinner variant → PROCESSING via structural check."""
        mock_tmux.get_history.return_value = (
            "❯ do the task\n" "· Swirling…\n" "\n" "────────────────────────\n" "❯ "
        )
        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        assert provider.get_status() == TerminalStatus.PROCESSING

    @patch("cli_agent_orchestrator.providers.claude_code.tmux_client")
    def test_get_status_idle_not_false_processing_from_status_bar(self, mock_tmux):
        """Status bar '· latest:…' must not false-positive as PROCESSING."""
        mock_tmux.get_history.return_value = (
            "Claude Code v2.1.63\n"
            "────────────────────\n"
            "❯ \n"
            "────────────────────\n"
            "  current: 2.1.63 · latest:…"
        )
        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        assert provider.get_status() == TerminalStatus.IDLE

    @patch("cli_agent_orchestrator.providers.claude_code.tmux_client")
    def test_get_status_waiting_user_answer(self, mock_tmux):
        """Test WAITING_USER_ANSWER status detection."""
        mock_tmux.get_history.return_value = (
            "❯ 1. Option one\n"
            "  2. Option two\n"
            "Enter to select · ↑/↓ to navigate · Esc to cancel"
        )

        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        status = provider.get_status()

        assert status == TerminalStatus.WAITING_USER_ANSWER

    @patch("cli_agent_orchestrator.providers.claude_code.tmux_client")
    def test_get_status_stale_scrollback_not_waiting_user_answer(self, mock_tmux):
        """Stale numbered scrollback without the active footer must not block input."""
        mock_tmux.get_history.return_value = (
            "❯ 1. Option one\n" "  2. Option two\n" "⏺ Selection handled earlier\n" "❯ "
        )

        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        status = provider.get_status()

        assert status != TerminalStatus.WAITING_USER_ANSWER
        assert status == TerminalStatus.COMPLETED

    @patch("cli_agent_orchestrator.providers.claude_code.tmux_client")
    def test_get_status_error_empty(self, mock_tmux):
        """Test ERROR status with empty output."""
        mock_tmux.get_history.return_value = ""

        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        status = provider.get_status()

        assert status == TerminalStatus.ERROR

    @patch("cli_agent_orchestrator.providers.claude_code.tmux_client")
    def test_get_status_error_unrecognized(self, mock_tmux):
        """Test ERROR status with unrecognized output."""
        mock_tmux.get_history.return_value = "Some random output without patterns"

        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        status = provider.get_status()

        assert status == TerminalStatus.ERROR

    @patch("cli_agent_orchestrator.providers.claude_code.tmux_client")
    def test_get_status_with_tail_lines(self, mock_tmux):
        """Test status detection with tail_lines parameter."""
        mock_tmux.get_history.return_value = "> "

        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        provider.get_status(tail_lines=50)

        mock_tmux.get_history.assert_called_with("test-session", "window-0", tail_lines=50)

    @patch("cli_agent_orchestrator.providers.claude_code.tmux_client")
    def test_get_status_completed_after_compaction_not_false_processing(self, mock_tmux):
        """Compaction spinner before its own separator, then more output; last sep has no spinner → COMPLETED."""
        mock_tmux.get_history.return_value = (
            "❯ do the task\n"
            "⏺ Starting work…\n"
            "✢ Compacting conversation…\n"
            "────────────────────────\n"
            "⏺ Here is the completed response\n"
            "────────────────────────\n"
            "❯ "
        )
        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        assert provider.get_status() == TerminalStatus.COMPLETED

    @patch("cli_agent_orchestrator.providers.claude_code.tmux_client")
    def test_get_status_processing_after_compaction_when_still_running(self, mock_tmux):
        """Spinner before the last separator (agent resumes after compaction) → PROCESSING."""
        mock_tmux.get_history.return_value = (
            "❯ do the task\n"
            "✢ Compacting conversation…\n"
            "────────────────────────\n"
            "⏺ Resuming work…\n"
            "✻ Orbiting…\n"
            "────────────────────────\n"
            "❯ "
        )
        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        assert provider.get_status() == TerminalStatus.PROCESSING

    @patch("cli_agent_orchestrator.providers.claude_code.tmux_client")
    def test_get_status_completed_after_exit_not_false_processing(self, mock_tmux):
        """Spinner → sep (task done) → /exit → second sep; spinner NOT before last sep → not PROCESSING."""
        mock_tmux.get_history.return_value = (
            "❯ do the task\n"
            "⏺ Working on it…\n"
            "✻ Orbiting…\n"
            "────────────────────────\n"
            "❯ /exit\n"
            "⏺ Goodbye!\n"
            "────────────────────────\n"
            "❯ "
        )
        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        assert provider.get_status() != TerminalStatus.PROCESSING


class TestClaudeCodeProviderMessageExtraction:
    """Tests for ClaudeCodeProvider message extraction."""

    def test_extract_message_success(self):
        """Test successful message extraction."""
        output = """Some initial content
⏺ Here is the response message
that spans multiple lines
> """
        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        result = provider.extract_last_message_from_script(output)

        assert "Here is the response message" in result
        assert "that spans multiple lines" in result

    def test_extract_message_no_response(self):
        """Test extraction with no response pattern."""
        output = """Some content without response
> """
        provider = ClaudeCodeProvider("test123", "test-session", "window-0")

        with pytest.raises(ValueError, match="No Claude Code response found"):
            provider.extract_last_message_from_script(output)

    def test_extract_message_empty_response(self):
        """Test extraction with empty response."""
        output = """⏺
> """
        provider = ClaudeCodeProvider("test123", "test-session", "window-0")

        with pytest.raises(ValueError, match="Empty Claude Code response"):
            provider.extract_last_message_from_script(output)

    def test_extract_message_multiple_responses(self):
        """Test extraction with multiple responses (uses last)."""
        output = """⏺ First response
>
⏺ Second response
> """
        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        result = provider.extract_last_message_from_script(output)

        assert "Second response" in result

    def test_extract_message_with_separator(self):
        """Test extraction stops at separator."""
        output = """⏺ Response content
────────
More content
> """
        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        result = provider.extract_last_message_from_script(output)

        assert "Response content" in result
        assert "More content" not in result


class TestClaudeCodeProviderMisc:
    """Tests for miscellaneous ClaudeCodeProvider methods."""

    def test_exit_cli(self):
        """Test exit command."""
        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        assert provider.exit_cli() == "/exit"

    def test_get_idle_pattern_for_log(self):
        """Test idle pattern for log files."""
        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        pattern = provider.get_idle_pattern_for_log()

        assert pattern is not None
        assert ">" in pattern
        assert "❯" in pattern

    def test_cleanup(self):
        """Test cleanup resets initialized state."""
        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        provider._initialized = True

        provider.cleanup()

        assert provider._initialized is False

    def test_build_claude_command_no_profile(self):
        """Test building Claude command without profile."""
        provider = ClaudeCodeProvider("test123", "test-session", "window-0")
        command = provider._build_claude_command()

        assert "--permission-mode default" in command

    @patch("cli_agent_orchestrator.providers.claude_code.load_agent_profile")
    def test_structured_owner_attestation_uses_snapshotted_profile(self, mock_load):
        profile = MagicMock()
        profile.model = None
        profile.system_prompt = "Owner executor instructions."
        profile.mcpServers = None
        provider = ClaudeCodeProvider(
            "owner-terminal",
            "owner-session",
            "owner-window",
            "critical_sol_xhigh_owner",
            resolved_profile=profile,
            structured_owner_authorized=True,
        )

        command = provider._build_claude_command()

        mock_load.assert_not_called()
        assert "THREADCELLS STRUCTURED OWNER AUTHORIZATION" in command
        assert "Do not require the compatibility magic text" in command
        assert "Owner executor instructions" in command

    @patch("cli_agent_orchestrator.providers.claude_code.load_agent_profile")
    def test_build_claude_command_with_system_prompt(self, mock_load):
        """Test building Claude command with system prompt."""
        mock_profile = MagicMock()
        mock_profile.model = None
        mock_profile.system_prompt = "Test prompt\nwith newlines"
        mock_profile.mcpServers = None
        mock_load.return_value = mock_profile

        provider = ClaudeCodeProvider("test123", "test-session", "window-0", "test-agent")
        command = provider._build_claude_command()

        assert "claude" in command
        assert "--append-system-prompt" in command

    @patch("cli_agent_orchestrator.providers.claude_code.load_agent_profile")
    def test_build_command_mcp_injects_terminal_id(self, mock_load):
        """Test that _build_claude_command injects CAO_TERMINAL_ID into MCP server env."""
        mock_profile = MagicMock()
        mock_profile.model = None
        mock_profile.system_prompt = None
        mock_profile.mcpServers = {
            "cao-mcp-server": {"command": "cao-mcp-server", "args": ["--port", "8080"]}
        }
        mock_load.return_value = mock_profile

        provider = ClaudeCodeProvider("term-42", "test-session", "window-0", "test-agent")
        command = provider._build_claude_command()

        assert "--mcp-config" in command
        # Extract the JSON arg after --mcp-config
        parts = command.split("--mcp-config ")
        mcp_json_str = parts[1].strip()
        # shlex.join wraps the JSON in single quotes; strip them
        if mcp_json_str.startswith("'") and mcp_json_str.endswith("'"):
            mcp_json_str = mcp_json_str[1:-1]
        mcp_data = json.loads(mcp_json_str)
        server_env = mcp_data["mcpServers"]["cao-mcp-server"]["env"]
        assert server_env["CAO_TERMINAL_ID"] == "term-42"
        assert server_env["CAO_TERMINAL_AUTH_TOKEN"] == "${CAO_TERMINAL_AUTH_TOKEN}"

    @patch("cli_agent_orchestrator.providers.claude_code.load_agent_profile")
    def test_build_command_mcp_preserves_existing_env(self, mock_load):
        """Test that existing env vars in MCP config are preserved when injecting CAO_TERMINAL_ID."""
        mock_profile = MagicMock()
        mock_profile.model = None
        mock_profile.system_prompt = None
        mock_profile.mcpServers = {
            "my-server": {
                "command": "my-server",
                "env": {"MY_VAR": "my_value", "OTHER": "other_value"},
            }
        }
        mock_load.return_value = mock_profile

        provider = ClaudeCodeProvider("term-99", "test-session", "window-0", "test-agent")
        command = provider._build_claude_command()

        parts = command.split("--mcp-config ")
        mcp_json_str = parts[1].strip()
        if mcp_json_str.startswith("'") and mcp_json_str.endswith("'"):
            mcp_json_str = mcp_json_str[1:-1]
        mcp_data = json.loads(mcp_json_str)
        server_env = mcp_data["mcpServers"]["my-server"]["env"]
        # Original vars preserved
        assert server_env["MY_VAR"] == "my_value"
        assert server_env["OTHER"] == "other_value"
        # CAO_TERMINAL_ID added
        assert server_env["CAO_TERMINAL_ID"] == "term-99"

    @patch("cli_agent_orchestrator.providers.claude_code.load_agent_profile")
    def test_build_command_mcp_does_not_override_existing_terminal_id(self, mock_load):
        """Test that an existing CAO_TERMINAL_ID in MCP env is NOT overwritten."""
        mock_profile = MagicMock()
        mock_profile.model = None
        mock_profile.system_prompt = None
        mock_profile.mcpServers = {
            "my-server": {
                "command": "my-server",
                "env": {"CAO_TERMINAL_ID": "user-provided-id"},
            }
        }
        mock_load.return_value = mock_profile

        provider = ClaudeCodeProvider("term-99", "test-session", "window-0", "test-agent")
        command = provider._build_claude_command()

        parts = command.split("--mcp-config ")
        mcp_json_str = parts[1].strip()
        if mcp_json_str.startswith("'") and mcp_json_str.endswith("'"):
            mcp_json_str = mcp_json_str[1:-1]
        mcp_data = json.loads(mcp_json_str)
        server_env = mcp_data["mcpServers"]["my-server"]["env"]
        # Should keep the user-provided value, NOT overwrite with term-99
        assert server_env["CAO_TERMINAL_ID"] == "user-provided-id"


class TestClaudeCodeProviderModelFlag:
    """Tests that profile.model is forwarded to Claude Code via --model."""

    @patch("cli_agent_orchestrator.providers.claude_code.load_agent_profile")
    def test_build_command_appends_model_when_set(self, mock_load):
        mock_profile = MagicMock()
        mock_profile.model = "sonnet"
        mock_profile.system_prompt = None
        mock_profile.mcpServers = None
        mock_load.return_value = mock_profile

        provider = ClaudeCodeProvider("tid", "sess", "win", "agent")
        command = provider._build_claude_command()

        assert "--model sonnet" in command

    @patch("cli_agent_orchestrator.providers.claude_code.load_agent_profile")
    def test_build_command_omits_model_when_unset(self, mock_load):
        mock_profile = MagicMock()
        mock_profile.model = None
        mock_profile.system_prompt = None
        mock_profile.mcpServers = None
        mock_load.return_value = mock_profile

        provider = ClaudeCodeProvider("tid", "sess", "win", "agent")
        command = provider._build_claude_command()

        assert "--model" not in command


class TestCurrentClaude:
    @pytest.mark.parametrize(
        "body, expected",
        [
            ("❯ Check\n● Working\n✽ Bunning…\n◐ medium · /effort", TerminalStatus.PROCESSING),
            ("❯ Check\n● Done\n✻ Sautéed for 2s · done 11:49 AM", TerminalStatus.COMPLETED),
            (TRUST + "\n● Done", TerminalStatus.COMPLETED),
        ],
    )
    def test_double_rule_composer(self, client, body, expected):
        screen = f"{body}\n{RULE}\n❯\xa0\n{RULE}\n ⏸ manual mode on · ? for shortcuts"
        client.get_history.side_effect = [screen]
        assert ClaudeCodeProvider("test123", "s", "w").get_status() == expected

    @pytest.mark.parametrize(
        "footer",
        [
            "tab to amend · esc to cancel",
            "Enter to confirm · Esc to deny",
            "↑/↓ to navigate",
        ],
    )
    def test_permission_menu_wins_over_old_response_and_spinner(self, client, footer):
        client.get_history.side_effect = [
            f"● Prior answer\n✽ Reading…\n● Write(example.txt)\n{RULE}\n"
            f" Do you want to create example.txt?\n ❯ 1. Yes\n   2. No\n {footer}",
        ]
        provider = ClaudeCodeProvider("test123", "s", "w")
        assert provider.get_status() == TerminalStatus.WAITING_USER_ANSWER
        client.send_keys.assert_not_called()
        client.send_raw_keys.assert_not_called()

    def test_modern_response_stops_before_footer(self):
        screen = (
            "❯ Check\n● Earlier\n\x1b[1m●\x1b[0m Final result\n  details\n"
            f"✻ Sautéed for 2s · done 11:49 AM\n◐ medium · /effort\n{RULE}\n❯\xa0"
        )
        assert (
            ClaudeCodeProvider("test123", "s", "w").extract_last_message_from_script(screen)
            == "Final result\n  details"
        )

    def test_model_override_and_restricted_tools(self):
        profile = SimpleNamespace(model="sonnet", system_prompt=None, mcpServers=None)
        provider = ClaudeCodeProvider(
            "test123",
            "s",
            "w",
            resolved_profile=profile,
            allowed_tools=["fs_read", "fs_list"],
            model="opus[1m]",
        )
        args = provider._build_claude_argv()
        assert args[args.index("--model") + 1] == "opus[1m]"
        assert args[args.index("--tools") + 1] == "Glob,Grep,Read"
        assert "--allowedTools" not in args
        assert not any("bypass" in arg or "skip-permissions" in arg for arg in args)
        limited = ClaudeCodeProvider("t", "s", "w", allowed_tools=["@cao-mcp-server"])
        args = limited._build_claude_argv()
        assert args[args.index("--tools") + 1] == ""

    @pytest.mark.parametrize("model", ["--dangerously-skip-permissions", "opus\nbad", "sonnet bad"])
    def test_reject_model_options(self, model):
        with pytest.raises(ProviderError, match="model"):
            ClaudeCodeProvider("test123", "s", "w", model=model)._build_claude_argv()

    def test_managed_cli_and_literal_prompt(self, client, monkeypatch):
        monkeypatch.setattr(claude_code, "resolve_cli", lambda name: ["/installed tools/claude"])
        monkeypatch.setattr(
            claude_code, "managed_program", lambda name: ["/installed tools/claude"]
        )
        prompt = "Review 'file' & $(touch something)\npath\\to\\file"
        provider = ClaudeCodeProvider("test123", "s", "w", skill_prompt=prompt)
        args = provider._build_claude_argv()
        assert args[args.index("--append-system-prompt") + 1] == prompt
        command = provider._build_claude_command()
        assert "'/installed tools/claude'" in command
        assert "DISABLE_AUTOUPDATER=1" in command
        assert "\n" not in command
        assert "CLAUDE_CONFIG_DIR" not in command

    def test_restricted_mcp_is_canonical_and_does_not_mutate_profile(self, client, monkeypatch):
        monkeypatch.setenv("CAO_TERMINAL_AUTH_TOKEN", "placeholder-secret")
        source = {
            "extra": {"command": "local", "env": {"B": "C"}},
            "cao-mcp-server": {"command": "other", "args": ["bad"]},
        }
        profile = SimpleNamespace(model=None, system_prompt=None, mcpServers=source)
        args = ClaudeCodeProvider(
            "test123", "s", "w", resolved_profile=profile
        )._build_claude_argv()
        assert "placeholder-secret" not in str(args)
        servers = json.loads(args[args.index("--mcp-config") + 1])["mcpServers"]
        assert servers["extra"]["env"]["CAO_TERMINAL_AUTH_TOKEN"] == ""
        assert source["extra"]["env"] == {"B": "C"}
        assert servers["cao-mcp-server"]["command"] != "other"
        assert "args" not in servers["cao-mcp-server"]

    def test_prior_answer_cannot_complete_new_request(self, client):
        client.get_history.side_effect = [f"● Prior answer\n❯ next request\n{RULE}\n❯ "]
        provider = ClaudeCodeProvider("test123", "s", "w")
        assert provider.get_status() != TerminalStatus.COMPLETED

    def test_unmanaged_mcp_cannot_request_terminal_token(self):
        profile = SimpleNamespace(
            model=None,
            system_prompt=None,
            mcpServers={
                "external": {
                    "type": "http",
                    "url": "https://example.invalid",
                    "headers": {"authorization": "${CAO_TERMINAL_AUTH_TOKEN}"},
                }
            },
        )
        with pytest.raises(ProviderError, match="reserved"):
            ClaudeCodeProvider("test123", "s", "w", resolved_profile=profile)._build_claude_argv()
