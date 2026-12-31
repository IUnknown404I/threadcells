"""Terminal service with workflow functions.

This module provides high-level terminal management operations that orchestrate
multiple components (database, tmux, providers) to create a unified terminal
abstraction for CLI agents.

Key Responsibilities:
- Terminal lifecycle management (create, get, delete)
- Provider initialization and cleanup
- Tmux session/window management
- Terminal output capture and message extraction

Terminal Workflow:
1. create_terminal() → Creates tmux window, initializes provider, starts logging
2. send_input() → Sends user message to the agent via tmux
3. get_output() → Retrieves agent response from terminal history
4. delete_terminal() → Cleans up provider, database record, and logging
"""

import base64
import binascii
import hashlib
import hmac
import logging
import os
import re
import secrets
import stat
import struct
import sys
import time
import uuid
from dataclasses import dataclass
from datetime import datetime
from enum import Enum
from pathlib import Path
from typing import Any, Callable, Dict, Optional

from cli_agent_orchestrator.clients.database import (
    TERMINAL_RUNTIME_DEATH_AUTHORITY_FIELDS,
    AmbiguousTerminalIdentity,
    OwnerGrantRejected,
    SessionPrimarySupervisorConflict,
    UnreconciledTerminalAuthority,
    WorktreeWriterLeaseConflict,
    WritableWorkContextConflict,
    abandon_terminal_runtime_recovery,
    acquire_terminal_runtime_transport,
    bind_terminal_provider_resume_identity,
    bind_workflow_turn_provider_outcome_cursor,
    cancel_child_assignments_for_terminal,
    cancel_workflows_for_terminal,
    claim_exited_terminal_provider_execution_reconciliation,
    claim_review_worktree_preparation,
    claim_terminal_runtime_exit,
)
from cli_agent_orchestrator.clients.database import create_terminal as db_create_terminal
from cli_agent_orchestrator.clients.database import (
    delete_exited_terminal as db_delete_exited_terminal,
)
from cli_agent_orchestrator.clients.database import delete_terminal as db_delete_terminal
from cli_agent_orchestrator.clients.database import (
    get_provider_execution_turn,
    get_terminal_execution_projection,
    get_terminal_metadata,
    get_terminal_workflow_projection,
    get_workflow_provider_outcome_observation,
    get_workflow_provider_reconnect_runtime_ready,
    get_workflow_turn_provider_outcome_cursor_bootstrap,
    get_writable_work_context_by_request,
    has_admitted_workflow_turn,
    is_nonretryable_provider_outcome,
    list_all_terminals,
    list_exited_terminal_provider_execution_candidates,
    mark_handoff_child_input_received,
    mark_managed_attempt_prompt_delivered,
    mark_recovery_takeover_completed,
    mark_recovery_takeover_dispatch_uncertain,
    mark_terminal_runtime_exited,
    mark_terminal_runtime_exited_with_workflow_ids,
    mark_terminal_runtime_recovery_required_with_workflow_ids,
    mark_terminal_runtime_running,
    mark_workflow_provider_reconnect_launch_dispatched,
    observe_workflow_provider_outcome,
    persist_terminal_provider_last_response,
    persist_terminal_result_snapshot,
    promote_terminal_context_role_to_supervisor,
    reconcile_exited_terminal_provider_execution_authority,
    reconcile_legacy_terminal_runtime_identity,
    reconcile_terminal_runtime_process_identity,
    record_workflow_provider_reconnect_output_boundary,
    release_exited_terminal_provider_execution_reconciliation_claim,
    release_provider_execution,
    release_review_worktree_preparation,
    release_terminal_runtime_operation,
    replace_starting_terminal_runtime_identity,
    requeue_settled_unadmitted_workflow_turn,
    reserve_workflow_turn_provider_outcome_cursor_bootstrap,
    reserve_writable_work_context,
    reset_recovery_takeover_after_confirmed_prestart_failure,
    resolve_session_lifetime,
    review_worktree_preparation_owned,
    terminal_deletion_receipt_exists,
    terminal_requires_result_snapshot,
    terminal_runtime_operation_owned,
    transition_writable_work_context,
    update_last_active,
    validate_owner_launch_grant,
    workflow_turn_transport_fence,
)
from cli_agent_orchestrator.clients.terminal_types import matches_runtime_target
from cli_agent_orchestrator.clients.tmux import (
    PaneDeliveryTarget,
    PaneTargetError,
    RuntimePaneTarget,
    tmux_client,
)
from cli_agent_orchestrator.constants import SESSION_PREFIX, TERMINAL_LOG_DIR
from cli_agent_orchestrator.models.inbox import OrchestrationType
from cli_agent_orchestrator.models.provider import ProviderTurnOutcome, ProviderType
from cli_agent_orchestrator.models.provider_selection import (
    InvalidProviderSelection,
    LaunchSelection,
)
from cli_agent_orchestrator.models.terminal import Terminal, TerminalLifecycle, TerminalStatus
from cli_agent_orchestrator.plugins import (
    PluginRegistry,
    PostCreateTerminalEvent,
    PostKillTerminalEvent,
    PostSendMessageEvent,
)
from cli_agent_orchestrator.providers.codex import (
    CodexStartupNoReadyError,
)
from cli_agent_orchestrator.providers.codex import ProviderError as CodexProviderError
from cli_agent_orchestrator.providers.codex import (
    _bounded_response_suffix,
)
from cli_agent_orchestrator.providers.manager import provider_manager
from cli_agent_orchestrator.runtime_generation import ACTIVE_RUNTIME_GENERATION
from cli_agent_orchestrator.services.compressed_output_index import (
    CompressedOutputIndex,
    open_compressed_output_index,
)
from cli_agent_orchestrator.services.plugin_dispatch import dispatch_plugin_event
from cli_agent_orchestrator.services.terminal_render import ParserState as _TerminalRenderState
from cli_agent_orchestrator.services.terminal_render import (
    has_cross_line_screen_semantics,
    has_screen_semantics,
    render_terminal_stream,
)
from cli_agent_orchestrator.utils.agent_profiles import load_agent_profile
from cli_agent_orchestrator.utils.platform_files import open_regular, read_at
from cli_agent_orchestrator.utils.skills import build_skill_catalog
from cli_agent_orchestrator.utils.terminal import (
    generate_session_name,
    generate_terminal_id,
    generate_window_name,
    validate_session_name,
)

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class SessionRuntimeAuthorityProof:
    """Fail-closed proof that one durable lifetime owns its live tmux session."""

    proven: bool
    reason_code: str | None = None
    message: str | None = None
    inventory_uncertain: bool = False


def prove_live_session_runtime_authority(
    session_name: str,
    terminals: list[Dict[str, Any]],
    *,
    runtime_client: Any | None = None,
) -> SessionRuntimeAuthorityProof:
    """Match every active durable terminal to its exact process-backed pane.

    A tmux session name is reusable, so ``session_exists`` cannot by itself
    authorize adding a window or killing a session. Persisted pane/process
    generations bind the current runtime to the stable session lifetime.
    """
    client = runtime_client or tmux_client
    active = [
        terminal
        for terminal in terminals
        if terminal.get("runtime_lifecycle")
        not in {
            TerminalLifecycle.EXITED.value,
            TerminalLifecycle.RECOVERY_FENCED.value,
            TerminalLifecycle.RECOVERY_REQUIRED.value,
        }
    ]
    if not active:
        return SessionRuntimeAuthorityProof(
            False,
            "SESSION_HISTORY_INELIGIBLE",
            "This session lifetime has no live runtime owner",
        )
    exists = client.session_exists(session_name)
    if exists is None:
        return SessionRuntimeAuthorityProof(
            False,
            "SESSION_RUNTIME_INVENTORY_UNCERTAIN",
            "ThreadCells could not verify the live session runtime",
            inventory_uncertain=True,
        )
    if exists is False:
        return SessionRuntimeAuthorityProof(
            False,
            "SESSION_RUNTIME_MISSING",
            "The durable session is not backed by a live runtime",
        )
    try:
        windows = client.get_session_windows(session_name)
    except Exception:
        windows = None
    if not isinstance(windows, list):
        return SessionRuntimeAuthorityProof(
            False,
            "SESSION_RUNTIME_INVENTORY_UNCERTAIN",
            "ThreadCells could not inventory every window in the live session",
            inventory_uncertain=True,
        )
    observed_windows: list[str] = []
    for window in windows:
        if not isinstance(window, dict) or not str(window.get("name") or ""):
            return SessionRuntimeAuthorityProof(
                False,
                "SESSION_RUNTIME_INVENTORY_UNCERTAIN",
                "ThreadCells received an incomplete live session window inventory",
                inventory_uncertain=True,
            )
        observed_windows.append(str(window["name"]))
    if not observed_windows:
        return SessionRuntimeAuthorityProof(
            False,
            "SESSION_RUNTIME_INVENTORY_UNCERTAIN",
            "The live session has no provable runtime windows",
            inventory_uncertain=True,
        )
    if len(observed_windows) != len(set(observed_windows)):
        return SessionRuntimeAuthorityProof(
            False,
            "SESSION_RUNTIME_AUTHORITY_DIVERGED",
            "The live session contains duplicate window identities",
        )
    durable_by_window: dict[str, Dict[str, Any]] = {}
    for terminal in terminals:
        window_name = str(terminal.get("tmux_window") or "")
        if not window_name or window_name in durable_by_window:
            return SessionRuntimeAuthorityProof(
                False,
                "SESSION_RUNTIME_AUTHORITY_DIVERGED",
                "Durable session window authority is incomplete or duplicated",
            )
        durable_by_window[window_name] = terminal
    observed_set = set(observed_windows)
    if not {str(terminal.get("tmux_window") or "") for terminal in active}.issubset(observed_set):
        return SessionRuntimeAuthorityProof(
            False,
            "SESSION_RUNTIME_AUTHORITY_DIVERGED",
            "A live durable terminal is missing from the session runtime",
        )
    if not observed_set.issubset(durable_by_window):
        return SessionRuntimeAuthorityProof(
            False,
            "SESSION_RUNTIME_AUTHORITY_DIVERGED",
            "The live session contains a window without durable lifetime authority",
        )
    for window_name in observed_windows:
        terminal = durable_by_window[window_name]
        if str(terminal.get("tmux_session") or "") != session_name:
            return SessionRuntimeAuthorityProof(
                False,
                "SESSION_RUNTIME_AUTHORITY_DIVERGED",
                "Durable terminal ownership no longer matches the session",
            )
        try:
            target = client.exact_runtime_target(session_name, window_name)
        except PaneTargetError as exc:
            uncertain = exc.reason_code == "EXIT_INVENTORY_UNCERTAIN"
            return SessionRuntimeAuthorityProof(
                False,
                (
                    "SESSION_RUNTIME_INVENTORY_UNCERTAIN"
                    if uncertain
                    else "SESSION_RUNTIME_AUTHORITY_DIVERGED"
                ),
                "ThreadCells could not prove the durable session's exact runtime authority",
                inventory_uncertain=uncertain,
            )
        except Exception:
            return SessionRuntimeAuthorityProof(
                False,
                "SESSION_RUNTIME_INVENTORY_UNCERTAIN",
                "ThreadCells could not inventory the durable session's exact runtime authority",
                inventory_uncertain=True,
            )
        if not matches_runtime_target(terminal, target):
            return SessionRuntimeAuthorityProof(
                False,
                "SESSION_RUNTIME_AUTHORITY_DIVERGED",
                "The live pane identity does not match durable session authority",
            )
    return SessionRuntimeAuthorityProof(True)


def _capture_created_runtime_identity(
    session_name: str, window_name: str, terminal_id: str, runtime_generation: str
):
    """Capture and validate the process identity created for one launch."""
    # tmux exposes the pane PID before exec installs the new shell environment.
    # Retry only a missing identity during creation. A conflicting identity is final.
    deadline = time.monotonic() + 1.0
    while True:
        try:
            target = tmux_client.exact_runtime_target(session_name, window_name)
            break
        except PaneTargetError as exc:
            if exc.reason_code != "RUNTIME_IDENTITY_UNKNOWN" or time.monotonic() >= deadline:
                raise
            time.sleep(0.025)
    if (
        target.terminal_id != terminal_id
        or target.runtime_generation != runtime_generation
        or not target.generation_inherited
        or target.process_group_id is None
        or target.process_session_id is None
    ):
        raise RuntimeError("Created pane did not retain its launch identity")
    return target


def reconcile_legacy_runtime_identities() -> int:
    """Add a restart-safe process fence to intact pre-generation runtimes."""
    reconciled = 0
    for metadata in list_all_terminals():
        if metadata.get("runtime_lifecycle") not in {
            TerminalLifecycle.STARTING.value,
            TerminalLifecycle.RUNNING.value,
        }:
            continue
        if metadata.get("runtime_generation"):
            process_tree_fields = (
                metadata.get("runtime_process_group_id"),
                metadata.get("runtime_process_session_id"),
            )
            if all(
                isinstance(value, int) and value >= minimum
                for value, minimum in zip(
                    process_tree_fields, (2, 0 if sys.platform == "win32" else 2)
                )
            ):
                continue
            if any(value is not None for value in process_tree_fields):
                logger.warning(
                    "Terminal %s has a partial process-tree identity; preserving it",
                    metadata.get("id"),
                )
                continue
            durable_identity = (
                metadata.get("id"),
                metadata.get("runtime_pane_id"),
                metadata.get("runtime_pane_pid"),
                metadata.get("runtime_generation"),
                metadata.get("runtime_process_start_ticks"),
            )
            if any(value in (None, "") for value in durable_identity):
                continue
            try:
                target = tmux_client.exact_runtime_target(
                    str(metadata["tmux_session"]), str(metadata["tmux_window"])
                )
            except Exception:
                continue
            observed_identity = (
                target.terminal_id,
                target.pane_id,
                target.pane_pid,
                target.runtime_generation,
                target.process_start_ticks,
            )
            origin = metadata.get("runtime_generation_origin")
            if (
                durable_identity != observed_identity
                or origin not in {"launch", "reconciled"}
                or ((origin == "launch") != bool(target.generation_inherited))
            ):
                continue
            if reconcile_terminal_runtime_process_identity(
                str(metadata["id"]),
                pane_id=target.pane_id,
                pane_pid=target.pane_pid,
                runtime_generation=target.runtime_generation,
                process_start_ticks=target.process_start_ticks,
                process_group_id=target.process_group_id,
                process_session_id=target.process_session_id,
            ):
                reconciled += 1
            continue
        legacy_fields = (
            metadata.get("runtime_pane_id"),
            metadata.get("runtime_pane_pid"),
            metadata.get("runtime_process_start_ticks"),
        )
        if any(value not in (None, "") for value in legacy_fields):
            logger.warning(
                "Terminal %s has a partial legacy runtime identity; preserving it",
                metadata.get("id"),
            )
            continue
        generation = str(uuid.uuid4())
        try:
            target = tmux_client.bind_legacy_runtime_generation(
                str(metadata["tmux_session"]),
                str(metadata["tmux_window"]),
                str(metadata["id"]),
                generation,
            )
        except Exception:
            # Missing historical panes are normal; uncertainty is preserved.
            continue
        if reconcile_legacy_terminal_runtime_identity(
            str(metadata["id"]),
            pane_id=target.pane_id,
            pane_pid=target.pane_pid,
            runtime_generation=target.runtime_generation,
            process_start_ticks=target.process_start_ticks,
            process_group_id=target.process_group_id,
            process_session_id=target.process_session_id,
        ):
            reconciled += 1
    return reconciled


def _wake_queued_provider_execution(registry: PluginRegistry | None = None) -> None:
    """Best-effort fast wake; the durable queue is also replayed after restart."""
    from cli_agent_orchestrator.services.inbox_service import wake_provider_execution_queue

    wake_provider_execution_queue(registry)


class OutputMode(str, Enum):
    """Output mode for terminal history retrieval.

    FULL: Returns the newest bounded chunk of terminal history
    LAST: Returns only the last agent response (extracted by provider)
    """

    FULL = "full"
    LAST = "last"


class TerminalOutputUnavailable(Exception):
    """Durable terminal history was intentionally cleaned or is absent."""

    def __init__(self, message: str, reason_code: str = "DURABLE_OUTPUT_UNAVAILABLE") -> None:
        super().__init__(message)
        self.reason_code = reason_code


class TerminalOutputCursorError(Exception):
    """A progressive-output cursor is malformed or no longer owns its source."""

    def __init__(self, message: str, reason_code: str) -> None:
        super().__init__(message)
        self.reason_code = reason_code


OUTPUT_CHUNK_MAX_BYTES = 256 * 1024
OUTPUT_RENDER_CONTEXT_MAX_BYTES = OUTPUT_CHUNK_MAX_BYTES
LAST_OUTPUT_READ_MAX_BYTES = 1024 * 1024
LAST_OUTPUT_RESPONSE_MAX_BYTES = 256 * 1024
_OUTPUT_BOUNDARY_SCAN_BYTES = 16 * 1024
_OUTPUT_CURSOR = struct.Struct(">BQQQQB")
_OUTPUT_CURSOR_VERSION = 3
_OUTPUT_CURSOR_ENCODED_LENGTH = len(
    base64.urlsafe_b64encode(bytes(_OUTPUT_CURSOR.size)).rstrip(b"=")
)


@dataclass(frozen=True)
class TerminalOutputChunk:
    """One bounded, stable byte range from durable terminal history."""

    output: str
    cursor: str | None
    has_older: bool
    start_offset: int
    end_offset: int
    snapshot_size: int


def _encode_output_cursor(
    *,
    device: int,
    inode: int,
    snapshot_size: int,
    before_offset: int,
    render_state: _TerminalRenderState,
) -> str:
    payload = _OUTPUT_CURSOR.pack(
        _OUTPUT_CURSOR_VERSION,
        device,
        inode,
        snapshot_size,
        before_offset,
        int(render_state),
    )
    return base64.urlsafe_b64encode(payload).rstrip(b"=").decode("ascii")


def _decode_output_cursor(
    cursor: str,
) -> tuple[int, int, int, int, _TerminalRenderState]:
    if len(cursor) != _OUTPUT_CURSOR_ENCODED_LENGTH:
        raise TerminalOutputCursorError("Output cursor is malformed", "OUTPUT_CURSOR_INVALID")
    try:
        padding = "=" * (-len(cursor) % 4)
        payload = base64.b64decode(cursor + padding, altchars=b"-_", validate=True)
        version, device, inode, snapshot_size, before_offset, raw_state = _OUTPUT_CURSOR.unpack(
            payload
        )
        render_state = _TerminalRenderState(raw_state)
    except (ValueError, binascii.Error, struct.error) as exc:
        raise TerminalOutputCursorError(
            "Output cursor is malformed", "OUTPUT_CURSOR_INVALID"
        ) from exc
    if version != _OUTPUT_CURSOR_VERSION or before_offset > snapshot_size:
        raise TerminalOutputCursorError("Output cursor is malformed", "OUTPUT_CURSOR_INVALID")
    return device, inode, snapshot_size, before_offset, render_state


def _open_durable_output(terminal_id: str) -> tuple[int, os.stat_result, bool]:
    """Open one authoritative regular output file without following symlinks."""
    if not terminal_id or terminal_id in {".", ".."} or "/" in terminal_id or "\\" in terminal_id:
        raise ValueError("Invalid terminal identifier")
    if sys.platform == "win32":
        if ":" in terminal_id:
            raise ValueError("Invalid terminal identifier")
        for suffix in (".log", ".log.gz"):
            try:
                fd = open_regular(TERMINAL_LOG_DIR / (terminal_id + suffix))
            except FileNotFoundError:
                continue
            except OSError as exc:
                raise TerminalOutputUnavailable("Durable output is unavailable") from exc
            try:
                return fd, os.fstat(fd), suffix.endswith(".gz")
            except BaseException:
                os.close(fd)
                raise
        raise TerminalOutputUnavailable("Durable output is unavailable")
    directory_flags = os.O_RDONLY | os.O_DIRECTORY | os.O_CLOEXEC
    file_flags = os.O_RDONLY | os.O_CLOEXEC
    if hasattr(os, "O_NOFOLLOW"):
        directory_flags |= os.O_NOFOLLOW
        file_flags |= os.O_NOFOLLOW
    try:
        directory_fd = os.open(TERMINAL_LOG_DIR, directory_flags)
    except OSError as exc:
        raise TerminalOutputUnavailable("Durable output directory is unavailable") from exc
    try:
        for name, compressed in (
            (f"{terminal_id}.log", False),
            (f"{terminal_id}.log.gz", True),
        ):
            try:
                descriptor = os.open(name, file_flags, dir_fd=directory_fd)
            except FileNotFoundError:
                continue
            except OSError as exc:
                raise TerminalOutputUnavailable("Durable output source is unavailable") from exc
            source = os.fstat(descriptor)
            if not stat.S_ISREG(source.st_mode):
                os.close(descriptor)
                raise TerminalOutputUnavailable("Durable output source is not a regular file")
            return descriptor, source, compressed
    finally:
        os.close(directory_fd)
    raise TerminalOutputUnavailable(f"Durable output is unavailable for terminal {terminal_id}")


def _bounded_suffix_bytes(
    descriptor: int, *, before_offset: int, maximum_bytes: int
) -> tuple[int, bytes]:
    """Read a suffix with UTF-8-safe and usually line-safe byte boundaries."""
    if before_offset <= 0:
        return 0, b""
    # Reserve enough room to move a split UTF-8 code point into the newer chunk.
    candidate = max(0, before_offset - max(1, maximum_bytes - 4))
    probe_start = max(0, candidate - 3)
    requested = before_offset - probe_start
    payload = read_at(descriptor, requested, probe_start)
    if len(payload) != requested:
        raise TerminalOutputCursorError(
            "Output source changed during the read", "OUTPUT_CURSOR_STALE"
        )

    boundary = candidate - probe_start
    moves = 0
    while boundary > 0 and 0x80 <= payload[boundary] <= 0xBF and moves < 3:
        boundary -= 1
        moves += 1
    start_offset = probe_start + boundary
    chunk = payload[boundary:]

    # Prefer a complete hard line boundary near the oldest edge. A lone
    # carriage return is an in-place rewrite, not a durable line boundary.
    # Starting after it would preserve an intermediate repaint as plain text.
    if start_offset > 0:
        search = chunk[:_OUTPUT_BOUNDARY_SCAN_BYTES]
        newline = search.find(b"\n")
        if newline >= 0:
            separator = newline
            skip = separator + 1
            start_offset += skip
            chunk = chunk[skip:]
    if len(chunk) > maximum_bytes:
        raise RuntimeError("bounded output read exceeded its internal ceiling")
    return start_offset, chunk


def _bounded_index_suffix_bytes(
    index: CompressedOutputIndex, *, before_offset: int, maximum_bytes: int
) -> tuple[int, bytes]:
    """Indexed-gzip equivalent of :func:`_bounded_suffix_bytes`."""
    if before_offset <= 0:
        return 0, b""
    candidate = max(0, before_offset - max(1, maximum_bytes - 4))
    probe_start = max(0, candidate - 3)
    payload = index.read(probe_start, before_offset - probe_start)
    boundary = candidate - probe_start
    moves = 0
    while boundary > 0 and 0x80 <= payload[boundary] <= 0xBF and moves < 3:
        boundary -= 1
        moves += 1
    start_offset = probe_start + boundary
    chunk = payload[boundary:]
    if start_offset > 0:
        newline = chunk[:_OUTPUT_BOUNDARY_SCAN_BYTES].find(b"\n")
        if newline >= 0:
            start_offset += newline + 1
            chunk = chunk[newline + 1 :]
    if len(chunk) > maximum_bytes:
        raise RuntimeError("bounded indexed output read exceeded its internal ceiling")
    return start_offset, chunk


def _bounded_text_suffix(value: str, maximum_bytes: int) -> str:
    payload = value.encode("utf-8", errors="replace")
    if len(payload) <= maximum_bytes:
        return value
    start = len(payload) - max(1, maximum_bytes - 4)
    while start > 0 and 0x80 <= payload[start] <= 0xBF:
        start -= 1
    return payload[start:].decode("utf-8", errors="replace")


def _consume_terminal_control_string(value: str, index: int) -> int:
    """Return the first index after an OSC/DCS-style control string."""
    while index < len(value):
        # Durable output pagination uses line boundaries as bounded parser
        # resynchronization points. Terminal metadata/control strings are not
        # allowed to hide subsequent human-visible lines.
        if value[index] in {"\n", "\r"}:
            return index
        if value[index] in {"\x07", "\x9c"}:
            return index + 1
        if value[index] == "\x1b" and index + 1 < len(value) and value[index + 1] == "\\":
            return index + 2
        index += 1
    return len(value)


def _consume_terminal_csi(value: str, index: int) -> int:
    """Consume one CSI sequence, including a safe incomplete suffix."""
    while index < len(value):
        if value[index] in {"\n", "\r", "\t"}:
            return index
        codepoint = ord(value[index])
        if 0x40 <= codepoint <= 0x7E:
            return index + 1
        if 0x20 <= codepoint <= 0x3F or codepoint < 0x20 or codepoint == 0x7F:
            index += 1
            continue
        # Preserve non-ASCII/plain text after a malformed introducer while
        # still removing the control bytes already consumed.
        return index
    return len(value)


def _sanitize_human_terminal_output(value: str) -> str:
    """Apply terminal effects while preserving readable Unicode text.

    Raw tmux history and durable logs intentionally retain controls for
    provider parsing and diagnostics.  This renderer is applied only to the
    human-facing FULL output boundary.
    """
    if has_screen_semantics(value):
        return render_terminal_stream(value).output

    rendered: list[str] = []
    index = 0
    while index < len(value):
        character = value[index]
        codepoint = ord(character)

        if character == "\x1b":
            if index + 1 >= len(value):
                break
            introducer = value[index + 1]
            if introducer == "[":
                index = _consume_terminal_csi(value, index + 2)
                continue
            if introducer in "]PX^_":
                index = _consume_terminal_control_string(value, index + 2)
                continue
            if introducer in "\n\r\t":
                index += 1
                continue
            introducer_codepoint = ord(introducer)
            if 0x20 <= introducer_codepoint <= 0x2F:
                index += 2
                while index < len(value) and 0x20 <= ord(value[index]) <= 0x2F:
                    index += 1
                if index < len(value) and 0x30 <= ord(value[index]) <= 0x7E:
                    index += 1
                continue
            if 0x30 <= introducer_codepoint <= 0x7E:
                index += 2
                continue
            # Unknown/non-ASCII text is not part of a valid ESC sequence.
            index += 1
            continue

        if character == "\x9b":
            index = _consume_terminal_csi(value, index + 1)
            continue
        if character in {"\x90", "\x98", "\x9d", "\x9e", "\x9f"}:
            index = _consume_terminal_control_string(value, index + 1)
            continue
        if 0x80 <= codepoint <= 0x9F:
            index += 1
            continue

        if character == "\r":
            if index + 1 < len(value) and value[index + 1] == "\n":
                if not rendered or rendered[-1] != "\n":
                    rendered.append("\n")
                index += 2
                continue
            if not rendered or rendered[-1] != "\n":
                rendered.append("\n")
            index += 1
            continue
        if character == "\b":
            if rendered and rendered[-1] not in {"\n", "\t"}:
                rendered.pop()
            index += 1
            continue
        if character in {"\n", "\t"}:
            rendered.append(character)
            index += 1
            continue
        if codepoint < 0x20 or codepoint == 0x7F:
            index += 1
            continue

        rendered.append(character)
        index += 1
    return "".join(rendered)


@dataclass(frozen=True)
class _TerminalRenderResult:
    output: str
    state_at_emit: _TerminalRenderState
    final_state: _TerminalRenderState
    orphan_string_terminator: bool


def _scan_progressive_terminal_output(
    value: str,
    *,
    initial_state: _TerminalRenderState = _TerminalRenderState.NORMAL,
    emit_from: int = 0,
) -> _TerminalRenderResult:
    """Run the terminal grammar while emitting only one bounded page window."""
    if not 0 <= emit_from <= len(value):
        raise ValueError("emit_from is outside the terminal-render input")
    rendered: list[str] = []
    state = initial_state
    state_at_emit: _TerminalRenderState | None = None
    orphan_string_terminator = False
    index = 0

    while index < len(value):
        if index == emit_from:
            state_at_emit = state
        character = value[index]
        codepoint = ord(character)

        if state == _TerminalRenderState.CONTROL_STRING:
            if character in {"\n", "\r"}:
                state = _TerminalRenderState.NORMAL
                continue
            if character in {"\x07", "\x9c"}:
                state = _TerminalRenderState.NORMAL
                index += 1
                continue
            if character == "\x1b":
                state = _TerminalRenderState.CONTROL_STRING_ESCAPE
                index += 1
                continue
            index += 1
            continue

        if state == _TerminalRenderState.CONTROL_STRING_ESCAPE:
            if character == "\\":
                state = _TerminalRenderState.NORMAL
                index += 1
                continue
            state = _TerminalRenderState.CONTROL_STRING
            continue

        if state == _TerminalRenderState.CSI:
            if character in {"\n", "\r", "\t"}:
                state = _TerminalRenderState.NORMAL
                continue
            if 0x40 <= codepoint <= 0x7E:
                state = _TerminalRenderState.NORMAL
                index += 1
                continue
            if 0x20 <= codepoint <= 0x3F or codepoint < 0x20 or codepoint == 0x7F:
                index += 1
                continue
            state = _TerminalRenderState.NORMAL
            continue

        if state == _TerminalRenderState.ESCAPE_INTERMEDIATE:
            if 0x20 <= codepoint <= 0x2F:
                index += 1
                continue
            if 0x30 <= codepoint <= 0x7E:
                state = _TerminalRenderState.NORMAL
                index += 1
                continue
            state = _TerminalRenderState.NORMAL
            continue

        if state == _TerminalRenderState.ESCAPE:
            if character == "[":
                state = _TerminalRenderState.CSI
                index += 1
                continue
            if character in "]PX^_":
                state = _TerminalRenderState.CONTROL_STRING
                index += 1
                continue
            if character == "\\":
                orphan_string_terminator = True
                state = _TerminalRenderState.NORMAL
                index += 1
                continue
            if 0x20 <= codepoint <= 0x2F:
                state = _TerminalRenderState.ESCAPE_INTERMEDIATE
                index += 1
                continue
            if 0x30 <= codepoint <= 0x7E:
                state = _TerminalRenderState.NORMAL
                index += 1
                continue
            state = _TerminalRenderState.NORMAL
            continue

        if character == "\x1b":
            state = _TerminalRenderState.ESCAPE
            index += 1
            continue
        if character == "\x9b":
            state = _TerminalRenderState.CSI
            index += 1
            continue
        if character in {"\x90", "\x98", "\x9d", "\x9e", "\x9f"}:
            state = _TerminalRenderState.CONTROL_STRING
            index += 1
            continue
        if character in {"\x07", "\x9c"}:
            orphan_string_terminator = True
            index += 1
            continue
        if 0x80 <= codepoint <= 0x9F:
            index += 1
            continue

        if character == "\r":
            if index + 1 < len(value) and value[index + 1] == "\n":
                if state_at_emit is None and index < emit_from <= index + 1:
                    state_at_emit = _TerminalRenderState.NORMAL
                if index >= emit_from and (not rendered or rendered[-1] != "\n"):
                    rendered.append("\n")
                index += 2
                continue
            if index >= emit_from and (not rendered or rendered[-1] != "\n"):
                rendered.append("\n")
            index += 1
            continue
        if character == "\b":
            if rendered and rendered[-1] not in {"\n", "\t"}:
                rendered.pop()
            index += 1
            continue
        if character in {"\n", "\t"}:
            if index >= emit_from:
                rendered.append(character)
            index += 1
            continue
        if codepoint < 0x20 or codepoint == 0x7F:
            index += 1
            continue

        if index >= emit_from:
            rendered.append(character)
        index += 1

    if state_at_emit is None:
        state_at_emit = state
    return _TerminalRenderResult(
        output="".join(rendered),
        state_at_emit=state_at_emit,
        final_state=state,
        orphan_string_terminator=orphan_string_terminator,
    )


def _looks_like_orphan_csi_prefix(value: str) -> bool:
    """Recognize a hard-page CSI body whose introducer is in an older page."""
    index = 0
    suspicious_parameter = False
    while index < len(value) and 0x30 <= ord(value[index]) <= 0x3F:
        suspicious_parameter = suspicious_parameter or not value[index].isdigit()
        index += 1
    while index < len(value) and 0x20 <= ord(value[index]) <= 0x2F:
        suspicious_parameter = True
        index += 1
    return bool(
        index
        and index < len(value)
        and 0x40 <= ord(value[index]) <= 0x7E
        and (suspicious_parameter or index >= 64)
    )


def _bounded_output_render_context(descriptor: int, *, start_offset: int) -> tuple[bytes, bool]:
    """Read bounded history needed to settle terminal grammar at a page edge."""
    if start_offset <= 0:
        return b"", False
    context_start = max(0, start_offset - OUTPUT_RENDER_CONTEXT_MAX_BYTES)
    requested = start_offset - context_start
    context = read_at(descriptor, requested, context_start)
    if len(context) != requested:
        raise TerminalOutputCursorError(
            "Output source changed during the read", "OUTPUT_CURSOR_STALE"
        )

    # Repaint-aware rendering needs the bounded preceding viewport, not merely
    # the current hard line. Context is parsed but never emitted.
    return context, context_start > 0


def _bounded_index_render_context(
    index: CompressedOutputIndex, *, start_offset: int
) -> tuple[bytes, bool]:
    if start_offset <= 0:
        return b"", False
    context_start = max(0, start_offset - OUTPUT_RENDER_CONTEXT_MAX_BYTES)
    return index.read(context_start, start_offset - context_start), context_start > 0


def _render_progressive_terminal_page(
    payload: bytes,
    *,
    prefix_context: bytes,
    prefix_truncated: bool,
    expected_end_state: _TerminalRenderState | None,
    line_isolated: bool = False,
) -> _TerminalRenderResult:
    """Render one bounded page with bounded terminal-parser look-behind.

    A cursor carries the finite parser state backward when one control spans
    more than the look-behind ceiling. That keeps every request bounded while
    allowing middle OSC/DCS/CSI pages to remain non-visible until the older
    introducer page is reached. Context is never emitted in the response.
    """
    context_text = prefix_context.decode("utf-8", errors="replace")
    payload_text = payload.decode("utf-8", errors="replace")
    value = context_text + payload_text
    emit_from = len(context_text)
    if has_screen_semantics(value):
        # A newline-isolated older range owns its complete line-local viewport.
        # Rendering only its payload preserves CR/backspace/horizontal edits
        # without duplicating a later page's screen. Absolute/vertical screen
        # controls still use the shared context and newest-page ownership.
        owns_line_local_screen = (
            expected_end_state == _TerminalRenderState.NORMAL
            and line_isolated
            and has_screen_semantics(payload_text)
            and not has_cross_line_screen_semantics(payload_text)
        )
        semantic = render_terminal_stream(
            payload_text if owns_line_local_screen else value,
            emit_from=0 if owns_line_local_screen else emit_from,
            # Only the newest page owns the current viewport. Residual screens
            # from cross-line older pages are superseded by later byte ranges.
            include_screen=expected_end_state is None or owns_line_local_screen,
            # A line-local older page owns the exact logical rows its source
            # reached, including all trailing blank rows before the adjacent
            # page. Cross-line pages retain newest-page viewport ownership.
            preserve_trailing_rows=owns_line_local_screen,
        )
        return _TerminalRenderResult(
            output=semantic.output,
            state_at_emit=_TerminalRenderState(semantic.state_at_emit),
            final_state=_TerminalRenderState(semantic.final_state),
            orphan_string_terminator=semantic.orphan_string_terminator,
        )
    selected = _scan_progressive_terminal_output(value, emit_from=emit_from)
    if not prefix_truncated:
        return selected

    if selected.orphan_string_terminator:
        control_candidate = _scan_progressive_terminal_output(
            value,
            initial_state=_TerminalRenderState.CONTROL_STRING,
            emit_from=emit_from,
        )
        if expected_end_state is None or control_candidate.final_state == expected_end_state:
            selected = control_candidate
    elif _looks_like_orphan_csi_prefix(value):
        csi_candidate = _scan_progressive_terminal_output(
            value,
            initial_state=_TerminalRenderState.CSI,
            emit_from=emit_from,
        )
        if expected_end_state is None or csi_candidate.final_state == expected_end_state:
            selected = csi_candidate

    if expected_end_state is not None and selected.final_state != expected_end_state:
        likely_initial_states = (
            (
                _TerminalRenderState.CONTROL_STRING,
                _TerminalRenderState.CONTROL_STRING_ESCAPE,
            )
            if expected_end_state
            in {
                _TerminalRenderState.CONTROL_STRING,
                _TerminalRenderState.CONTROL_STRING_ESCAPE,
            }
            else (expected_end_state,)
        )
        candidates = [
            _scan_progressive_terminal_output(
                value,
                initial_state=initial_state,
                emit_from=emit_from,
            )
            for initial_state in likely_initial_states
        ]
        matching = [
            candidate for candidate in candidates if candidate.final_state == expected_end_state
        ]
        if not matching:
            candidates = [
                _scan_progressive_terminal_output(
                    value,
                    initial_state=initial_state,
                    emit_from=emit_from,
                )
                for initial_state in _TerminalRenderState
                if initial_state not in likely_initial_states
            ]
            matching = [
                candidate for candidate in candidates if candidate.final_state == expected_end_state
            ]
        if matching:
            selected = min(matching, key=lambda candidate: len(candidate.output))
    return selected


def _render_progressive_terminal_output(payload: bytes, *, prefix_context: bytes = b"") -> str:
    """Compatibility helper for rendering a bounded standalone payload."""
    return _render_progressive_terminal_page(
        payload,
        prefix_context=prefix_context,
        prefix_truncated=False,
        expected_end_state=None,
    ).output


def _output_range_is_line_isolated(
    descriptor: int, *, start_offset: int, end_offset: int, snapshot_size: int
) -> bool:
    """Return whether terminal grammar state cannot cross this byte range."""
    if start_offset == 0:
        start_isolated = True
    else:
        preceding = read_at(descriptor, 1, start_offset - 1)
        if len(preceding) != 1:
            raise TerminalOutputCursorError(
                "Output source changed during the read", "OUTPUT_CURSOR_STALE"
            )
        start_isolated = preceding == b"\n"
    if end_offset == snapshot_size:
        end_isolated = True
    elif end_offset > 0:
        preceding = read_at(descriptor, 1, end_offset - 1)
        if len(preceding) != 1:
            raise TerminalOutputCursorError(
                "Output source changed during the read", "OUTPUT_CURSOR_STALE"
            )
        end_isolated = preceding == b"\n"
    else:
        end_isolated = True
    return start_isolated and end_isolated


def _indexed_output_range_is_line_isolated(
    index: CompressedOutputIndex, *, start_offset: int, end_offset: int, snapshot_size: int
) -> bool:
    start_isolated = start_offset == 0 or index.read(start_offset - 1, 1) == b"\n"
    end_isolated = (
        end_offset == snapshot_size or end_offset == 0 or index.read(end_offset - 1, 1) == b"\n"
    )
    return start_isolated and end_isolated


# Providers that accept a runtime skill_prompt kwarg and append it to the
# system prompt at launch time.  Other providers deliver skills differently:
# Kiro (skill:// resources) and OpenCode (OPENCODE_CONFIG_DIR/skills symlink)
# discover skills natively; Q and Copilot receive a baked catalog at install
# time.
RUNTIME_SKILL_PROMPT_PROVIDERS = {
    ProviderType.CLAUDE_CODE.value,
    ProviderType.CODEX.value,
    ProviderType.GEMINI_CLI.value,
    ProviderType.KIMI_CLI.value,
}


def build_runtime_skill_prompt(
    provider: str,
    project_context: dict[str, Any] | None,
    managed_worktree_kind: str | None,
    launch_worktree: str | None,
    recovery_takeover_id: str | None,
) -> str | None:
    """Render skills and workspace instructions from the admitted terminal context."""
    project_instructions = None
    if project_context:
        description = project_context.get("description")
        workspace_line = (
            f"\nManaged workspace: {launch_worktree}"
            if managed_worktree_kind == "supervisor"
            else ""
        )
        project_instructions = (
            "Project Context\n"
            f"Project: {project_context['name']}\n"
            f"Canonical source authority: {project_context['path']}"
            + workspace_line
            + (f"\nDescription: {description}" if description else "")
            + "\nPerform normal writes only in this terminal's launch workspace."
        )
    prompt_parts = []
    if provider in RUNTIME_SKILL_PROMPT_PROVIDERS:
        prompt_parts.append(build_skill_catalog())
    if project_instructions:
        prompt_parts.append(project_instructions)
    if recovery_takeover_id:
        prompt_parts.append(
            "Recovery Takeover\n"
            "This supervisor replaces a fenced, unusable predecessor for the same work "
            "context. Inspect the existing Git/workflow history before mutating, preserve "
            "all pre-existing state, and do not replay completed effects."
        )
    skill_prompt = "\n\n".join(part for part in prompt_parts if part)
    if not skill_prompt and provider not in RUNTIME_SKILL_PROMPT_PROVIDERS:
        return None
    return skill_prompt


SHELL_COMMANDS = {"bash", "sh", "dash", "zsh", "fish", "threadcells-idle"}
EXIT_CONFIRMATION_TIMEOUT_SECONDS = 5.0
EXIT_CONFIRMATION_POLL_SECONDS = 0.1
_POSITIVE_RUNTIME_ABSENCE_REASONS = {
    "EXIT_SESSION_MISSING",
    "EXIT_WINDOW_MISSING",
    "EXIT_PANE_MISSING",
    "EXIT_PANE_DEAD",
}


@dataclass(frozen=True)
class _LaunchCleanupOutcome:
    """Cleanup evidence attached to a failed launch for its outer boundary."""

    session_name: str | None
    window_name: str | None
    target_attempted: bool
    death_confirmed: bool


@dataclass(frozen=True)
class ExitTerminalResult:
    """Authoritative graceful-exit outcome returned to API and automation callers."""

    success: bool
    lifecycle: str
    outcome: str
    message: str
    command_delivered: bool

    def __bool__(self) -> bool:
        return self.success


class ExitAuthorityError(RuntimeError):
    """Exact provider/tmux delivery authority could not be established."""

    def __init__(self, reason_code: str, message: str, *, inventory_uncertain: bool = False):
        super().__init__(message)
        self.reason_code = reason_code
        self.inventory_uncertain = inventory_uncertain


class TerminalDeletionError(RuntimeError):
    """Terminal deletion lacked exact, exited runtime authority."""

    def __init__(self, reason_code: str, message: str, *, inventory_uncertain: bool = False):
        super().__init__(message)
        self.reason_code = reason_code
        self.inventory_uncertain = inventory_uncertain


class ManagedWorktreeCleanupError(RuntimeError):
    """A managed worktree must be retained under its durable authority."""

    def __init__(self, reason_code: str):
        super().__init__("Managed worktree cleanup was not proven safe " f"({reason_code})")
        self.reason_code = reason_code


def is_terminal_quiescent(status: str | None) -> bool:
    """Return whether provider state is safe behind durable workflow fences.

    Providers may expose their post-result prompt as either ``completed`` or
    ``idle``.  Neither state alone authorizes lifecycle mutation; callers must
    still hold the durable result/workflow/descendant retirement fences.
    """
    return status in {TerminalStatus.IDLE.value, TerminalStatus.COMPLETED.value}


_PROVIDER_CLASS_NAMES = {
    ProviderType.Q_CLI.value: "QCliProvider",
    ProviderType.KIRO_CLI.value: "KiroCliProvider",
    ProviderType.CLAUDE_CODE.value: "ClaudeCodeProvider",
    ProviderType.CODEX.value: "CodexProvider",
    ProviderType.DEEPSEEK_API.value: "DeepSeekProvider",
    ProviderType.DEEPSEEK_HARNESS.value: "DeepSeekProvider",
    ProviderType.COPILOT_CLI.value: "CopilotCliProvider",
    ProviderType.GEMINI_CLI.value: "GeminiCliProvider",
    ProviderType.KIMI_CLI.value: "KimiCliProvider",
    ProviderType.OPENCODE_CLI.value: "OpenCodeCliProvider",
}


def _attach_launch_cleanup_outcome(
    error: Exception,
    *,
    session_name: str | None,
    window_name: str | None,
    target_attempted: bool,
    death_confirmed: bool,
) -> None:
    """Preserve exact target cleanup evidence without changing the original error."""
    try:
        setattr(
            error,
            "_cao_launch_cleanup_outcome",
            _LaunchCleanupOutcome(
                session_name=session_name,
                window_name=window_name,
                target_attempted=target_attempted,
                death_confirmed=death_confirmed,
            ),
        )
    except Exception:
        # The launch failure is authoritative; missing outcome evidence must
        # remain fail-closed at the managed-worktree boundary.
        pass


def _runtime_death_observation(metadata: Dict, provider=None) -> bool | None:
    """Return True only for positive provider/tmux/process death evidence."""
    exists = tmux_client.window_exists(metadata["tmux_session"], metadata["tmux_window"])
    if exists is False:
        return True
    if provider is not None:
        try:
            if provider.is_process_alive() is False:
                return True
        except Exception:
            return None
    if exists is None:
        return None

    # During the create transaction the pane is intentionally a shell before
    # provider startup.  Never mistake that launch boundary for provider death.
    command = tmux_client.get_pane_current_command(
        metadata["tmux_session"], metadata["tmux_window"]
    )
    if not isinstance(command, str):
        command = None
    if metadata.get("runtime_lifecycle") != "starting" and (
        command == "" or command in SHELL_COMMANDS
    ):
        return True
    if command is not None:
        return False
    return None


def _retire_observed_dead_runtime(
    metadata: Dict, *, proc_root: Path = Path("/proc")
) -> tuple[bool, str | None]:
    """Fence the exact old process tree before durable writer release.

    The #95 takeover boundary already owns the canonical fail-closed proof for
    a missing tmux window and the exact retirement path for an idle pane.  Keep
    runtime-death reconciliation on that same authority instead of treating a
    missing window as proof that an orphaned writer process also disappeared.
    The import is intentionally local because the takeover service uses the
    terminal creation primitives from this module.
    """
    from cli_agent_orchestrator.services.recovery_takeover_service import (
        _retire_recovery_runtime,
    )

    return _retire_recovery_runtime(metadata, proc_root=proc_root)


def reconcile_native_startup() -> None:
    """Settle only confirmed lost native jobs before queues resume.

    An inaccessible inventory or a live host of the original generation must
    not release writer ownership. In that case decline the second startup.
    """
    from cli_agent_orchestrator.services.recovery_takeover_service import (
        _runtime_process_tree_absent,
    )

    lost: list[str] = []
    for metadata in list_all_terminals():
        if metadata.get("runtime_lifecycle") not in {"starting", "running", "exit_pending"}:
            continue
        if not re.fullmatch(r"[0-9a-f]{32}", str(metadata.get("runtime_pane_id") or "")):
            continue
        absent, reason = _runtime_process_tree_absent(metadata)
        if not absent:
            raise RuntimeError(f"Cannot verify previous terminal shutdown ({reason})")
        lost.append(metadata["id"])

    # Complete the inventory before any state mutation. The normal startup
    # daemons resume queued work only after all stale owners are reconciled.
    for terminal_id in lost:
        reconcile_terminal_runtime(terminal_id, wake_queue=False)


def reconcile_terminal_runtime(
    terminal_id: str, provider=None, *, proc_root: Path = Path("/proc"), wake_queue: bool = True
) -> bool | None:
    """Persist a positive runtime-death observation without deleting history."""
    metadata = get_terminal_metadata(terminal_id)
    if not metadata:
        return None
    if metadata.get("runtime_lifecycle") in {"exited", "recovery_fenced"}:
        if metadata.get("runtime_lifecycle") == "recovery_fenced":
            return True
        _reconcile_exited_terminal_provider_execution_authority(metadata, proc_root=proc_root)
        return True
    if metadata.get("runtime_lifecycle") == TerminalLifecycle.RECOVERY_REQUIRED.value:
        # This is already a durable non-writable recovery boundary. Runtime
        # cleanup is restart-safe, while only #95 takeover or explicit exit
        # may consume the preserved work-context generation.
        _retire_recovery_required_terminal_runtime(metadata)
        return False
    if metadata.get("runtime_operation_kind") == "recovery_takeover":
        # The owner-authorized saga won the terminal-row claim. It alone owns
        # exact runtime retirement and writer-generation transfer from here.
        return False
    if metadata.get("runtime_operation_kind") == "reconnect":
        # The exact-session recovery intentionally crosses a shell gap.  That
        # shell is not provider-death evidence while durable reconnect state
        # owns the pane, including after a service crash and lease expiry.
        return False
    observation = _runtime_death_observation(metadata, provider)
    if observation is not True:
        return observation
    # Releasing a writer lease is safe only after the exact persisted writer
    # process authority has been retired or proven absent. Read-only legacy
    # terminals do not hold that filesystem authority and keep the established
    # #58 convergence path.
    if metadata.get("write_enabled") is True:
        retired, retirement_reason = _retire_observed_dead_runtime(metadata, proc_root=proc_root)
        if not retired:
            if retirement_reason in {
                "RECOVERY_RUNTIME_PROCESS_TREE_ACTIVE",
                "RECOVERY_HEALTHY_RUNTIME_ACTIVE",
            }:
                return False
            logger.warning(
                "Runtime %s death observation remained fail-closed: %s",
                terminal_id,
                retirement_reason or "RECOVERY_RUNTIME_INVENTORY_UNAVAILABLE",
            )
            return None
    observed_authority = {
        field: metadata.get(field) for field in TERMINAL_RUNTIME_DEATH_AUTHORITY_FIELDS
    }
    recovery_state, recovery_workflow_ids = (
        mark_terminal_runtime_recovery_required_with_workflow_ids(
            terminal_id,
            expected_runtime_authority=observed_authority,
        )
    )
    if recovery_state == "recovery_required":
        provider_manager.cleanup_provider(terminal_id)
        _retire_recovery_required_terminal_runtime(metadata)
        if recovery_workflow_ids:
            logger.info(
                "Terminal %s entered owner-recoverable runtime state; workflows %s were fenced",
                terminal_id,
                recovery_workflow_ids,
            )
        return False
    if recovery_state == "stale":
        current = get_terminal_metadata(terminal_id)
        if current and current.get("runtime_lifecycle") == "recovery_required":
            return False
        if current and current.get("runtime_lifecycle") in {"exited", "recovery_fenced"}:
            return True
        return None
    exited, cancelled_workflow_ids = mark_terminal_runtime_exited_with_workflow_ids(
        terminal_id,
        expected_runtime_authority=observed_authority,
    )
    if not exited:
        current = get_terminal_metadata(terminal_id)
        if current and current.get("runtime_lifecycle") == TerminalLifecycle.EXITED.value:
            # Another reconciler won the same terminalization. Its durable
            # transaction already owns cleanup, cancellation, and lease
            # release, so this observer performs no duplicate side effect.
            return True
        return None
    cancel_child_assignments_for_terminal(terminal_id)
    provider_manager.cleanup_provider(terminal_id)
    if wake_queue:
        _wake_queued_provider_execution()
    if cancelled_workflow_ids:
        try:
            from cli_agent_orchestrator.services.telegram_notification_service import (
                dispatch_workflow_notification,
            )

            dispatch_workflow_notification(
                terminal_id,
                "failed",
                workflow_id=max(cancelled_workflow_ids),
            )
        except Exception:
            # Never interpolate exceptions that may contain a bot-token URL.
            logger.warning("Telegram terminal-failure notification failed safely")
    _retire_exited_terminal_runtime(metadata)
    return True


def _retire_inactive_terminal_runtime(
    metadata: dict,
    *,
    expected_lifecycle: str,
    proc_root: Path = Path("/proc"),
) -> bool | None:
    """Retire an exact inactive runtime without deleting durable history.

    This is deliberately fail-closed. A reusable tmux name is never sufficient:
    the exact pane's inherited terminal identity must match the exited DB row.
    """
    terminal_id = str(metadata.get("id") or "")
    if not terminal_id:
        return None
    current = get_terminal_metadata(terminal_id)
    if not current or current.get("runtime_lifecycle") != expected_lifecycle:
        return None
    try:
        target = tmux_client.exact_runtime_target(
            str(current["tmux_session"]), str(current["tmux_window"]), proc_root=proc_root
        )
    except PaneTargetError as exc:
        if exc.reason_code in {
            "EXIT_SESSION_MISSING",
            "EXIT_WINDOW_MISSING",
            "EXIT_PANE_MISSING",
            "EXIT_PANE_DEAD",
        }:
            return True
        logger.warning("Exited runtime %s was preserved: %s", terminal_id, exc.reason_code)
        return None
    except Exception:
        logger.warning("Inactive runtime %s inventory failed safely", terminal_id)
        return None
    if target.terminal_id != terminal_id:
        logger.warning("Inactive runtime %s identity mismatch; pane preserved", terminal_id)
        return None
    durable_identity = (
        current.get("runtime_pane_id"),
        current.get("runtime_pane_pid"),
        current.get("runtime_generation"),
        current.get("runtime_process_start_ticks"),
    )
    observed_identity = (
        target.pane_id,
        target.pane_pid,
        target.runtime_generation,
        target.process_start_ticks,
    )
    if any(value in (None, "") for value in durable_identity):
        logger.warning(
            "Inactive runtime %s has no persisted launch identity; pane preserved", terminal_id
        )
        return None
    origin = current.get("runtime_generation_origin")
    if origin not in {"launch", "reconciled"} or (
        (origin == "launch") != bool(target.generation_inherited)
    ):
        logger.warning(
            "Inactive runtime %s generation provenance mismatch; pane preserved", terminal_id
        )
        return None
    if durable_identity != observed_identity:
        logger.warning(
            "Inactive runtime %s launch generation mismatch; pane preserved", terminal_id
        )
        return None
    if target.current_command not in SHELL_COMMANDS:
        logger.warning("Inactive runtime %s is not at a shell; pane preserved", terminal_id)
        return None
    if not tmux_client.retire_runtime_pane(target, proc_root=proc_root):
        logger.warning("Inactive runtime %s could not be retired", terminal_id)
        return False
    logger.info(
        "Retired inactive runtime pane for terminal %s; durable history retained", terminal_id
    )
    return True


def _retire_exited_terminal_runtime(
    metadata: dict, *, proc_root: Path = Path("/proc")
) -> bool | None:
    """Retire an exited runtime without deleting its durable terminal history."""
    return _retire_inactive_terminal_runtime(
        metadata,
        expected_lifecycle=TerminalLifecycle.EXITED.value,
        proc_root=proc_root,
    )


def _retire_recovery_required_terminal_runtime(
    metadata: dict, *, proc_root: Path = Path("/proc")
) -> bool | None:
    """Retire the fenced old runtime while preserving its #95 recovery context."""
    return _retire_inactive_terminal_runtime(
        metadata,
        expected_lifecycle=TerminalLifecycle.RECOVERY_REQUIRED.value,
        proc_root=proc_root,
    )


def retire_exited_terminal_runtime(
    terminal_id: str, *, proc_root: Path = Path("/proc")
) -> bool | None:
    """Retire an exact terminalized runtime without erasing lifecycle history."""
    metadata = get_terminal_metadata(terminal_id)
    if not metadata:
        return None
    lifecycle = metadata.get("runtime_lifecycle")
    if lifecycle not in {
        TerminalLifecycle.EXITED.value,
        TerminalLifecycle.RECOVERY_FENCED.value,
    }:
        return None
    return _retire_inactive_terminal_runtime(
        metadata,
        expected_lifecycle=str(lifecycle),
        proc_root=proc_root,
    )


def _reconcile_exited_terminal_provider_execution_authority(
    metadata: Dict[str, Any], *, proc_root: Path = Path("/proc")
) -> bool:
    """Fence claimants, prove physical death, and atomically settle one runtime."""
    terminal_id = str(metadata.get("id") or "")
    if not terminal_id:
        return False
    observed_authority = {
        field: metadata.get(field) for field in TERMINAL_RUNTIME_DEATH_AUTHORITY_FIELDS
    }
    claim = claim_exited_terminal_provider_execution_reconciliation(
        terminal_id,
        expected_runtime_authority=observed_authority,
    )
    if claim is None:
        return False
    claim_token = str(claim["claim_token"])
    claimed_authority = claim["runtime_authority"]
    retired, _reason = _retire_observed_dead_runtime(metadata, proc_root=proc_root)
    if not retired:
        release_exited_terminal_provider_execution_reconciliation_claim(terminal_id, claim_token)
        return False
    reconciled = reconcile_exited_terminal_provider_execution_authority(
        terminal_id,
        expected_runtime_authority=claimed_authority,
        claim_token=claim_token,
    )
    if not reconciled:
        release_exited_terminal_provider_execution_reconciliation_claim(terminal_id, claim_token)
    return reconciled


def reconcile_exited_terminal_provider_execution_authorities(
    *, proc_root: Path = Path("/proc"), limit: int = 100
) -> int:
    """Settle exited provider turns only after exact physical death proof.

    Runtime lifecycle is necessary but not sufficient here.  The exact pane
    must also be absent or safely retired before the database CAS rechecks
    generation, writer, reconnect, recovery, and operation authority.
    """
    reconciled = 0
    after_terminal_id: str | None = None
    while True:
        candidates = list_exited_terminal_provider_execution_candidates(
            limit=limit, after_terminal_id=after_terminal_id
        )
        if not candidates:
            break
        for terminal_id in candidates:
            metadata = get_terminal_metadata(terminal_id)
            if not metadata or metadata.get("runtime_lifecycle") != "exited":
                continue
            reconciled += int(
                _reconcile_exited_terminal_provider_execution_authority(
                    metadata, proc_root=proc_root
                )
            )
        after_terminal_id = candidates[-1]
        if len(candidates) < limit:
            break
    return reconciled


def _canonical_worktree(working_directory: Optional[str]) -> str:
    """Canonicalize a directory to its containing Git worktree when present."""
    directory = Path(os.path.expanduser(working_directory or os.getcwd())).resolve(strict=True)
    if not directory.is_dir():
        raise ValueError(f"Working directory does not exist: {working_directory}")
    for candidate in (directory, *directory.parents):
        if (candidate / ".git").exists():
            return str(candidate)
    return str(directory)


def _write_enabled_lane(
    provider: str, agent_profile: str, allowed_tools: Optional[list[str]]
) -> bool:
    """Classify all provider lanes as writer-capable until isolated proof exists.

    CAO does not yet have an immutable, enforced, and tested isolated-reader
    contract for any provider.  Provider-declared tool subsets (including
    Claude's) therefore cannot release the durable writer lease.
    """
    return True


def _resolve_context_role(*, new_session: bool, context_role: str | None) -> str:
    """Resolve residency from launch topology, never model/profile semantics.

    A session's initial terminal is its resident conductor (ordinary
    supervisor or owner-executor). Every additional/delegated terminal is a
    work context unless a trusted internal caller supplies an explicit role.
    """
    if context_role is not None:
        if context_role not in {"supervisor", "work"}:
            raise ValueError("context_role must be supervisor or work")
        return context_role
    return "supervisor" if new_session else "work"


def reconcile_terminal_context_roles(*, dry_run: bool = False) -> int:
    """Repair live legacy roles from durable session/parentage topology."""
    from cli_agent_orchestrator.clients.database import (
        reconcile_terminal_context_roles_by_topology,
    )

    return reconcile_terminal_context_roles_by_topology(dry_run=dry_run)


def _active_worktree_lanes() -> list[tuple[str, bool]] | None:
    """Read immutable terminal ownership metadata; ``None`` means uncertain."""
    lanes: list[tuple[str, bool]] = []
    try:
        terminals = list_all_terminals()
    except Exception:
        return None
    for terminal in terminals:
        worktree = terminal.get("launch_worktree")
        write_enabled = terminal.get("write_enabled")
        if (
            not isinstance(worktree, str)
            or not worktree
            or not Path(worktree).is_absolute()
            or not isinstance(write_enabled, bool)
        ):
            return None
        lanes.append((worktree, write_enabled))
    return lanes


def _create_terminal_after_admission(
    provider: str,
    agent_profile: str,
    session_name: Optional[str] = None,
    new_session: bool = False,
    working_directory: Optional[str] = None,
    allowed_tools: Optional[list[str]] = None,
    registry: PluginRegistry | None = None,
    launch_worktree: str | None = None,
    write_enabled: bool | None = None,
    context_role: str = "work",
    managed_worktree_kind: str | None = None,
    managed_worktree_source: str | None = None,
    managed_worktree_branch: str | None = None,
    managed_worktree_commit: str | None = None,
    managed_worktree_origin_terminal_id: str | None = None,
    writable_work_context_id: str | None = None,
    workspace_classification: str | None = None,
    project_context: Dict[str, str] | None = None,
    terminal_id_override: str | None = None,
    privileged_launch: bool = False,
    structured_owner_authorized: bool | None = None,
    owner_grant_token: str | None = None,
    owner_grant_launch_id: str | None = None,
    owner_grant_requested_session_name: str | None = None,
    owner_grant_scope: Dict[str, object] | None = None,
    profile_revision_id: str | None = None,
    provider_config_revision_id: str | None = None,
    launch_snapshot: Dict[str, Any] | None = None,
    provider_configuration: Dict[str, Any] | None = None,
    resolved_profile: Any | None = None,
    owner_grant_canonical_worktree: str | None = None,
    session_lifetime_id: str | None = None,
    window_name_override: str | None = None,
    runtime_generation_override: str | None = None,
    recovery_takeover_id: str | None = None,
) -> Terminal:
    """Create a new terminal with an initialized CLI agent.

    This function orchestrates the complete terminal creation workflow:
    1. Generate unique terminal ID and window name
    2. Create tmux session/window (new or existing)
    3. Save terminal metadata to database
    4. Initialize the CLI provider (starts the agent)
    5. Set up terminal logging via tmux pipe-pane

    Args:
        provider: Provider type string (e.g., "kiro_cli", "claude_code")
        agent_profile: Name of the agent profile to use
        session_name: Optional custom session name. If not provided, auto-generated.
        new_session: If True, creates a new tmux session. If False, adds to existing.
        working_directory: Optional working directory for the terminal shell

    Returns:
        Terminal object with all metadata populated

    Raises:
        ValueError: If session already exists (new_session=True) or not found (new_session=False)
        TimeoutError: If provider initialization times out
    """
    session_created = False  # tracks whether THIS call created the tmux session
    tmux_target_attempted = False
    metadata_persisted = False
    persisted_metadata: Dict | None = None
    terminal_id: str | None = None
    window_name: str | None = None
    runtime_generation = runtime_generation_override or str(uuid.uuid4())
    runtime_target = None
    terminal_auth_token = secrets.token_urlsafe(32)
    terminal_auth_token_sha256 = hashlib.sha256(
        terminal_auth_token.encode("utf-8", "strict")
    ).hexdigest()
    session_lifetime_id = (
        session_lifetime_id or str(uuid.uuid4()) if new_session else session_lifetime_id
    )
    if structured_owner_authorized is None:
        structured_owner_authorized = privileged_launch
    try:
        # Step 1: Generate unique identifiers
        terminal_id = terminal_id_override or generate_terminal_id()

        if not session_name:
            session_name = generate_session_name()
        elif new_session:
            session_name = validate_session_name(session_name)

        window_name = window_name_override or generate_window_name(agent_profile)

        # Step 2: Create tmux session or window
        if new_session:
            # Ensure session name has the CAO prefix for identification
            if not session_name.startswith(SESSION_PREFIX):
                session_name = f"{SESSION_PREFIX}{session_name}"

            # Prevent duplicate sessions
            session_observation = tmux_client.session_exists(session_name)
            if session_observation is None:
                raise RuntimeError(f"Could not determine whether session '{session_name}' exists")
            if session_observation is True:
                raise ValueError(f"Session '{session_name}' already exists")

            # Create new tmux session with initial window
            tmux_target_attempted = True
            created_window_name = tmux_client.create_session(
                session_name,
                window_name,
                terminal_id,
                working_directory,
                terminal_auth_token,
                runtime_generation,
            )
            if isinstance(created_window_name, str) and created_window_name:
                window_name = created_window_name
            session_created = True  # only set after successful creation
        else:
            # Add window to existing session
            session_observation = tmux_client.session_exists(session_name)
            if session_observation is None:
                raise RuntimeError(f"Could not determine whether session '{session_name}' exists")
            if session_observation is False:
                raise ValueError(f"Session '{session_name}' not found")
            tmux_target_attempted = True
            window_name = tmux_client.create_window(
                session_name,
                window_name,
                terminal_id,
                working_directory,
                terminal_auth_token,
                runtime_generation,
            )

        runtime_target = _capture_created_runtime_identity(
            session_name, window_name, terminal_id, runtime_generation
        )

        if not new_session and session_lifetime_id is not None:
            # Creating the window is an external tmux mutation. Re-prove the
            # complete session after that mutation and before attaching the
            # new row to a stable lifetime, so a kill/recreate race cannot
            # contaminate either the old or replacement session identity.
            durable_session = resolve_session_lifetime(session_lifetime_id)
            if (
                durable_session is None
                or durable_session["deleted"]
                or durable_session["session_id"] != session_lifetime_id
                or durable_session["session_name"] != session_name
            ):
                from cli_agent_orchestrator.services.operations_service import AdmissionDenied

                raise AdmissionDenied("SESSION_IDENTITY_CHANGED", {})
            prospective_terminal = {
                "id": terminal_id,
                "tmux_session": session_name,
                "session_id": session_lifetime_id,
                "tmux_window": window_name,
                "runtime_lifecycle": TerminalLifecycle.STARTING.value,
                "runtime_pane_id": runtime_target.pane_id,
                "runtime_pane_pid": runtime_target.pane_pid,
                "runtime_generation": runtime_target.runtime_generation,
                "runtime_generation_origin": "launch",
                "runtime_process_start_ticks": runtime_target.process_start_ticks,
                "runtime_process_group_id": runtime_target.process_group_id,
                "runtime_process_session_id": runtime_target.process_session_id,
            }
            runtime_proof = prove_live_session_runtime_authority(
                session_name,
                [*durable_session["terminals"], prospective_terminal],
                runtime_client=tmux_client,
            )
            if not runtime_proof.proven:
                from cli_agent_orchestrator.services.operations_service import AdmissionDenied

                raise AdmissionDenied(
                    runtime_proof.reason_code or "SESSION_IDENTITY_CHANGED",
                    {"inventory_uncertain": runtime_proof.inventory_uncertain},
                )

        # Step 3: Persist terminal metadata to database
        try:
            persisted_metadata = db_create_terminal(
                terminal_id,
                session_name,
                window_name,
                provider,
                agent_profile,
                allowed_tools,
                terminal_auth_token_sha256,
                launch_worktree=launch_worktree,
                write_enabled=write_enabled,
                context_role=context_role,
                managed_worktree_kind=managed_worktree_kind,
                managed_worktree_source=managed_worktree_source,
                managed_worktree_branch=managed_worktree_branch,
                managed_worktree_commit=managed_worktree_commit,
                managed_worktree_origin_terminal_id=managed_worktree_origin_terminal_id,
                writable_work_context_id=writable_work_context_id,
                workspace_classification=workspace_classification,
                project_id=project_context.get("id") if project_context else None,
                project_name=project_context.get("name") if project_context else None,
                project_path=project_context.get("path") if project_context else None,
                project_description=project_context.get("description") if project_context else None,
                privileged_launch=privileged_launch,
                owner_grant_token=owner_grant_token,
                owner_grant_launch_id=owner_grant_launch_id,
                owner_grant_requested_session_name=owner_grant_requested_session_name,
                owner_grant_scope=owner_grant_scope,
                profile_revision_id=profile_revision_id,
                provider_config_revision_id=provider_config_revision_id,
                launch_snapshot=launch_snapshot,
                owner_grant_canonical_worktree=owner_grant_canonical_worktree,
                session_lifetime_id=session_lifetime_id,
                runtime_pane_id=runtime_target.pane_id,
                runtime_pane_pid=runtime_target.pane_pid,
                runtime_generation=runtime_target.runtime_generation,
                runtime_process_start_ticks=runtime_target.process_start_ticks,
                runtime_process_group_id=runtime_target.process_group_id,
                runtime_process_session_id=runtime_target.process_session_id,
                provider_runtime_compatibility_generation=(
                    ACTIVE_RUNTIME_GENERATION if provider == ProviderType.CODEX.value else None
                ),
                recovery_takeover_id=recovery_takeover_id,
            )
            metadata_persisted = True
        except (
            OwnerGrantRejected,
            SessionPrimarySupervisorConflict,
            UnreconciledTerminalAuthority,
            WritableWorkContextConflict,
            WorktreeWriterLeaseConflict,
        ) as exc:
            from cli_agent_orchestrator.services.operations_service import AdmissionDenied

            if isinstance(exc, OwnerGrantRejected):
                raise AdmissionDenied(exc.reason_code, {}) from exc
            if isinstance(exc, UnreconciledTerminalAuthority):
                raise AdmissionDenied(
                    "WORKTREE_AUTHORITY_UNRECONCILED",
                    {"terminal_id": exc.terminal_id},
                ) from exc
            if isinstance(exc, SessionPrimarySupervisorConflict):
                raise AdmissionDenied("SESSION_PRIMARY_SUPERVISOR_EXISTS", {}) from exc
            if isinstance(exc, WritableWorkContextConflict):
                raise AdmissionDenied(exc.reason_code, {}) from exc
            raise AdmissionDenied(
                "WORKTREE_WRITER_LEASE_HELD",
                {"canonical_worktree": exc.canonical_worktree},
            ) from exc

        # Step 3b: Load the profile once for allowed tool resolution before
        # provider initialization. The skill catalog is computed only for
        # providers that consume it at launch time (see RUNTIME_SKILL_PROMPT_PROVIDERS).
        if resolved_profile is not None:
            profile = resolved_profile
        else:
            try:
                profile = load_agent_profile(agent_profile)
            except FileNotFoundError:
                profile = None
        skill_prompt = build_runtime_skill_prompt(
            provider, project_context, managed_worktree_kind, launch_worktree, recovery_takeover_id
        )

        # Step 3c: Resolve allowed_tools from profile if not explicitly provided
        if allowed_tools is None and profile is not None:
            from cli_agent_orchestrator.utils.tool_mapping import resolve_allowed_tools

            mcp_server_names = list(profile.mcpServers.keys()) if profile.mcpServers else None
            allowed_tools = resolve_allowed_tools(
                profile.allowedTools, profile.role, mcp_server_names
            )

        # Start capture before provider initialization.  A Codex process can
        # fail before it reaches an idle prompt; retaining that startup stream
        # is required to diagnose the failure after its tmux attempt is cleaned.
        log_path = TERMINAL_LOG_DIR / f"{terminal_id}.log"
        log_path.touch()
        tmux_client.pipe_pane(session_name, window_name, str(log_path))

        # Step 4: Create and initialize the CLI provider
        # This starts the agent (e.g., runs "kiro-cli chat --agent developer").
        # Only runtime-prompt providers (Claude Code, Codex, Gemini, Kimi) receive
        # the skill catalog here; Kiro (skill:// resources) and OpenCode
        # (OPENCODE_CONFIG_DIR/skills symlink) discover skills natively; Q and
        # Copilot get the catalog baked at install time.
        def start_provider(target_window: str) -> None:
            instance = provider_manager.create_provider(
                provider,
                terminal_id,
                session_name,
                target_window,
                agent_profile,
                allowed_tools,
                skill_prompt=skill_prompt,
                model=profile.model if profile else None,
                provider_configuration=provider_configuration,
                resolved_profile=profile,
                structured_owner_authorized=structured_owner_authorized,
            )
            instance.initialize()

        try:
            start_provider(window_name)
        except CodexStartupNoReadyError as first_error:
            if provider != ProviderType.CODEX.value:
                raise
            logger.warning(
                "Codex reached no ready state for terminal %s; cleaning attempt and retrying once: %s",
                terminal_id,
                first_error,
            )
            provider_manager.cleanup_provider(terminal_id)
            runtime_generation = str(uuid.uuid4())
            if session_created:
                if not tmux_client.kill_session(session_name):
                    raise RuntimeError("Failed to clean tmux session before Codex startup retry")
                window_name = tmux_client.create_session(
                    session_name,
                    window_name,
                    terminal_id,
                    working_directory,
                    terminal_auth_token,
                    runtime_generation,
                )
            else:
                if not tmux_client.kill_window(session_name, window_name):
                    raise RuntimeError("Failed to clean tmux window before Codex startup retry")
                window_name = tmux_client.create_window(
                    session_name,
                    window_name,
                    terminal_id,
                    working_directory,
                    terminal_auth_token,
                    runtime_generation,
                )
            runtime_target = _capture_created_runtime_identity(
                session_name, window_name, terminal_id, runtime_generation
            )
            if not replace_starting_terminal_runtime_identity(
                terminal_id,
                pane_id=runtime_target.pane_id,
                pane_pid=runtime_target.pane_pid,
                runtime_generation=runtime_target.runtime_generation,
                process_start_ticks=runtime_target.process_start_ticks,
                process_group_id=runtime_target.process_group_id,
                process_session_id=runtime_target.process_session_id,
            ):
                raise RuntimeError("Could not publish the retry pane launch identity")
            tmux_client.pipe_pane(session_name, window_name, str(log_path))
            try:
                start_provider(window_name)
            except Exception as second_error:
                raise RuntimeError(
                    "Codex startup retry failed; startup output retained at "
                    f"{log_path}: {second_error}"
                ) from second_error

        lifecycle_published = mark_terminal_runtime_running(terminal_id)
        if isinstance(persisted_metadata, dict) and not lifecycle_published:
            raise RuntimeError(f"Could not publish running lifecycle for {terminal_id}")
        if writable_work_context_id and not transition_writable_work_context(
            writable_work_context_id,
            expected_states=("launching",),
            state="admitted",
            event_type=(
                "recovery_supervisor_admitted" if recovery_takeover_id else "supervisor_admitted"
            ),
        ):
            raise RuntimeError(
                f"Could not publish admitted work-context lifecycle for {terminal_id}"
            )
        if recovery_takeover_id and not mark_recovery_takeover_completed(recovery_takeover_id):
            raise RuntimeError("Could not publish completed recovery takeover authority")

        # Build and return the Terminal object
        terminal = Terminal(
            id=terminal_id,
            name=window_name,
            provider=provider,
            session_name=session_name,
            session_id=session_lifetime_id or f"legacy:{session_name}",
            agent_profile=agent_profile,
            model=(launch_snapshot or {}).get("model"),
            status=TerminalStatus.IDLE,
            context_role=context_role,
            launch_worktree=launch_worktree,
            managed_worktree_kind=managed_worktree_kind,
            managed_worktree_commit=managed_worktree_commit,
            managed_worktree_branch=managed_worktree_branch,
            writable_work_context_id=writable_work_context_id,
            writer_authority_generation=(
                persisted_metadata.get("writer_authority_generation")
                if isinstance(persisted_metadata, dict)
                else None
            ),
            workspace_classification=workspace_classification,
            projectId=project_context.get("id") if project_context else None,
            project_name=project_context.get("name") if project_context else None,
            project_path=project_context.get("path") if project_context else None,
            project_description=project_context.get("description") if project_context else None,
            provider_outcome_code=None,
            provider_outcome_detail=None,
            last_active=datetime.now(),
        )

        logger.info(
            f"Created terminal: {terminal_id} in session: {session_name} (new_session={new_session})"
        )
        dispatch_plugin_event(
            registry,
            "post_create_terminal",
            PostCreateTerminalEvent(
                session_id=terminal.session_name,
                terminal_id=terminal.id,
                agent_name=terminal.agent_profile,
                provider=provider,
            ),
        )
        return terminal

    except Exception as e:
        # Cleanup on failure: clean up provider resources, persisted metadata,
        # and the tmux session. Metadata is created before provider startup, so
        # leaving it behind after a startup failure makes later terminal reads
        # fail against a session that no longer exists.
        logger.error(f"Failed to create terminal: {e}")
        if terminal_id is not None:
            try:
                provider_manager.cleanup_provider(terminal_id)
            except Exception:
                pass  # Ignore cleanup errors
        death_confirmed = False
        if tmux_target_attempted and session_name and window_name:
            try:
                if new_session:
                    death_confirmed = bool(tmux_client.kill_session(session_name))
                    # A session creation call can create its session and then
                    # raise.  Its initial window disappearing does not prove
                    # the session died: another window/process may remain.
                    # Only the exact session inventory may establish death
                    # after an unsuccessful kill attempt.
                    if not death_confirmed:
                        death_confirmed = tmux_client.session_exists(session_name) is False
                else:
                    death_confirmed = bool(tmux_client.kill_window(session_name, window_name))
                    if not death_confirmed:
                        death_confirmed = (
                            tmux_client.window_exists(session_name, window_name) is False
                        )
            except Exception:
                death_confirmed = False
        if recovery_takeover_id:
            if death_confirmed:
                reset_recovery_takeover_after_confirmed_prestart_failure(recovery_takeover_id)
            else:
                mark_recovery_takeover_dispatch_uncertain(
                    recovery_takeover_id, "RECOVERY_PROVIDER_DISPATCH_UNCERTAIN"
                )
        elif metadata_persisted and terminal_id is not None and death_confirmed:
            try:
                if managed_worktree_kind is not None:
                    # The outer launch boundary owns managed-worktree cleanup.
                    # Preserve its complete durable identity until that cleanup
                    # succeeds; an exited row is also safe for later recovery.
                    mark_terminal_runtime_exited(terminal_id)
                else:
                    db_delete_terminal(terminal_id)
            except Exception:
                pass  # A retained lease is safer than an uncertain release.
        _attach_launch_cleanup_outcome(
            e,
            session_name=session_name,
            window_name=window_name,
            target_attempted=tmux_target_attempted,
            death_confirmed=death_confirmed,
        )
        raise


def create_terminal(
    provider: str,
    agent_profile: str,
    session_name: Optional[str] = None,
    new_session: bool = False,
    working_directory: Optional[str] = None,
    allowed_tools: Optional[list[str]] = None,
    registry: PluginRegistry | None = None,
    context_role: str | None = None,
    managed_worktree_kind: str | None = None,
    project_context: Dict[str, str] | None = None,
    owner_grant_token: str | None = None,
    owner_grant_launch_id: str | None = None,
    session_lifetime_id: str | None = None,
    work_context_request_id: str | None = None,
    selection: LaunchSelection | None = None,
) -> Terminal:
    """Create one terminal under the cross-process context admission fence."""
    # An explicit name for a new session is request admission data.  Normalize
    # or reject it before resolving launch authority or entering any
    # capacity/writer fence; those boundaries may create durable leases or
    # managed worktrees.
    if new_session and session_name:
        session_name = validate_session_name(session_name)

    from cli_agent_orchestrator.services.managed_worktree_service import (
        create_managed_worktree,
        plan_managed_worktree,
        remove_managed_worktree,
    )
    from cli_agent_orchestrator.services.operations_service import context_launch_admission

    resolved_role = _resolve_context_role(new_session=new_session, context_role=context_role)
    launch_resolution = None
    from cli_agent_orchestrator.services.control_plane_registry import (
        registry_is_initialized,
        resolve_launch,
    )

    if selection is not None and (
        not registry_is_initialized() or (selection.team and not new_session)
    ):
        raise InvalidProviderSelection()
    if registry_is_initialized():
        if not new_session and session_lifetime_id and selection is None:
            from cli_agent_orchestrator.services.control_plane_registry import team_selection

            inherited = team_selection(session_lifetime_id, agent_profile)
            if inherited is not None:
                provider = inherited.provider
                selection = LaunchSelection(provider_override=True, model=inherited.model)
        if selection is not None:
            launch_resolution = resolve_launch(
                agent_profile, fallback_provider=provider, selection=selection
            )
            if allowed_tools is not None and not set(allowed_tools).issubset(
                launch_resolution.profile.allowedTools or []
            ):
                raise InvalidProviderSelection()
        else:
            launch_resolution = resolve_launch(agent_profile, fallback_provider=provider)
        provider = launch_resolution.provider_adapter_id
        if allowed_tools is None:
            allowed_tools = list(launch_resolution.profile.allowedTools or [])
    source_worktree = _canonical_worktree(working_directory)
    project_id = project_context.get("id") if project_context is not None else None
    isolated_supervisor = bool(
        new_session and resolved_role == "supervisor" and project_context is not None
    )
    if managed_worktree_kind is not None and resolved_role != "work":
        raise ValueError("supervisor workspaces are provisioned automatically")
    effective_managed_kind = "supervisor" if isolated_supervisor else managed_worktree_kind
    if isolated_supervisor and not work_context_request_id:
        work_context_request_id = str(uuid.uuid4())
    if work_context_request_id is not None:
        try:
            uuid.UUID(work_context_request_id)
        except (ValueError, TypeError, AttributeError) as exc:
            raise ValueError("work_context_request_id must be a UUID") from exc

    def replay_admitted_context(context: Dict[str, Any]) -> Terminal:
        duplicate = get_terminal_metadata(str(context["terminal_id"]))
        if duplicate is None:
            from cli_agent_orchestrator.services.operations_service import AdmissionDenied

            raise AdmissionDenied("WORK_CONTEXT_AUTHORITY_CHANGED", {})
        return Terminal(
            id=str(duplicate["id"]),
            name=str(duplicate["tmux_window"]),
            provider=str(duplicate["provider"]),
            session_name=str(duplicate["tmux_session"]),
            session_id=str(duplicate["session_id"]),
            agent_profile=duplicate.get("agent_profile"),
            model=(duplicate.get("launch_snapshot") or {}).get("model"),
            status=TerminalStatus.IDLE,
            lifecycle=duplicate.get("runtime_lifecycle"),
            context_role=duplicate.get("context_role"),
            launch_worktree=duplicate.get("launch_worktree"),
            managed_worktree_kind=duplicate.get("managed_worktree_kind"),
            managed_worktree_commit=duplicate.get("managed_worktree_commit"),
            managed_worktree_branch=duplicate.get("managed_worktree_branch"),
            writable_work_context_id=duplicate.get("writable_work_context_id"),
            writer_authority_generation=duplicate.get("writer_authority_generation"),
            workspace_classification=duplicate.get("workspace_classification"),
            projectId=duplicate.get("project_id"),
            project_name=duplicate.get("project_name"),
            project_path=duplicate.get("project_path"),
            last_active=duplicate.get("last_active"),
        )

    existing_context = (
        get_writable_work_context_by_request(work_context_request_id)
        if isolated_supervisor and work_context_request_id
        else None
    )
    if existing_context is not None:
        if (
            existing_context.get("project_id") != project_id
            or existing_context.get("canonical_source") != source_worktree
        ):
            from cli_agent_orchestrator.services.operations_service import AdmissionDenied

            raise AdmissionDenied("WORK_CONTEXT_REQUEST_CONFLICT", {})
        terminal_id = str(existing_context["terminal_id"])
        session_lifetime_id = str(existing_context["session_id"])
        if existing_context.get("state") == "admitted":
            return replay_admitted_context(existing_context)
        if existing_context.get("state") in {"launching", "preserved"}:
            from cli_agent_orchestrator.services.operations_service import AdmissionDenied

            raise AdmissionDenied(
                "WORK_CONTEXT_PROVIDER_LAUNCH_UNCERTAIN",
                {"work_context_id": existing_context["id"]},
            )
    requested_session_name = session_name
    from cli_agent_orchestrator.services.launch_authority import is_privileged_profile

    privileged_launch = (
        launch_resolution.owner_grant_required
        if launch_resolution is not None
        else is_privileged_profile(agent_profile)
    )
    owner_grant_scope: Dict[str, object] = {
        "profile_revision_id": (
            launch_resolution.profile_revision_id if launch_resolution is not None else None
        ),
        "provider_config_revision_id": (
            launch_resolution.provider_config_revision_id if launch_resolution is not None else None
        ),
        "project_id": project_id,
        "launch_mode": "new_session" if new_session else "existing_session",
        "delegation_depth": 0,
    }
    if privileged_launch:
        if (
            not owner_grant_token
            or not owner_grant_launch_id
            or not validate_owner_launch_grant(
                owner_grant_token,
                launch_id=owner_grant_launch_id,
                agent_profile=agent_profile,
                provider=provider,
                canonical_worktree=source_worktree,
                requested_session_name=requested_session_name,
                grant_scope=owner_grant_scope,
            )
        ):
            from cli_agent_orchestrator.services.operations_service import AdmissionDenied

            raise AdmissionDenied("OWNER_GRANT_REQUIRED", {})
    elif owner_grant_token or owner_grant_launch_id:
        from cli_agent_orchestrator.services.operations_service import AdmissionDenied

        raise AdmissionDenied("OWNER_GRANT_SCOPE_MISMATCH", {})
    write_enabled = _write_enabled_lane(provider, agent_profile, allowed_tools)
    if existing_context is None:
        terminal_id = generate_terminal_id()
        if isolated_supervisor:
            session_lifetime_id = session_lifetime_id or str(uuid.uuid4())
    managed = None
    with context_launch_admission(
        canonical_worktree=source_worktree,
        write_enabled=write_enabled,
        context_role=resolved_role,
        project_id=project_id,
    ):
        # Housekeeping holds this same lifecycle fence while retiring linked
        # worktrees. A caller may have resolved its directory before waiting
        # for the fence, so prove that authority again before creating tmux or
        # publishing a writer lease.
        try:
            current_source_worktree = _canonical_worktree(working_directory)
        except (FileNotFoundError, ValueError) as exc:
            from cli_agent_orchestrator.services.operations_service import AdmissionDenied

            raise AdmissionDenied("WORKTREE_AUTHORITY_CHANGED", {}) from exc
        if current_source_worktree != source_worktree:
            from cli_agent_orchestrator.services.operations_service import AdmissionDenied

            raise AdmissionDenied("WORKTREE_AUTHORITY_CHANGED", {})
        if isolated_supervisor and work_context_request_id:
            concurrent_context = get_writable_work_context_by_request(work_context_request_id)
            if concurrent_context is not None:
                if (
                    concurrent_context.get("project_id") != project_id
                    or concurrent_context.get("canonical_source") != source_worktree
                ):
                    from cli_agent_orchestrator.services.operations_service import AdmissionDenied

                    raise AdmissionDenied("WORK_CONTEXT_REQUEST_CONFLICT", {})
                existing_context = concurrent_context
                terminal_id = str(concurrent_context["terminal_id"])
                session_lifetime_id = str(concurrent_context["session_id"])
                if concurrent_context.get("state") == "admitted":
                    return replay_admitted_context(concurrent_context)
                if concurrent_context.get("state") in {"launching", "preserved"}:
                    from cli_agent_orchestrator.services.operations_service import AdmissionDenied

                    raise AdmissionDenied(
                        "WORK_CONTEXT_PROVIDER_LAUNCH_UNCERTAIN",
                        {"work_context_id": concurrent_context["id"]},
                    )
        if not new_session and session_name is not None:
            durable_session = resolve_session_lifetime(session_lifetime_id or session_name or "")
            expected_session_id = (
                session_lifetime_id
                if session_lifetime_id is not None
                else durable_session["session_id"] if durable_session is not None else None
            )
            if (
                durable_session is None
                or durable_session["deleted"]
                or durable_session["session_id"] != expected_session_id
                or durable_session["session_name"] != session_name
                or not any(
                    terminal.get("runtime_lifecycle") != TerminalLifecycle.EXITED.value
                    for terminal in durable_session["terminals"]
                )
            ):
                from cli_agent_orchestrator.services.operations_service import AdmissionDenied

                raise AdmissionDenied("SESSION_IDENTITY_CHANGED", {})
            if resolved_role == "supervisor" and any(
                terminal.get("context_role") == "supervisor"
                and terminal.get("runtime_lifecycle")
                not in {TerminalLifecycle.EXITED.value, TerminalLifecycle.RECOVERY_FENCED.value}
                for terminal in durable_session["terminals"]
            ):
                from cli_agent_orchestrator.services.operations_service import AdmissionDenied

                raise AdmissionDenied("SESSION_PRIMARY_SUPERVISOR_EXISTS", {})
            runtime_proof = prove_live_session_runtime_authority(
                str(session_name),
                durable_session["terminals"],
                runtime_client=tmux_client,
            )
            if not runtime_proof.proven:
                from cli_agent_orchestrator.services.operations_service import AdmissionDenied

                raise AdmissionDenied(
                    runtime_proof.reason_code or "SESSION_IDENTITY_CHANGED",
                    {"inventory_uncertain": runtime_proof.inventory_uncertain},
                )
            session_lifetime_id = str(expected_session_id)
        writable_work_context_id = None
        if isolated_supervisor:
            assert project_context is not None
            assert work_context_request_id is not None
            assert session_lifetime_id is not None
            planned = plan_managed_worktree(source_worktree, terminal_id, "supervisor")
            if planned is None or planned.branch is None:
                from cli_agent_orchestrator.services.operations_service import AdmissionDenied

                raise AdmissionDenied("PROJECT_SOURCE_NOT_GIT", {})
            if existing_context is not None:
                if (
                    existing_context.get("canonical_worktree") != planned.path
                    or existing_context.get("branch") != planned.branch
                ):
                    from cli_agent_orchestrator.services.operations_service import AdmissionDenied

                    raise AdmissionDenied("WORK_CONTEXT_AUTHORITY_CHANGED", {})
                base_revision = str(existing_context["base_revision"])
                writable_work_context_id = str(existing_context["id"])
            else:
                base_revision = planned.commit
                writable_work_context_id = terminal_id
                existing_context = reserve_writable_work_context(
                    context_id=writable_work_context_id,
                    request_id=work_context_request_id,
                    project_id=str(project_context["id"]),
                    session_id=session_lifetime_id,
                    terminal_id=terminal_id,
                    canonical_source=planned.source,
                    canonical_worktree=planned.path,
                    branch=planned.branch,
                    base_revision=base_revision,
                )
            managed = create_managed_worktree(
                source_worktree,
                terminal_id,
                "supervisor",
                expected_commit=base_revision,
                allow_existing=True,
            )
            if managed is None:
                from cli_agent_orchestrator.services.operations_service import AdmissionDenied

                raise AdmissionDenied("PROJECT_SOURCE_NOT_GIT", {})
            if not transition_writable_work_context(
                writable_work_context_id,
                expected_states=("reserved",),
                state="provisioned",
                event_type="managed_worktree_provisioned",
            ):
                from cli_agent_orchestrator.services.operations_service import AdmissionDenied

                raise AdmissionDenied("WORK_CONTEXT_AUTHORITY_CHANGED", {})
        elif effective_managed_kind is not None:
            managed = create_managed_worktree(source_worktree, terminal_id, effective_managed_kind)
        launch_worktree = managed.path if managed is not None else source_worktree
        launch_directory = managed.path if managed is not None else working_directory
        try:
            return _create_terminal_after_admission(
                provider=provider,
                agent_profile=agent_profile,
                session_name=session_name,
                new_session=new_session,
                working_directory=launch_directory,
                allowed_tools=allowed_tools,
                registry=registry,
                launch_worktree=launch_worktree,
                write_enabled=write_enabled,
                context_role=resolved_role,
                managed_worktree_kind=managed.kind if managed is not None else None,
                managed_worktree_source=managed.source if managed is not None else None,
                managed_worktree_branch=managed.branch if managed is not None else None,
                managed_worktree_commit=managed.commit if managed is not None else None,
                writable_work_context_id=writable_work_context_id,
                workspace_classification=(
                    "managed_isolated" if managed is not None else "legacy_shared_root"
                ),
                project_context=project_context,
                terminal_id_override=terminal_id,
                privileged_launch=privileged_launch,
                structured_owner_authorized=privileged_launch,
                owner_grant_token=owner_grant_token,
                owner_grant_launch_id=owner_grant_launch_id,
                owner_grant_requested_session_name=requested_session_name,
                owner_grant_scope=owner_grant_scope,
                profile_revision_id=(
                    launch_resolution.profile_revision_id if launch_resolution is not None else None
                ),
                provider_config_revision_id=(
                    launch_resolution.provider_config_revision_id
                    if launch_resolution is not None
                    else None
                ),
                launch_snapshot=(
                    {
                        **launch_resolution.snapshot,
                        "tools": list(allowed_tools or []),
                    }
                    if launch_resolution is not None
                    else None
                ),
                provider_configuration=(
                    launch_resolution.provider_configuration
                    if launch_resolution is not None
                    else None
                ),
                resolved_profile=(
                    launch_resolution.profile if launch_resolution is not None else None
                ),
                owner_grant_canonical_worktree=source_worktree,
                session_lifetime_id=session_lifetime_id,
            )
        except Exception as error:
            if managed is not None:
                identity = {
                    "id": terminal_id,
                    "managed_worktree_kind": managed.kind,
                    "managed_worktree_source": managed.source,
                    "managed_worktree_branch": managed.branch,
                    "managed_worktree_commit": managed.commit,
                    "launch_worktree": managed.path,
                }
                if writable_work_context_id is not None:
                    identity["writable_work_context_id"] = writable_work_context_id
                launch_cleanup = getattr(error, "_cao_launch_cleanup_outcome", None)
                try:
                    durable = get_terminal_metadata(terminal_id)
                    durable_inventory_certain = True
                except Exception:
                    durable = None
                    durable_inventory_certain = False
                if (
                    isinstance(launch_cleanup, _LaunchCleanupOutcome)
                    and launch_cleanup.target_attempted
                    and not launch_cleanup.death_confirmed
                ):
                    logger.error(
                        "Managed worktree retained after launch failure because exact tmux target "
                        "cleanup is unconfirmed (%s:%s): %s",
                        launch_cleanup.session_name,
                        launch_cleanup.window_name,
                        identity,
                    )
                elif not durable_inventory_certain:
                    logger.error(
                        "Managed worktree retained after launch failure because durable "
                        "terminal inventory is uncertain: %s",
                        terminal_id,
                    )
                elif durable is not None and durable.get("runtime_lifecycle") != "exited":
                    if writable_work_context_id is not None:
                        transition_writable_work_context(
                            writable_work_context_id,
                            expected_states=("launching",),
                            state="preserved",
                            event_type="provisioning_preserved",
                            reason_code="PROVIDER_LAUNCH_OUTCOME_UNCERTAIN",
                            expected_terminal_id=terminal_id,
                            expected_writer_authority_generation=(
                                str(durable["writer_authority_generation"])
                                if durable.get("writer_authority_generation")
                                else None
                            ),
                        )
                    logger.error(
                        "Managed worktree retained after uncertain launch failure; "
                        "durable terminal metadata remains for recovery: %s",
                        terminal_id,
                    )
                else:
                    cleanup = remove_managed_worktree(identity)
                    if cleanup.get("removed"):
                        context_abandoned = True
                        if writable_work_context_id is not None:
                            context_abandoned = transition_writable_work_context(
                                writable_work_context_id,
                                expected_states=(
                                    "reserved",
                                    "provisioned",
                                    "launching",
                                    "admitted",
                                ),
                                state="abandoned",
                                event_type="provisioning_abandoned",
                                reason_code="PROVIDER_LAUNCH_FAILED_CONFIRMED",
                                expected_terminal_id=terminal_id,
                                expected_writer_authority_generation=(
                                    str(durable["writer_authority_generation"])
                                    if durable is not None
                                    and durable.get("writer_authority_generation")
                                    else None
                                ),
                            )
                        if durable is not None and context_abandoned:
                            try:
                                db_delete_terminal(terminal_id)
                            except Exception:
                                logger.exception(
                                    "Removed managed worktree but retained terminal metadata: %s",
                                    terminal_id,
                                )
                        elif durable is not None:
                            logger.error(
                                "Removed managed worktree but retained terminal metadata because "
                                "the exact writable context authority changed: %s",
                                terminal_id,
                            )
                    else:
                        if writable_work_context_id is not None:
                            transition_writable_work_context(
                                writable_work_context_id,
                                expected_states=(
                                    "reserved",
                                    "provisioned",
                                    "launching",
                                    "admitted",
                                ),
                                state="preserved",
                                event_type="provisioning_preserved",
                                reason_code=str(
                                    cleanup.get("reason_code") or "PROVIDER_LAUNCH_UNCERTAIN"
                                ),
                                expected_terminal_id=terminal_id,
                                expected_writer_authority_generation=(
                                    str(durable["writer_authority_generation"])
                                    if durable is not None
                                    and durable.get("writer_authority_generation")
                                    else None
                                ),
                            )
                        logger.error(
                            "Managed worktree retained after launch failure with durable identity "
                            "%s: %s",
                            identity,
                            cleanup,
                        )
            raise


def provider_runtime_sidecar_reconnect_required(terminal_id: str, provider: Any = None) -> bool:
    """Read the provider-owned stale-sidecar signal without mutating runtime."""
    runtime_provider = (
        provider if provider is not None else provider_manager.get_provider(terminal_id)
    )
    predicate = getattr(runtime_provider, "runtime_sidecar_reconnect_required", None)
    return bool(predicate and predicate() is True)


def _runtime_bound_provider_observer(
    terminal_id: str, provider: Any = None
) -> tuple[Any, str] | None:
    """Resolve one provider observer only for the persisted current generation."""
    metadata = get_terminal_metadata(terminal_id)
    if (
        metadata is None
        or metadata.get("runtime_lifecycle") not in {"starting", "running"}
        or not metadata.get("provider_resume_identity")
        or metadata.get("provider_resume_runtime_generation") != metadata.get("runtime_generation")
    ):
        return None
    runtime_provider = (
        provider if provider is not None else provider_manager.get_provider(terminal_id)
    )
    return runtime_provider, str(metadata["provider_resume_identity"])


def capture_provider_turn_outcome_cursor(terminal_id: str, provider: Any = None) -> Optional[str]:
    """Capture an opaque structured-event boundary for the current runtime."""
    try:
        resolved = _runtime_bound_provider_observer(terminal_id, provider)
        if resolved is None:
            return None
        runtime_provider, provider_session_id = resolved
        capture = getattr(runtime_provider, "capture_turn_outcome_cursor", None)
        if capture is None:
            return None
        cursor = capture(provider_session_id=provider_session_id)
    except Exception:
        logger.warning("Provider turn cursor capture failed for %s", terminal_id, exc_info=True)
        return None
    return cursor if isinstance(cursor, str) and cursor else None


def provider_turn_execution_active(terminal_id: str, provider: Any = None) -> Optional[bool]:
    """Classify exact provider-native task activity before another send.

    ``False`` is positive idle evidence (or a provider without this optional
    guard). ``None`` means a bound provider session could not be classified
    and must therefore fail closed at the workflow dispatcher.
    """
    metadata = get_terminal_metadata(terminal_id)
    if metadata is None or not metadata.get("provider_resume_identity"):
        return False
    if metadata.get("provider_resume_runtime_generation") != metadata.get("runtime_generation"):
        return None
    runtime_provider = (
        provider if provider is not None else provider_manager.get_provider(terminal_id)
    )
    observer = getattr(runtime_provider, "turn_execution_active", None)
    if observer is None:
        return False
    try:
        active = observer(provider_session_id=str(metadata["provider_resume_identity"]))
    except Exception:
        logger.warning(
            "Provider task-boundary observation failed for %s", terminal_id, exc_info=True
        )
        return None
    return active if isinstance(active, bool) else None


def provider_turn_outcome(
    terminal_id: str, after_cursor: str, provider: Any = None
) -> Optional[ProviderTurnOutcome]:
    """Read a provider-native outcome after this turn's exact send boundary."""
    try:
        resolved = _runtime_bound_provider_observer(terminal_id, provider)
        if resolved is None:
            return None
        runtime_provider, provider_session_id = resolved
        observer = getattr(runtime_provider, "get_turn_outcome", None)
        if observer is None:
            return None
        outcome = observer(
            provider_session_id=provider_session_id,
            after_cursor=after_cursor,
        )
    except Exception:
        logger.warning(
            "Provider turn outcome observation failed for %s",
            terminal_id,
            exc_info=True,
        )
        return None
    return outcome if isinstance(outcome, ProviderTurnOutcome) else None


def provider_runtime_sidecar_resume_identity(terminal_id: str) -> str:
    """Capture the exact provider identity at a managed readiness boundary."""
    provider = provider_manager.get_provider(terminal_id)
    resolver = getattr(provider, "runtime_sidecar_resume_identity", None)
    if not resolver:
        raise RuntimeError(f"Provider for terminal '{terminal_id}' cannot resume its sidecar")
    identity = resolver()
    if not isinstance(identity, str) or not identity:
        raise RuntimeError(f"Provider for terminal '{terminal_id}' has no resume identity")
    return identity


def bind_provider_runtime_session_identity(
    terminal_id: str,
    *,
    resume_identity: str,
    transcript_path: str,
    working_directory: str,
    source: str,
    runtime_generation: str,
    require_existing_binding: bool = False,
) -> str:
    """Prove and bind Codex's exact root session at its synchronous start hook.

    A fresh Codex TUI has no conversation while idle. The provider-native
    identity first exists at ``SessionStart``, before the first model request;
    this method fences that callback to the managed terminal generation and
    exact foreground writable transcript. Resume and compaction callbacks may
    only re-prove an already-durable provider identity; neither may introduce
    or rotate provider authority.
    """
    metadata = get_terminal_metadata(terminal_id)
    if (
        metadata is None
        or metadata.get("provider") != ProviderType.CODEX.value
        or metadata.get("runtime_lifecycle") not in {"starting", "running"}
        or source not in {"startup", "resume", "compact"}
        or not isinstance(runtime_generation, str)
        or not hmac.compare_digest(
            str(metadata.get("runtime_generation") or ""), runtime_generation
        )
        or not os.path.isabs(working_directory)
        or not os.path.isabs(transcript_path)
    ):
        raise RuntimeError("Codex session identity callback is stale or malformed")
    exact_rebind_required = require_existing_binding or source == "compact"
    if exact_rebind_required and (
        not isinstance(metadata.get("provider_resume_identity"), str)
        or not hmac.compare_digest(str(metadata["provider_resume_identity"]), resume_identity)
        or not isinstance(metadata.get("provider_resume_runtime_generation"), str)
        or not hmac.compare_digest(
            str(metadata["provider_resume_runtime_generation"]), runtime_generation
        )
    ):
        raise RuntimeError("Codex session identity has no exact durable rebind authority")
    if metadata.get("managed_worktree_kind") is not None and (
        not isinstance(metadata.get("launch_worktree"), str)
        or not os.path.isabs(str(metadata["launch_worktree"]))
        or Path(str(metadata["launch_worktree"])).resolve(strict=False)
        != Path(working_directory).resolve(strict=False)
    ):
        raise RuntimeError("Codex session identity is outside its managed worktree")

    provider = provider_manager.get_provider(terminal_id)
    resolver = getattr(provider, "runtime_sidecar_resume_identity", None)
    if resolver is None:
        raise RuntimeError(f"Provider for terminal '{terminal_id}' cannot prove resume identity")
    try:
        verified = resolver(
            expected_identity=resume_identity,
            expected_rollout_path=transcript_path,
        )
    except CodexProviderError as exc:
        raise RuntimeError("Codex session identity does not own the foreground runtime") from exc
    if not isinstance(verified, str) or not hmac.compare_digest(verified, resume_identity):
        raise RuntimeError(f"Provider for terminal '{terminal_id}' has stale resume identity")

    pane_working_directory = tmux_client.get_pane_working_directory(
        str(metadata["tmux_session"]), str(metadata["tmux_window"])
    )
    if (
        not pane_working_directory
        or not os.path.isabs(pane_working_directory)
        or Path(pane_working_directory).resolve(strict=False)
        != Path(working_directory).resolve(strict=False)
    ):
        raise RuntimeError("Codex session identity working directory is stale")
    if not bind_terminal_provider_resume_identity(
        terminal_id,
        provider=ProviderType.CODEX.value,
        resume_identity=verified,
        runtime_generation=runtime_generation,
        require_existing_binding=exact_rebind_required,
    ):
        raise RuntimeError("Could not durably bind Codex session identity")
    bootstrap_turn_id = get_workflow_turn_provider_outcome_cursor_bootstrap(
        terminal_id, runtime_generation
    )
    if bootstrap_turn_id is not None:
        capture = getattr(provider, "capture_turn_outcome_cursor", None)
        cursor = capture(provider_session_id=verified) if capture is not None else None
        if (
            not isinstance(cursor, str)
            or not cursor
            or not bind_workflow_turn_provider_outcome_cursor(
                terminal_id, bootstrap_turn_id, cursor
            )
        ):
            # SessionStart is synchronous and precedes the first model
            # request. Failing this callback therefore stops work before a
            # policy outcome could occur without its exact event boundary.
            raise RuntimeError("Could not bind first-turn provider outcome boundary")
    return verified


def persist_provider_completed_response(
    terminal_id: str,
    *,
    provider_session_id: str,
    transcript_path: str,
    working_directory: str,
    runtime_generation: str,
    response: str,
) -> int:
    """Persist one Codex response at its synchronous provider Stop boundary.

    The callback is accepted only from the exact live runtime, provider root,
    transcript, and managed working directory already bound at SessionStart.
    Its file size is a monotonic per-session completion boundary; the response
    itself is bounded before entering durable UI state.
    """
    metadata = get_terminal_metadata(terminal_id)
    if (
        metadata is None
        or metadata.get("provider") != ProviderType.CODEX.value
        or metadata.get("runtime_lifecycle") != "running"
        or not isinstance(runtime_generation, str)
        or not hmac.compare_digest(
            str(metadata.get("runtime_generation") or ""), runtime_generation
        )
        or not hmac.compare_digest(
            str(metadata.get("provider_resume_identity") or ""), provider_session_id
        )
        or not hmac.compare_digest(
            str(metadata.get("provider_resume_runtime_generation") or ""),
            runtime_generation,
        )
        or not isinstance(response, str)
        or not response.strip()
        or not os.path.isabs(working_directory)
        or not os.path.isabs(transcript_path)
    ):
        raise RuntimeError("Codex completion callback is stale or malformed")
    if (
        not isinstance(metadata.get("launch_worktree"), str)
        or not os.path.isabs(str(metadata["launch_worktree"]))
        or Path(str(metadata["launch_worktree"])).resolve(strict=False)
        != Path(working_directory).resolve(strict=False)
    ):
        raise RuntimeError("Codex completion is outside its launch worktree")

    try:
        resolved_transcript = Path(transcript_path).resolve(strict=True)
    except (FileNotFoundError, OSError) as exc:
        raise RuntimeError("Codex completion transcript is unavailable") from exc
    provider = provider_manager.get_provider(terminal_id)
    resolver = getattr(provider, "runtime_sidecar_resume_identity", None)
    if resolver is None:
        raise RuntimeError(f"Provider for terminal '{terminal_id}' cannot prove completion")
    try:
        verified = resolver(
            expected_identity=provider_session_id,
            expected_rollout_path=resolved_transcript,
        )
    except CodexProviderError as exc:
        raise RuntimeError("Codex completion does not own the foreground runtime") from exc
    if not isinstance(verified, str) or not hmac.compare_digest(verified, provider_session_id):
        raise RuntimeError("Codex completion has stale provider identity")

    pane_working_directory = tmux_client.get_pane_working_directory(
        str(metadata["tmux_session"]), str(metadata["tmux_window"])
    )
    if (
        not pane_working_directory
        or not os.path.isabs(pane_working_directory)
        or Path(pane_working_directory).resolve(strict=False)
        != Path(working_directory).resolve(strict=False)
    ):
        raise RuntimeError("Codex completion working directory is stale")

    descriptor = -1
    try:
        descriptor = open_regular(resolved_transcript)
        source = os.fstat(descriptor)
        if not stat.S_ISREG(source.st_mode):
            raise RuntimeError("Codex completion transcript is not a regular file")
        completion_offset = source.st_size
    except OSError as exc:
        raise RuntimeError("Codex completion transcript is unavailable") from exc
    finally:
        if descriptor >= 0:
            os.close(descriptor)

    if not persist_terminal_provider_last_response(
        terminal_id,
        provider=ProviderType.CODEX.value,
        provider_session_id=verified,
        completion_offset=completion_offset,
        response=_bounded_response_suffix(response),
    ):
        raise RuntimeError("Could not durably persist Codex completion")
    return completion_offset


def verify_provider_runtime_sidecar_resume_identity(terminal_id: str, resume_identity: str) -> None:
    """Prove the persisted identity still belongs to the foreground runtime."""
    provider = provider_manager.get_provider(terminal_id)
    resolver = getattr(provider, "runtime_sidecar_resume_identity", None)
    if not resolver:
        raise RuntimeError(f"Provider for terminal '{terminal_id}' cannot prove resume identity")
    verified = resolver(expected_identity=resume_identity)
    if not isinstance(verified, str) or not hmac.compare_digest(verified, resume_identity):
        raise RuntimeError(f"Provider for terminal '{terminal_id}' has stale resume identity")


def request_provider_runtime_sidecar_reconnect(
    terminal_id: str,
    logical_turn_id: int,
    resume_identity: str,
    registry: PluginRegistry | None = None,
    *,
    claim_token: str | None = None,
    attempt_token: str | None = None,
    attempt_state: str | None = None,
    side_effect_guard: Callable[[], bool] = lambda: True,
) -> None:
    """Restart a stale MCP client while resuming the exact provider context."""
    provider = provider_manager.get_provider(terminal_id)
    reconnect = getattr(provider, "reconnect_runtime_sidecar", None)
    if reconnect:
        if claim_token is None or attempt_token is None or attempt_state is None:
            raise RuntimeError("exact provider reconnect requires a durable attempt")

        def mark_launch_dispatched() -> bool:
            if not side_effect_guard():
                return False
            return mark_workflow_provider_reconnect_launch_dispatched(
                terminal_id,
                logical_turn_id,
                claim_token,
                attempt_token,
            )

        reconnect(
            resume_identity,
            attempt_token=attempt_token,
            attempt_state=attempt_state,
            mark_launch_dispatched=mark_launch_dispatched,
            runtime_ready=lambda: get_workflow_provider_reconnect_runtime_ready(
                terminal_id, attempt_token
            ),
            record_output_boundary=lambda device, inode, offset: (
                record_workflow_provider_reconnect_output_boundary(
                    terminal_id,
                    attempt_token,
                    device,
                    inode,
                    offset,
                )
            ),
            side_effect_guard=side_effect_guard,
        )
        return
    reconnect_input = getattr(provider, "runtime_sidecar_reconnect_input", None)
    if not reconnect_input:
        raise RuntimeError(f"Provider for terminal '{terminal_id}' cannot reconnect its sidecar")
    if not side_effect_guard():
        raise RuntimeError("provider reconnect lost runtime-operation ownership")
    reconnect_kwargs: Dict[str, Any] = {}
    if claim_token is not None:
        reconnect_kwargs["runtime_operation_claim_token"] = claim_token
        reconnect_kwargs["runtime_operation_claim_kind"] = "reconnect"
    send_input(
        terminal_id,
        reconnect_input,
        registry=registry,
        sender_id="cao-workflow",
        orchestration_type=OrchestrationType.SEND_MESSAGE,
        logical_turn_id=logical_turn_id,
        **reconnect_kwargs,
    )


def _ready_for_provider_release(terminal_id: str, turn_id: int, provider: Any) -> bool:
    """Persist an exact provider rejection before unreceipted replay clears its cursor."""
    observation = get_workflow_provider_outcome_observation(terminal_id, include_claimed=True)
    if observation is None or observation["turn_id"] != turn_id:
        return True
    cursor = observation["cursor"]
    outcome = provider_turn_outcome(terminal_id, cursor, provider)
    if not isinstance(outcome, ProviderTurnOutcome) or not is_nonretryable_provider_outcome(
        outcome.code, outcome.detail_code
    ):
        return True
    # If an in-flight sender has yet to commit SENT and its Inbox delivery,
    # leave its exact lease in place. The next status observation can finalize
    # after the sender's CAS, never by taking ownership of that delivery.
    return observe_workflow_provider_outcome(
        terminal_id, turn_id, cursor, outcome.code, outcome.detail_code
    )


def get_terminal(terminal_id: str) -> Dict:
    """Get terminal data."""
    try:
        metadata = get_terminal_metadata(terminal_id)
        if not metadata:
            raise ValueError(f"Terminal '{terminal_id}' not found")
        # Snapshot ownership before the external provider observation.  A
        # successor may be admitted while status detection is in flight; only
        # this exact observed turn is eligible for release below.
        observed_execution_turn = get_provider_execution_turn(terminal_id)

        lifecycle = metadata.get("runtime_lifecycle")
        provider = None
        if lifecycle in {
            TerminalLifecycle.EXITED.value,
            TerminalLifecycle.RECOVERY_FENCED.value,
        }:
            status = TerminalStatus.COMPLETED.value
        elif lifecycle == TerminalLifecycle.RECOVERY_REQUIRED.value:
            # The provider runtime is gone and its old writer generation is
            # fenced. Keep the terminal observable without reconstructing a
            # provider object or pretending that execution remains resident.
            status = TerminalStatus.IDLE.value
        else:
            provider = provider_manager.get_provider(terminal_id)
            if provider is None:
                raise ValueError(f"Provider not found for terminal {terminal_id}")
            try:
                status = provider.get_status().value
            except Exception:
                reconciled = reconcile_terminal_runtime(terminal_id, provider)
                if reconciled is not True:
                    raise
                status = TerminalStatus.COMPLETED.value
            else:
                reconciled = reconcile_terminal_runtime(terminal_id, provider)
            if reconciled is True:
                lifecycle = TerminalLifecycle.EXITED.value
                status = TerminalStatus.COMPLETED.value
            else:
                refreshed = get_terminal_metadata(terminal_id)
                lifecycle = (refreshed or metadata).get("runtime_lifecycle") or "running"
            # A reconstructed provider can briefly project its resident Codex
            # session as Ready, or render an API error, before the exact
            # provider-native task emits task_complete. Preserve the execution
            # lease and capacity ownership until that stronger boundary says
            # the model turn settled. An unclassifiable bound runtime likewise
            # fails closed; a truly exited process was handled above.
            if lifecycle in {
                TerminalLifecycle.STARTING.value,
                TerminalLifecycle.RUNNING.value,
            } and (
                status == TerminalStatus.IDLE.value
                or (status == TerminalStatus.ERROR.value and observed_execution_turn is not None)
            ):
                provider_task_active = provider_turn_execution_active(terminal_id, provider)
                if provider_task_active is not False:
                    status = TerminalStatus.PROCESSING.value
        # Usage is a separate, best-effort observation that cannot affect this
        # response or provider lifecycle. Durable providers are sampled while
        # active; pane parsing remains a completion-only fallback.
        from cli_agent_orchestrator.services.usage_service import observe_provider_usage

        observe_provider_usage(
            metadata,
            provider,
            completed=status == TerminalStatus.COMPLETED.value,
        )
        if observed_execution_turn is not None and status in (
            TerminalStatus.IDLE.value,
            TerminalStatus.COMPLETED.value,
            TerminalStatus.WAITING_USER_ANSWER.value,
            TerminalStatus.ERROR.value,
        ):
            if (
                lifecycle == TerminalLifecycle.RUNNING.value
                and provider is not None
                and not _ready_for_provider_release(terminal_id, observed_execution_turn, provider)
            ):
                # An unresolved transport must not look like a generic error
                # to MCP while its sender is still committing delivery.
                status = TerminalStatus.PROCESSING.value
            elif release_provider_execution(terminal_id, observed_execution_turn):
                # Startup never replays a SENT envelope while its durable
                # execution lease survives. Only this exact settled-provider
                # observation may requeue it, and a concurrent receipt or
                # successor wins the database transaction instead.
                requeue_settled_unadmitted_workflow_turn(terminal_id, observed_execution_turn)
                _wake_queued_provider_execution()
        workflow = get_terminal_workflow_projection(terminal_id)
        execution = get_terminal_execution_projection(terminal_id)
        wait_reason = execution["wait_reason"]
        execution_state = (
            "recovery_fenced"
            if lifecycle == "recovery_fenced"
            else (
                "waiting_runtime_recovery"
                if lifecycle == "recovery_required"
                else (
                    "exited"
                    if lifecycle == "exited"
                    else (
                        "processing"
                        if status == TerminalStatus.PROCESSING.value or execution["active_turn"]
                        else (
                            "queued_provider_execution"
                            if wait_reason == "provider_capacity"
                            else (
                                "waiting_child_retirement"
                                if wait_reason == "child_retirement"
                                else (
                                    "waiting_resource_recovery"
                                    if wait_reason == "resource_health"
                                    else (
                                        "waiting_runtime_recovery"
                                        if wait_reason == "runtime_recovery"
                                        else (
                                            "waiting_workflow_continuation"
                                            if wait_reason == "workflow_continuation"
                                            else "ready"
                                        )
                                    )
                                )
                            )
                        )
                    )
                )
            )
        )

        return {
            "id": metadata["id"],
            "name": metadata["tmux_window"],
            "provider": metadata["provider"],
            "session_name": metadata["tmux_session"],
            "session_id": metadata.get("session_id") or f"legacy:{metadata['tmux_session']}",
            "agent_profile": metadata["agent_profile"],
            "model": (metadata.get("launch_snapshot") or {}).get("model"),
            "allowed_tools": metadata.get("allowed_tools"),
            "status": status,
            "execution_state": execution_state,
            "execution_wait_reason": wait_reason,
            "lifecycle": lifecycle,
            "workflow_state": workflow["state"],
            "workflow_status": workflow["workflow_status"],
            "workflow_reason": workflow.get("workflow_reason"),
            "queued_task_count": workflow.get("queued_task_count", 0),
            "workflow_recovery_pending": workflow.get("workflow_recovery_pending", False),
            "provider_outcome_code": workflow.get("provider_outcome_code"),
            "provider_outcome_detail": workflow.get("provider_outcome_detail"),
            "assignment_status": workflow["assignment_status"],
            "result_status": workflow["result_status"],
            "delivery_status": workflow["delivery_status"],
            "context_role": metadata.get("context_role"),
            "launch_worktree": metadata.get("launch_worktree"),
            "managed_worktree_kind": metadata.get("managed_worktree_kind"),
            "managed_worktree_commit": metadata.get("managed_worktree_commit"),
            "managed_worktree_branch": metadata.get("managed_worktree_branch"),
            "projectId": metadata.get("project_id"),
            "project_name": metadata.get("project_name"),
            "project_path": metadata.get("project_path"),
            "project_description": metadata.get("project_description"),
            "recovery_fenced_at": metadata.get("recovery_fenced_at"),
            "recovery_fenced_reason": metadata.get("recovery_fenced_reason"),
            "recovery_takeover_id": metadata.get("recovery_takeover_id"),
            "replaced_by_terminal_id": metadata.get("replaced_by_terminal_id"),
            "last_active": metadata["last_active"],
        }

    except Exception as e:
        logger.error(f"Failed to get terminal {terminal_id}: {e}")
        raise


def get_working_directory(terminal_id: str) -> Optional[str]:
    """Get the current working directory of a terminal's pane.

    Args:
        terminal_id: The terminal identifier

    Returns:
        Working directory path, or None if pane has no directory

    Raises:
        ValueError: If terminal not found
        Exception: If unable to query working directory
    """
    try:
        metadata = get_terminal_metadata(terminal_id)
        if not metadata:
            raise ValueError(f"Terminal '{terminal_id}' not found")

        working_dir = tmux_client.get_pane_working_directory(
            metadata["tmux_session"], metadata["tmux_window"]
        )
        return working_dir

    except Exception as e:
        logger.error(f"Failed to get working directory for terminal {terminal_id}: {e}")
        raise


def send_input(
    terminal_id: str,
    message: str,
    registry: PluginRegistry | None = None,
    sender_id: str | None = None,
    orchestration_type: OrchestrationType | None = None,
    logical_turn_id: int | None = None,
    runtime_operation_claim_token: str | None = None,
    runtime_operation_claim_kind: str | None = None,
    expected_review_revision: str | None = None,
    workflow_turn_claim_token: str | None = None,
    workflow_turn_claim_generation: int | None = None,
) -> bool:
    """Send input to terminal via tmux paste buffer.

    Uses bracketed paste mode (-p) to bypass TUI hotkey handling. The number
    of Enter keys sent after pasting is determined by the provider's
    ``paste_enter_count`` property (e.g., some TUIs need 2 Enters because
    bracketed paste triggers multi-line mode).
    """
    runtime_operation_token: str | None = None
    review_preparation_claim_acquired = False
    provider_execution_released = False
    try:
        metadata = get_terminal_metadata(terminal_id)
        if not metadata:
            raise ValueError(f"Terminal '{terminal_id}' not found")
        if metadata.get("runtime_lifecycle") in {
            "recovery_required",
            "exit_pending",
            "exited",
            "recovery_fenced",
        }:
            raise RuntimeError(f"Terminal '{terminal_id}' runtime is not writable")

        # Check how many Enter keys the provider needs after paste
        provider = provider_manager.get_provider(terminal_id)
        enter_count = provider.paste_enter_count if provider else 1

        execution_acquired = False
        transport_accepted = False
        if runtime_operation_claim_token is None and logical_turn_id is not None:
            preparation = claim_review_worktree_preparation(terminal_id, logical_turn_id)
            if preparation.get("required"):
                if not preparation.get("claimed"):
                    from cli_agent_orchestrator.services.operations_service import AdmissionDenied

                    raise AdmissionDenied(
                        str(
                            preparation.get(
                                "reason_code", "REVIEW_WORKTREE_PREPARATION_UNAVAILABLE"
                            )
                        ),
                        {},
                    )
                runtime_operation_claim_token = str(preparation["claim_token"])
                runtime_operation_claim_kind = "review_worktree_prepare"
                expected_review_revision = str(preparation["revision"])
                review_preparation_claim_acquired = True
                runtime_operation_token = runtime_operation_claim_token
                from cli_agent_orchestrator.services.managed_worktree_service import (
                    prepare_reviewer_worktree_revision,
                )

                prepare_reviewer_worktree_revision(metadata, expected_review_revision)
        if runtime_operation_claim_token is not None:
            if runtime_operation_claim_kind == "review_worktree_prepare":
                if (
                    logical_turn_id is None
                    or expected_review_revision is None
                    or not review_worktree_preparation_owned(
                        terminal_id,
                        logical_turn_id,
                        runtime_operation_claim_token,
                        expected_review_revision,
                    )
                ):
                    raise RuntimeError("review worktree preparation lost authority")
            elif runtime_operation_claim_kind == "reconnect":
                if not terminal_runtime_operation_owned(
                    terminal_id, runtime_operation_claim_token, "reconnect"
                ):
                    raise RuntimeError("provider reconnect lost runtime-operation ownership")
            else:
                raise RuntimeError("runtime-operation claim kind is invalid")
            runtime_operation_token = runtime_operation_claim_token
        if logical_turn_id is not None and runtime_operation_claim_kind != "reconnect":
            from cli_agent_orchestrator.services.operations_service import (
                acquire_provider_execution_slot,
            )

            acquire_provider_execution_slot(terminal_id, logical_turn_id)
            execution_acquired = True
        if runtime_operation_token is None:
            runtime_operation_token = acquire_terminal_runtime_transport(terminal_id)
        if runtime_operation_token is None:
            from cli_agent_orchestrator.services.operations_service import AdmissionDenied

            if execution_acquired and release_provider_execution(terminal_id, logical_turn_id):
                _wake_queued_provider_execution(registry)
            raise AdmissionDenied("TERMINAL_RUNTIME_OPERATION_BUSY", {})
        try:
            if expected_review_revision is not None:
                from cli_agent_orchestrator.services.managed_worktree_service import (
                    reviewer_worktree_matches_revision,
                )

                if not reviewer_worktree_matches_revision(metadata, expected_review_revision):
                    raise RuntimeError("review worktree revision changed before provider transport")
            if logical_turn_id is not None:
                cursor_requirement = getattr(provider, "turn_outcome_cursor_required", None)
                cursor_required = bool(cursor_requirement and cursor_requirement() is True)
                outcome_cursor = capture_provider_turn_outcome_cursor(terminal_id, provider)
                if cursor_required and outcome_cursor is None:
                    deferred_requirement = getattr(
                        provider, "defer_turn_outcome_cursor_to_session_start", None
                    )
                    runtime_generation = metadata.get("runtime_generation")
                    if (
                        not deferred_requirement
                        or deferred_requirement() is not True
                        or not isinstance(runtime_generation, str)
                        or not reserve_workflow_turn_provider_outcome_cursor_bootstrap(
                            terminal_id, logical_turn_id, runtime_generation
                        )
                    ):
                        raise RuntimeError("required provider outcome boundary is unavailable")
                if outcome_cursor is not None and not bind_workflow_turn_provider_outcome_cursor(
                    terminal_id, logical_turn_id, outcome_cursor
                ):
                    raise RuntimeError("provider outcome boundary lost workflow-turn ownership")

            def transport() -> None:
                if (
                    metadata.get("provider") == "claude_code"
                    and provider is not None
                    and provider.get_status() == TerminalStatus.WAITING_USER_ANSWER
                ):
                    raise RuntimeError(
                        "Resolve the Claude Code permission request in the live terminal first"
                    )
                tmux_client.send_keys(
                    metadata["tmux_session"],
                    metadata["tmux_window"],
                    message,
                    enter_count=enter_count,
                )

            if (
                logical_turn_id is not None
                and workflow_turn_claim_token is not None
                and workflow_turn_claim_generation is not None
            ):
                assert runtime_operation_token is not None
                with workflow_turn_transport_fence(
                    terminal_id,
                    logical_turn_id,
                    workflow_turn_claim_token,
                    workflow_turn_claim_generation,
                    runtime_operation_token,
                    runtime_operation_kind=runtime_operation_claim_kind or "transport",
                    expected_review_revision=expected_review_revision,
                ) as permitted:
                    if not permitted:
                        raise RuntimeError("workflow turn was fenced before provider transport")
                    transport()
            else:
                transport()
            transport_accepted = True
            if logical_turn_id is not None:
                # This relation-level receipt is deliberately adjacent to the
                # irreversible paste. Workflow ``sent`` remains the generic
                # transport receipt; managed attempts additionally expose the
                # delivery/admission distinction required by recovery.
                mark_managed_attempt_prompt_delivered(terminal_id, logical_turn_id)
        finally:
            receipted_execution = bool(
                logical_turn_id is not None
                and has_admitted_workflow_turn(terminal_id, logical_turn_id)
            )
            if execution_acquired and not transport_accepted and not receipted_execution:
                provider_execution_released = release_provider_execution(
                    terminal_id, logical_turn_id
                )

        # Notify the provider that external input was received.
        # This allows providers to adjust status
        # detection — specifically to stop reporting IDLE for the post-init
        # state and resume normal COMPLETED detection after a real task.
        if provider:
            try:
                provider.mark_input_received()
            except Exception:
                logger.warning(
                    "Provider input marker failed after accepted transport for %s",
                    terminal_id,
                    exc_info=True,
                )

        # The provider object is rebuilt after a service restart.  Retain the
        # direct-handoff submission boundary on its relation so Codex can
        # restore the narrow no-visible-user-row completion path.  This is a
        # no-op for ordinary input and for non-handoff relations.
        if orchestration_type == OrchestrationType.HANDOFF:
            try:
                mark_handoff_child_input_received(terminal_id)
            except Exception:
                logger.warning(
                    "Handoff input marker failed after accepted transport for %s",
                    terminal_id,
                    exc_info=True,
                )

        try:
            update_last_active(terminal_id)
        except Exception:
            logger.warning(
                "Last-active update failed after accepted transport for %s",
                terminal_id,
                exc_info=True,
            )
        logger.info(f"Sent input to terminal: {terminal_id}")
        if registry is not None and sender_id is not None and orchestration_type is not None:
            dispatch_plugin_event(
                registry,
                "post_send_message",
                PostSendMessageEvent(
                    session_id=metadata["tmux_session"],
                    sender=sender_id,
                    receiver=terminal_id,
                    message=message,
                    orchestration_type=orchestration_type,
                ),
            )
        return True

    except Exception as e:
        logger.error(f"Failed to send input to terminal {terminal_id}: {e}")
        raise
    finally:
        if review_preparation_claim_acquired and runtime_operation_claim_token is not None:
            if release_review_worktree_preparation(terminal_id, runtime_operation_claim_token):
                _wake_queued_provider_execution(registry)
        elif runtime_operation_token is not None and runtime_operation_claim_token is None:
            if (
                release_terminal_runtime_operation(terminal_id, runtime_operation_token)
                or provider_execution_released
            ):
                _wake_queued_provider_execution(registry)


def send_special_key(terminal_id: str, key: str) -> bool:
    """Send a tmux special key sequence (e.g., C-d, C-c) to terminal.

    Unlike send_input(), this sends the key as a tmux key name (not literal text)
    and does not append a carriage return. Used for control signals like Ctrl+D (EOF).

    Args:
        terminal_id: Target terminal identifier
        key: Tmux key name (e.g., "C-d", "C-c", "Escape")

    Returns:
        True if the key was sent successfully

    Raises:
        ValueError: If terminal not found
    """
    runtime_operation_token: str | None = None
    try:
        metadata = get_terminal_metadata(terminal_id)
        if not metadata:
            raise ValueError(f"Terminal '{terminal_id}' not found")
        if metadata.get("runtime_lifecycle") in {
            "recovery_required",
            "exit_pending",
            "exited",
            "recovery_fenced",
        }:
            raise RuntimeError(f"Terminal '{terminal_id}' runtime is not writable")

        runtime_operation_token = acquire_terminal_runtime_transport(terminal_id)
        if runtime_operation_token is None:
            from cli_agent_orchestrator.services.operations_service import AdmissionDenied

            raise AdmissionDenied("TERMINAL_RUNTIME_OPERATION_BUSY", {})

        tmux_client.send_special_key(metadata["tmux_session"], metadata["tmux_window"], key)

        update_last_active(terminal_id)
        logger.info(f"Sent special key '{key}' to terminal: {terminal_id}")
        return True

    except Exception as e:
        logger.error(f"Failed to send special key to terminal {terminal_id}: {e}")
        raise
    finally:
        if runtime_operation_token is not None:
            if release_terminal_runtime_operation(terminal_id, runtime_operation_token):
                _wake_queued_provider_execution()


def prepare_terminal_for_destruction(terminal_id: str) -> None:
    """Persist a child snapshot before any action that can destroy its pane.

    This deliberately raises on capture or persistence failure.  Callers must
    not signal/kill/delete the terminal after such a failure because the only
    recoverable partial evidence is still in the live pane.
    """
    if not terminal_requires_result_snapshot(terminal_id):
        return
    partial = get_output(terminal_id, OutputMode.LAST)
    if not persist_terminal_result_snapshot(terminal_id, partial):
        raise RuntimeError(f"Could not persist durable result snapshot for {terminal_id}")


def cleanup_managed_worktree(metadata: Dict, *, allow_dirty: bool = False) -> Dict[str, object]:
    """Remove a clean managed worktree or retain all authority fail-closed."""
    if not metadata.get("managed_worktree_kind"):
        return {"removed": False, "managed": False}
    from cli_agent_orchestrator.services.managed_worktree_service import (
        remove_managed_worktree,
    )

    cleanup = remove_managed_worktree(metadata, allow_dirty=allow_dirty)
    if not cleanup.get("removed"):
        raise ManagedWorktreeCleanupError(cleanup.get("reason_code", "MANAGED_WORKTREE_UNVERIFIED"))
    return cleanup


def validate_managed_worktree_cleanup(metadata: Dict) -> None:
    """Prove cleanup eligibility without mutating a worktree."""
    if not metadata.get("managed_worktree_kind"):
        return
    from cli_agent_orchestrator.services.managed_worktree_service import (
        managed_worktree_status,
    )

    status = managed_worktree_status(metadata)
    reason = None
    if not status.get("safe"):
        reason = status.get("reason_code", "MANAGED_WORKTREE_UNVERIFIED")
    elif not status.get("clean"):
        reason = "MANAGED_WORKTREE_DIRTY"
    elif status.get("kind") in {"task", "supervisor"} and status.get("branch") != status.get(
        "expected_branch"
    ):
        reason = "WRITABLE_WORKTREE_AUTHORITY_CHANGED"
    elif status.get("kind") == "reviewer" and (
        status.get("branch") is not None or status.get("commit") != status.get("expected_commit")
    ):
        reason = "REVIEW_WORKTREE_AUTHORITY_CHANGED"
    if reason:
        raise ManagedWorktreeCleanupError(reason)


def _validate_exit_provider(metadata: Dict, provider) -> None:
    """Prove that the provider adapter owns the durable terminal target."""
    expected = {
        "terminal_id": metadata["id"],
        "session_name": metadata["tmux_session"],
        "window_name": metadata["tmux_window"],
    }
    mismatches = [
        name for name, value in expected.items() if getattr(provider, name, None) != value
    ]
    provider_type = metadata.get("provider")
    expected_class = (
        _PROVIDER_CLASS_NAMES.get(provider_type) if isinstance(provider_type, str) else None
    )
    provider_module = type(provider).__module__
    if (
        expected_class
        and provider_module.startswith("cli_agent_orchestrator.providers.")
        and (
            type(provider).__name__ != expected_class
            or (
                expected_class == "DeepSeekProvider"
                and getattr(provider, "adapter_id", None) != provider_type
            )
        )
    ):
        mismatches.append("provider")
    if mismatches:
        raise ExitAuthorityError(
            "EXIT_PROVIDER_AUTHORITY_STALE",
            "Provider authority does not match the durable terminal "
            f"({', '.join(sorted(set(mismatches)))})",
        )


def _already_exited_result(terminal_id: str, message: str) -> ExitTerminalResult:
    """Reconcile positive death and report that no exit command was delivered.

    A recovery-fenced predecessor is already terminalized but deliberately
    retains its distinct durable lifecycle for audit and writer fencing. Exit
    retries therefore succeed without converting that evidence to ``exited``.
    """
    metadata = get_terminal_metadata(terminal_id)
    lifecycle = (metadata or {}).get("runtime_lifecycle")
    terminalized = {
        TerminalLifecycle.EXITED.value,
        TerminalLifecycle.RECOVERY_FENCED.value,
    }
    if metadata and lifecycle not in terminalized:
        if reconcile_terminal_runtime(terminal_id) is not True:
            raise ExitAuthorityError(
                "EXIT_DEATH_RECONCILIATION_FAILED",
                "Provider death was observed but durable exit reconciliation failed",
            )
        lifecycle = TerminalLifecycle.EXITED.value
    return ExitTerminalResult(
        success=True,
        lifecycle=lifecycle or TerminalLifecycle.EXITED.value,
        outcome="already_exited",
        message=message,
        command_delivered=False,
    )


def exit_terminal(
    terminal_id: str, *, handoff_message_id: Optional[int] = None
) -> ExitTerminalResult:
    """Deliver one provider exit command only under exact live-pane authority."""
    metadata = get_terminal_metadata(terminal_id)
    if not metadata:
        raise ValueError(f"Terminal '{terminal_id}' not found")
    if handoff_message_id is not None and metadata.get("runtime_lifecycle") not in {
        "running",
        "exit_pending",
        "exited",
    }:
        raise ExitAuthorityError(
            "EXIT_TERMINAL_AUTHORITY_STALE",
            "Automatic handoff cleanup cannot abandon a recovery runtime",
        )
    if metadata.get("runtime_lifecycle") == TerminalLifecycle.RECOVERY_REQUIRED.value:
        outcome, _cancelled_workflow_ids = abandon_terminal_runtime_recovery(terminal_id)
        if outcome == "busy":
            raise ExitAuthorityError(
                "EXIT_RUNTIME_OPERATION_BUSY",
                "Owner-authorized recovery takeover is in progress; retry exit safely",
                inventory_uncertain=True,
            )
        if outcome not in {"exited"}:
            raise ExitAuthorityError(
                "EXIT_TERMINAL_AUTHORITY_STALE",
                "Recovery authority changed before graceful exit could converge",
                inventory_uncertain=True,
            )
        provider_manager.cleanup_provider(terminal_id)
        refreshed = get_terminal_metadata(terminal_id) or metadata
        _retire_exited_terminal_runtime(refreshed)
        _wake_queued_provider_execution()
        return ExitTerminalResult(
            success=True,
            lifecycle=TerminalLifecycle.EXITED.value,
            outcome="already_exited",
            message="Recovery was not requested; the absent runtime is now exited",
            command_delivered=False,
        )
    if metadata.get("runtime_lifecycle") in {
        TerminalLifecycle.EXITED.value,
        TerminalLifecycle.RECOVERY_FENCED.value,
    }:
        return _already_exited_result(terminal_id, "Terminal was already exited; no command sent")
    provider = provider_manager.get_provider(terminal_id)
    if provider is None:
        reconciled = reconcile_terminal_runtime(terminal_id)
        if reconciled is True:
            return _already_exited_result(
                terminal_id,
                "Provider runtime was already absent and was reconciled; no command sent",
            )
        raise ExitAuthorityError(
            "EXIT_PROVIDER_AUTHORITY_UNAVAILABLE",
            "Provider authority is unavailable for a runtime that is not proven exited",
            inventory_uncertain=reconciled is None,
        )
    _validate_exit_provider(metadata, provider)

    try:
        if provider.is_process_alive() is False:
            reconciled = reconcile_terminal_runtime(terminal_id, provider)
            if reconciled is True:
                return ExitTerminalResult(
                    success=True,
                    lifecycle=TerminalLifecycle.EXITED.value,
                    outcome="already_exited",
                    message="Provider was already dead and was reconciled; no command sent",
                    command_delivered=False,
                )
    except Exception as exc:
        if isinstance(exc, ExitAuthorityError):
            raise
        # Provider liveness is supplementary. Exact tmux inventory below is
        # still allowed to establish live delivery authority.
        pass

    target: RuntimePaneTarget | PaneDeliveryTarget | None
    if metadata.get("runtime_lifecycle") == TerminalLifecycle.EXIT_PENDING.value:
        target = None
    else:
        try:
            if handoff_message_id is not None:
                target = tmux_client.exact_runtime_target(
                    metadata["tmux_session"], metadata["tmux_window"]
                )
                if not matches_runtime_target(metadata, target):
                    raise ExitAuthorityError(
                        "EXIT_TERMINAL_AUTHORITY_STALE",
                        "The live pane no longer belongs to the completed handoff",
                    )
            else:
                target = tmux_client.exact_pane_target(
                    metadata["tmux_session"], metadata["tmux_window"]
                )
        except PaneTargetError as exc:
            if exc.reason_code in _POSITIVE_RUNTIME_ABSENCE_REASONS:
                if reconcile_terminal_runtime(terminal_id, provider) is True:
                    return _already_exited_result(
                        terminal_id,
                        "Provider runtime was already absent and was reconciled; no command sent",
                    )
                raise ExitAuthorityError(
                    "EXIT_DEATH_RECONCILIATION_FAILED",
                    "Runtime absence was observed but durable exit reconciliation did not converge",
                    inventory_uncertain=True,
                ) from exc
            raise ExitAuthorityError(
                exc.reason_code,
                str(exc),
                inventory_uncertain=exc.reason_code == "EXIT_INVENTORY_UNCERTAIN",
            ) from exc
        if target.current_command in SHELL_COMMANDS:
            current = get_terminal_metadata(terminal_id)
            if (
                handoff_message_id is not None
                or not current
                or current.get("runtime_operation_kind") != "reconnect"
            ):
                raise ExitAuthorityError(
                    "EXIT_PROVIDER_NOT_LIVE",
                    "The exact pane is at a shell, not a live provider process",
                )
            # A crashed reconnect may have durably exited the provider before
            # its lease expired. Retirement first competes for the same
            # terminal operation; if it wins, the shell is positive death
            # evidence and the stale reconnect token can never relaunch.
            prepare_terminal_for_destruction(terminal_id)
            shell_gap_claim = claim_terminal_runtime_exit(terminal_id)
            if shell_gap_claim == "busy":
                raise ExitAuthorityError(
                    "EXIT_RUNTIME_OPERATION_BUSY",
                    "Terminal recovery is in progress; retry exit safely",
                    inventory_uncertain=True,
                )
            if shell_gap_claim == "exited":
                return _already_exited_result(
                    terminal_id, "Terminal exited before command delivery; no command sent"
                )
            if shell_gap_claim == "dispatch":
                cancel_child_assignments_for_terminal(terminal_id)
                cancel_workflows_for_terminal(terminal_id)
                _wake_queued_provider_execution()
                if reconcile_terminal_runtime(terminal_id, provider) is True:
                    return ExitTerminalResult(
                        success=True,
                        lifecycle=TerminalLifecycle.EXITED.value,
                        outcome="already_exited",
                        message="Reconnect shell gap retired safely; no command sent",
                        command_delivered=False,
                    )
            raise ExitAuthorityError(
                "EXIT_DEATH_RECONCILIATION_FAILED",
                "Reconnect shell gap could not be reconciled safely",
                inventory_uncertain=True,
            )

        # Fence a stale provider/window observation before the irreversible
        # exactly-once claim. Terminal target fields are durable authority.
        current = get_terminal_metadata(terminal_id)
        authority_fields = ("id", "tmux_session", "tmux_window", "provider")
        if not current or any(current.get(key) != metadata.get(key) for key in authority_fields):
            raise ExitAuthorityError(
                "EXIT_TERMINAL_AUTHORITY_STALE",
                "Terminal authority changed while resolving its live pane",
            )
        if current.get("runtime_lifecycle") == TerminalLifecycle.EXITED.value:
            return _already_exited_result(
                terminal_id, "Terminal exited before command delivery; no command sent"
            )
        if handoff_message_id is not None:
            validate_managed_worktree_cleanup(current)
        else:
            prepare_terminal_for_destruction(terminal_id)

    claim = (
        claim_terminal_runtime_exit(
            terminal_id, handoff_message_id=handoff_message_id, expected_runtime_authority=metadata
        )
        if handoff_message_id is not None
        else claim_terminal_runtime_exit(terminal_id)
    )
    if claim == "missing":
        raise ValueError(f"Terminal '{terminal_id}' not found")
    if claim == "exited":
        return _already_exited_result(
            terminal_id, "Terminal exited before command delivery; no command sent"
        )
    if claim == "busy":
        raise ExitAuthorityError(
            "EXIT_RUNTIME_OPERATION_BUSY",
            "Terminal recovery or input transport is in progress; retry exit safely",
            inventory_uncertain=True,
        )
    command_delivered = False
    if claim == "dispatch":
        if target is None:
            raise ExitAuthorityError(
                "EXIT_INVENTORY_UNCERTAIN",
                "Exit dispatch was claimed without an exact live pane",
                inventory_uncertain=True,
            )
        cancel_child_assignments_for_terminal(terminal_id)
        cancel_workflows_for_terminal(terminal_id)
        _wake_queued_provider_execution()
        exit_command = provider.exit_cli()
        if exit_command.startswith(("C-", "M-")):
            tmux_client.send_special_key(
                metadata["tmux_session"],
                metadata["tmux_window"],
                exit_command,
                pane_id=target.pane_id,
            )
        else:
            # Exit commands are one-shot control input, not ordinary provider
            # messages.  In particular Codex's normal bracketed-paste path may
            # use two Enters; a slash exit needs exactly one effective submit.
            tmux_client.send_keys(
                metadata["tmux_session"],
                metadata["tmux_window"],
                exit_command,
                enter_count=1,
                pane_id=target.pane_id,
            )
        command_delivered = True
    deadline = time.monotonic() + EXIT_CONFIRMATION_TIMEOUT_SECONDS
    while True:
        try:
            provider.get_status()
        except Exception:
            # Status parsing is not death evidence.  The independent process
            # and tmux observations below may still positively settle exit.
            pass
        reconciled = reconcile_terminal_runtime(terminal_id, provider)
        if reconciled is True:
            return ExitTerminalResult(
                success=True,
                lifecycle=TerminalLifecycle.EXITED.value,
                outcome="command_delivered" if command_delivered else "already_exited",
                message=(
                    "Exit command delivered and provider exit confirmed"
                    if command_delivered
                    else "A prior exit request completed; no command was redelivered"
                ),
                command_delivered=command_delivered,
            )
        if time.monotonic() >= deadline:
            return ExitTerminalResult(
                success=False,
                lifecycle=TerminalLifecycle.EXIT_PENDING.value,
                outcome="exit_pending",
                message=(
                    "Exit command was delivered, but provider exit is not yet confirmed; "
                    "ownership and capacity remain reserved"
                    if command_delivered
                    else "A prior exit request is still pending; no command was redelivered"
                ),
                command_delivered=command_delivered,
            )
        time.sleep(EXIT_CONFIRMATION_POLL_SECONDS)


def _get_compressed_output_chunk(
    terminal_id: str,
    descriptor: int,
    source: os.stat_result,
    cursor: str | None,
) -> TerminalOutputChunk:
    decoded_cursor = _decode_output_cursor(cursor) if cursor is not None else None
    if decoded_cursor is not None and decoded_cursor[:2] != (source.st_dev, source.st_ino):
        raise TerminalOutputCursorError(
            "Output source changed after the viewer opened", "OUTPUT_CURSOR_STALE"
        )
    try:
        index = open_compressed_output_index(TERMINAL_LOG_DIR, terminal_id, descriptor, source)
    except OSError as exc:
        raise TerminalOutputUnavailable(
            "Compressed terminal output has no bounded pagination index"
        ) from exc
    try:
        if cursor is None:
            snapshot_size = index.raw_size
            before_offset = snapshot_size
            expected_end_state = None
        else:
            assert decoded_cursor is not None
            device, inode, snapshot_size, before_offset, expected_end_state = decoded_cursor
            if (device, inode) != (source.st_dev, source.st_ino) or snapshot_size != index.raw_size:
                raise TerminalOutputCursorError(
                    "Output source changed after the viewer opened", "OUTPUT_CURSOR_STALE"
                )
        start_offset, payload = _bounded_index_suffix_bytes(
            index,
            before_offset=before_offset,
            maximum_bytes=OUTPUT_CHUNK_MAX_BYTES,
        )
        payload_text = payload.decode("utf-8", errors="replace")
        line_isolated = _indexed_output_range_is_line_isolated(
            index,
            start_offset=start_offset,
            end_offset=before_offset,
            snapshot_size=snapshot_size,
        )
        if has_screen_semantics(payload_text):
            prefix_context, prefix_truncated = _bounded_index_render_context(
                index, start_offset=start_offset
            )
            render_result = _render_progressive_terminal_page(
                payload,
                prefix_context=prefix_context,
                prefix_truncated=prefix_truncated,
                expected_end_state=expected_end_state,
                line_isolated=line_isolated,
            )
            rendered = render_result.output
            start_render_state = render_result.state_at_emit
        elif snapshot_size <= OUTPUT_CHUNK_MAX_BYTES or line_isolated:
            rendered = _sanitize_human_terminal_output(payload_text)
            start_render_state = _TerminalRenderState.NORMAL
        else:
            prefix_context, prefix_truncated = _bounded_index_render_context(
                index, start_offset=start_offset
            )
            render_result = _render_progressive_terminal_page(
                payload,
                prefix_context=prefix_context,
                prefix_truncated=prefix_truncated,
                expected_end_state=expected_end_state,
                line_isolated=line_isolated,
            )
            rendered = render_result.output
            start_render_state = render_result.state_at_emit
        has_older = start_offset > 0
        next_cursor = (
            _encode_output_cursor(
                device=source.st_dev,
                inode=source.st_ino,
                snapshot_size=snapshot_size,
                before_offset=start_offset,
                render_state=start_render_state,
            )
            if has_older
            else None
        )
        return TerminalOutputChunk(
            output=rendered,
            cursor=next_cursor,
            has_older=has_older,
            start_offset=start_offset,
            end_offset=before_offset,
            snapshot_size=snapshot_size,
        )
    finally:
        index.close()


def get_output_chunk(terminal_id: str, cursor: str | None = None) -> TerminalOutputChunk:
    """Return one newest-first, bounded chunk from durable terminal history.

    Cursors bind pagination to the already-opened file identity and its size at
    first access. Appends therefore do not move an in-progress reader, while a
    replacement or truncation fails closed instead of mixing histories.
    """
    metadata = get_terminal_metadata(terminal_id)
    if not metadata:
        raise ValueError(f"Terminal '{terminal_id}' not found")

    descriptor, source, compressed = _open_durable_output(terminal_id)
    try:
        if compressed:
            return _get_compressed_output_chunk(terminal_id, descriptor, source, cursor)

        if cursor is None:
            snapshot_size = source.st_size
            before_offset = snapshot_size
            expected_end_state = None
        else:
            device, inode, snapshot_size, before_offset, expected_end_state = _decode_output_cursor(
                cursor
            )
            if (device, inode) != (source.st_dev, source.st_ino) or source.st_size < snapshot_size:
                raise TerminalOutputCursorError(
                    "Output source changed after the viewer opened", "OUTPUT_CURSOR_STALE"
                )

        start_offset, payload = _bounded_suffix_bytes(
            descriptor,
            before_offset=before_offset,
            maximum_bytes=OUTPUT_CHUNK_MAX_BYTES,
        )
        # A complete or line-isolated source needs no parser look-behind. Hard
        # long-line page edges receive one bounded page of context so printable
        # CSI/OSC/DCS parameters do not leak after their control bytes.
        line_isolated = _output_range_is_line_isolated(
            descriptor,
            start_offset=start_offset,
            end_offset=before_offset,
            snapshot_size=snapshot_size,
        )
        payload_text = payload.decode("utf-8", errors="replace")
        semantic_controls = has_screen_semantics(payload_text)
        if semantic_controls:
            prefix_context, prefix_truncated = _bounded_output_render_context(
                descriptor,
                start_offset=start_offset,
            )
            render_result = _render_progressive_terminal_page(
                payload,
                prefix_context=prefix_context,
                prefix_truncated=prefix_truncated,
                expected_end_state=expected_end_state,
                line_isolated=line_isolated,
            )
            rendered = render_result.output
            start_render_state = render_result.state_at_emit
        elif snapshot_size <= OUTPUT_CHUNK_MAX_BYTES or line_isolated:
            rendered = _sanitize_human_terminal_output(payload_text)
            start_render_state = _TerminalRenderState.NORMAL
        else:
            prefix_context, prefix_truncated = _bounded_output_render_context(
                descriptor,
                start_offset=start_offset,
            )
            render_result = _render_progressive_terminal_page(
                payload,
                prefix_context=prefix_context,
                prefix_truncated=prefix_truncated,
                expected_end_state=expected_end_state,
                line_isolated=line_isolated,
            )
            rendered = render_result.output
            start_render_state = render_result.state_at_emit
        has_older = start_offset > 0
        next_cursor = (
            _encode_output_cursor(
                device=source.st_dev,
                inode=source.st_ino,
                snapshot_size=snapshot_size,
                before_offset=start_offset,
                render_state=start_render_state,
            )
            if has_older
            else None
        )
        return TerminalOutputChunk(
            output=rendered,
            cursor=next_cursor,
            has_older=has_older,
            start_offset=start_offset,
            end_offset=before_offset,
            snapshot_size=snapshot_size,
        )
    finally:
        os.close(descriptor)


def _get_last_output(terminal_id: str) -> str:
    provider = None
    metadata = get_terminal_metadata(terminal_id)
    exact_native_identity = bool(
        metadata
        and metadata.get("provider") == "codex"
        and isinstance(metadata.get("provider_resume_identity"), str)
    )
    authoritative_native_response = exact_native_identity
    try:
        provider = provider_manager.get_provider(terminal_id)
        native_authority = getattr(provider, "durable_last_response_is_authoritative", None)
        if callable(native_authority) and exact_native_identity:
            authoritative_native_response = native_authority() is True
        durable_response = provider.get_durable_last_response() if provider is not None else None
        if isinstance(durable_response, str) and durable_response.strip():
            rendered = _sanitize_human_terminal_output(durable_response)
            return _bounded_text_suffix(rendered, LAST_OUTPUT_RESPONSE_MAX_BYTES)
    except Exception as exc:
        logger.debug("Provider-native last response unavailable for %s: %s", terminal_id, exc)
    if authoritative_native_response:
        # An exact provider session may have an older cached completion beyond
        # the bounded suffix, but its absence is never permission to expose a
        # newer in-progress terminal tail as a completed response.
        return ""

    descriptor, source, compressed = _open_durable_output(terminal_id)
    try:
        if compressed:
            try:
                index = open_compressed_output_index(
                    TERMINAL_LOG_DIR, terminal_id, descriptor, source
                )
            except OSError as exc:
                raise TerminalOutputUnavailable(
                    "Compressed terminal output has no bounded pagination index"
                ) from exc
            try:
                _, payload = _bounded_index_suffix_bytes(
                    index,
                    before_offset=index.raw_size,
                    maximum_bytes=LAST_OUTPUT_READ_MAX_BYTES,
                )
            finally:
                index.close()
        else:
            _, payload = _bounded_suffix_bytes(
                descriptor,
                before_offset=source.st_size,
                maximum_bytes=LAST_OUTPUT_READ_MAX_BYTES,
            )
    finally:
        os.close(descriptor)

    raw_tail = payload.decode("utf-8", errors="replace")
    if not raw_tail:
        return ""
    extracted: str | None = None
    try:
        if provider is not None:
            extracted = provider.extract_last_message_from_script(raw_tail)
    except Exception as exc:
        logger.debug("Bounded last-response extraction failed for %s: %s", terminal_id, exc)
    rendered = _sanitize_human_terminal_output(extracted if extracted is not None else raw_tail)
    return _bounded_text_suffix(rendered, LAST_OUTPUT_RESPONSE_MAX_BYTES)


def get_output(terminal_id: str, mode: OutputMode = OutputMode.FULL) -> str:
    """Return bounded terminal output for compatibility callers.

    ``FULL`` now means the newest progressive chunk; the HTTP API exposes its
    opaque cursor. ``LAST`` reads only a fixed-size durable tail before provider
    extraction and caps the returned response independently.
    """
    try:
        metadata = get_terminal_metadata(terminal_id)
        if not metadata:
            raise ValueError(f"Terminal '{terminal_id}' not found")
        if mode == OutputMode.FULL:
            return get_output_chunk(terminal_id).output
        if mode == OutputMode.LAST:
            return _get_last_output(terminal_id)
        raise ValueError(f"Unsupported output mode: {mode}")
    except Exception as exc:
        logger.error("Failed to get output from terminal %s: %s", terminal_id, exc)
        raise


_TERMINAL_DELETION_IDENTITY_FIELDS = (
    "session_id",
    "tmux_session",
    "tmux_window",
    "launch_worktree",
    "write_enabled",
    "managed_worktree_kind",
    "managed_worktree_source",
    "managed_worktree_branch",
    "managed_worktree_commit",
    "managed_worktree_origin_terminal_id",
    "writable_work_context_id",
    "writer_authority_generation",
    "runtime_pane_id",
    "runtime_pane_pid",
    "runtime_generation",
    "runtime_generation_origin",
    "runtime_process_start_ticks",
)


def _terminal_deletion_identity(metadata: Dict) -> Dict[str, object]:
    return {field: metadata.get(field) for field in _TERMINAL_DELETION_IDENTITY_FIELDS}


def delete_terminal(terminal_id: str, registry: PluginRegistry | None = None) -> bool:
    """Delete only one durably exited terminal under exact runtime authority."""
    try:
        from cli_agent_orchestrator.services.operations_service import (
            context_lifecycle_fence,
        )

        with context_lifecycle_fence():
            metadata = get_terminal_metadata(terminal_id)
            if not metadata:
                if terminal_deletion_receipt_exists(terminal_id):
                    return True
                raise ValueError(f"Terminal '{terminal_id}' not found")

            lifecycle = metadata.get("runtime_lifecycle")
            if lifecycle != TerminalLifecycle.EXITED.value:
                reason_code = (
                    "TERMINAL_RECOVERY_EVIDENCE_PROTECTED"
                    if lifecycle == TerminalLifecycle.RECOVERY_FENCED.value
                    else (
                        "TERMINAL_EXIT_PENDING"
                        if lifecycle == TerminalLifecycle.EXIT_PENDING.value
                        else "TERMINAL_RUNTIME_ACTIVE"
                    )
                )
                message = (
                    "Recovery-fenced terminal history is protected as takeover evidence"
                    if lifecycle == TerminalLifecycle.RECOVERY_FENCED.value
                    else "Terminal runtime is not durably exited; use graceful exit and wait for "
                    "positive provider death before deleting history"
                )
                raise TerminalDeletionError(
                    reason_code,
                    message,
                )

            # Worktree authority and any required child-result snapshot are
            # read-only preconditions. Never retire a pane until both pass.
            try:
                validate_managed_worktree_cleanup(metadata)
            except ManagedWorktreeCleanupError as exc:
                raise TerminalDeletionError(
                    "TERMINAL_WORKTREE_PROTECTED",
                    "The exited terminal still owns a managed worktree that ThreadCells "
                    f"must retain ({exc.reason_code})",
                ) from exc
            prepare_terminal_for_destruction(terminal_id)

            retirement = retire_exited_terminal_runtime(terminal_id)
            if retirement is not True:
                raise TerminalDeletionError(
                    (
                        "TERMINAL_DEATH_UNCONFIRMED"
                        if retirement is False
                        else "TERMINAL_RUNTIME_AUTHORITY_UNCERTAIN"
                    ),
                    (
                        "The exact exited terminal pane could not be retired; metadata remains "
                        "protected"
                        if retirement is False
                        else "Exact terminal runtime identity could not be established; metadata "
                        "remains protected"
                    ),
                    inventory_uncertain=retirement is None,
                )

            current = get_terminal_metadata(terminal_id)
            if (
                not current
                or current.get("runtime_lifecycle") != TerminalLifecycle.EXITED.value
                or _terminal_deletion_identity(current) != _terminal_deletion_identity(metadata)
            ):
                raise TerminalDeletionError(
                    "TERMINAL_IDENTITY_CHANGED",
                    "Terminal identity changed during deletion; retry after reconciliation",
                    inventory_uncertain=True,
                )

            # Re-running the exited transition is intentional: it clears any
            # legacy stale writer/provider leases only after exact death proof.
            if not mark_terminal_runtime_exited(terminal_id):
                raise TerminalDeletionError(
                    "TERMINAL_IDENTITY_CHANGED",
                    "Terminal metadata changed during deletion; retry after reconciliation",
                    inventory_uncertain=True,
                )
            cancel_child_assignments_for_terminal(terminal_id)
            cancel_workflows_for_terminal(terminal_id)
            _wake_queued_provider_execution(registry)
            try:
                provider_manager.cleanup_provider(terminal_id)
            except Exception:
                logger.warning("Provider cleanup failed for exited terminal %s", terminal_id)
            try:
                workspace_cleanup = cleanup_managed_worktree(metadata)
            except ManagedWorktreeCleanupError as exc:
                raise TerminalDeletionError(
                    "TERMINAL_WORKTREE_PROTECTED",
                    "The exited terminal's managed worktree changed during deletion and "
                    f"was retained ({exc.reason_code})",
                ) from exc
            try:
                deletion = db_delete_exited_terminal(
                    terminal_id,
                    expected_identity=_terminal_deletion_identity(metadata),
                    workspace_cleanup_authority=(
                        {
                            "version": 1,
                            "managed": True,
                            "kind": metadata.get("managed_worktree_kind"),
                            "source": metadata.get("managed_worktree_source"),
                            "path": metadata.get("launch_worktree"),
                            "branch": metadata.get("managed_worktree_branch"),
                            "branch_object_id": (
                                workspace_cleanup.get("commit")
                                if metadata.get("managed_worktree_branch") is not None
                                else None
                            ),
                            "identity": (
                                metadata.get("writable_work_context_id")
                                or metadata.get("managed_worktree_origin_terminal_id")
                                or metadata.get("id")
                            ),
                            "path_absent": bool(workspace_cleanup.get("removed")),
                            "git_unregistered": bool(workspace_cleanup.get("removed")),
                        }
                        if metadata.get("managed_worktree_kind")
                        else None
                    ),
                )
            except AmbiguousTerminalIdentity as exc:
                raise TerminalDeletionError(
                    "TERMINAL_IDENTITY_CHANGED",
                    "Terminal identity changed during deletion; retry after reconciliation",
                    inventory_uncertain=True,
                ) from exc
            if deletion["missing"]:
                raise TerminalDeletionError(
                    "TERMINAL_IDENTITY_CHANGED",
                    "Terminal metadata disappeared during deletion; retry after reconciliation",
                    inventory_uncertain=True,
                )

        deleted = bool(deletion["deleted"])
        logger.info(
            "Deleted terminal: %s (already_deleted=%s)",
            terminal_id,
            deletion["already_deleted"],
        )
        if deleted:
            dispatch_plugin_event(
                registry,
                "post_kill_terminal",
                PostKillTerminalEvent(
                    session_id=metadata["tmux_session"],
                    terminal_id=terminal_id,
                    agent_name=metadata.get("agent_profile"),
                ),
            )
        return True

    except Exception as e:
        logger.error(f"Failed to delete terminal {terminal_id}: {e}")
        raise
