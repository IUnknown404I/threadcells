"""CLI Agent Orchestrator MCP Server implementation."""

import asyncio
import hashlib
import logging
import os
import re
import time
from pathlib import Path
from typing import Annotated, Any, Dict, Mapping, Optional, Tuple, TypedDict
from urllib.parse import quote

import mcp.types as mcp_types
import requests

# Embedded Python has no guarantee of a populated Windows shell profile.
# Keep FastMCP caches out of the repository (and disable update lookups).
if os.name == "nt":
    state_root = Path(
        os.environ.get("CAO_HOME_DIR", str(Path.home() / ".aws" / "cli-agent-orchestrator"))
    )
    os.environ["FASTMCP_HOME"] = str((state_root / "runtime" / "fastmcp").resolve())
    os.environ["FASTMCP_CHECK_FOR_UPDATES"] = "off"

from fastmcp import FastMCP
from fastmcp.server.middleware import CallNext, Middleware, MiddlewareContext
from pydantic import Field

from cli_agent_orchestrator.clients.database import (
    PROVIDER_CONTENT_UNAVAILABLE,
    PROVIDER_MODEL_UNAVAILABLE,
    ActiveChildCompletionBarrier,
    acknowledge_child_assignment_result_outcome,
    acknowledge_handoff_child_result_direct,
    bind_child_assignment_input_turn,
    cancel_child_assignment_attempt,
    cancel_child_assignments_for_terminal,
    cancel_reserved_completed_assigned_child_retirement_exit,
    claim_completed_assigned_child_retirement,
    claim_completed_handoff_child_retirement,
    claim_handoff_child_result_direct,
    claim_or_resume_workflow_turn_receipt,
    claim_staged_handoff_result_direct,
    claim_workflow_effect,
    complete_assigned_child_retirement,
    complete_child_retirement,
    create_assigned_child_completion_result_message,
    describe_child_assignment_acknowledgement,
    describe_workflow_effect_rejection,
    finish_workflow_effect,
    get_acknowledged_handoff_child_result_direct,
    get_assigned_child_retirement_cleanup_intent,
    get_child_assignment_request_authority,
    get_child_retirement_cleanup_intent,
    get_claimed_handoff_child_result_direct,
    get_delegation_result,
    get_delegation_result_for_assignment,
    get_handoff_parent_terminal_id,
    get_managed_attempt_lifecycle,
    get_parent_completion_barrier,
    get_terminal_metadata,
    get_workflow_effect_state,
    get_workflow_input_binding_delivery,
    get_workflow_provider_outcome,
    get_workflow_status,
    has_admitted_workflow_turn,
    is_delegated_child_terminal,
    is_managed_structured_handoff_child,
    is_nonretryable_provider_outcome,
    issue_workflow_input_binding,
    managed_attempt_fence_caller_is_authorized,
    managed_attempt_fence_identity_matches,
    managed_final_problem,
    managed_handoff_retirement_required,
    parse_v1_result_capture,
    record_workflow_provider_reconnect_runtime_ready,
    register_child_assignment,
    register_handoff_child,
    release_completed_assigned_child_retirement,
    release_provider_execution,
    reserve_completed_assigned_child_retirement_exit,
    revalidate_completed_assigned_child_retirement,
    revalidate_historical_assigned_child_retirement,
    schedule_assigned_child_continuation,
    schedule_managed_handoff_continuation,
    set_workflow_terminal_state,
    terminal_has_critical_owner_authority,
)
from cli_agent_orchestrator.constants import API_BASE_URL, DEFAULT_PROVIDER
from cli_agent_orchestrator.mcp_server.models import HandoffResult, HandoffState
from cli_agent_orchestrator.models.inbox import OrchestrationType
from cli_agent_orchestrator.models.result import HandoffResultDocumentV1
from cli_agent_orchestrator.models.terminal import TerminalStatus
from cli_agent_orchestrator.runtime_generation import (
    ACTIVE_RUNTIME_GENERATION,
    PROVIDER_RECONNECT_ATTEMPT_ENV,
    RUNTIME_GENERATION_ENV,
)
from cli_agent_orchestrator.services import inbox_service, managed_attempt_service, terminal_service
from cli_agent_orchestrator.utils.terminal import generate_session_name, wait_until_terminal_status

logger = logging.getLogger(__name__)

_RUNTIME_GENERATION_PATH = "/_internal/runtime-generation"
# Capture the imported-code identity once. ``os.environ`` is mutable process
# state and a provider can retain its old launch environment across a supported
# service restart. The launch-only generation setting identifies an actual
# managed sidecar at import; its generation comes from the code, never the
# inherited setting's value. A newly initialized sidecar therefore proves
# ownership with the code it imported, while an old surviving process retains
# its old identity.
_SIDECAR_RUNTIME_GENERATION = (
    ACTIVE_RUNTIME_GENERATION if os.environ.get(RUNTIME_GENERATION_ENV) else None
)
_SAFE_PRE_EFFECT_ADMISSION_REASONS = {
    "ADMISSION_FENCE_TIMEOUT",
    "CONTEXT_INVENTORY_UNAVAILABLE",
    "PROVIDER_EXECUTION_CAPACITY_EXHAUSTED",
    "RESIDENT_SUPERVISOR_CAPACITY_EXHAUSTED",
    "RESOURCE_HEALTH_REJECTED",
    "REVIEWER_REUSE_NOT_ELIGIBLE",
    "SESSION_IDENTITY_AMBIGUOUS",
    "SESSION_IDENTITY_UNAVAILABLE",
    "TOTAL_PROVIDER_CAPACITY_EXHAUSTED",
    "WORK_CONTEXT_CAPACITY_EXHAUSTED",
}


class SidecarRuntimeRecoveryRequired(RuntimeError):
    """Tell the MCP client that stale privileged sidecar work was safely rejected."""


class SidecarRuntimeIdentityUnavailable(RuntimeError):
    """Fail closed until a managed sidecar can prove active-code compatibility."""


def _runtime_reconnect_attempt_tag() -> str:
    """Bind a reconnect signal to the exact resumed MCP runtime when possible."""
    attempt_token = os.environ.get(PROVIDER_RECONNECT_ATTEMPT_ENV, "")
    if not re.fullmatch(r"[0-9a-f]{32}", attempt_token):
        return ""
    return f" [{PROVIDER_RECONNECT_ATTEMPT_ENV}={attempt_token}]"


def _runtime_reconnect_required_message(detail: str) -> str:
    """Return a replay-safe reconnect error for this sidecar process."""
    marker = f"CAO_SIDECAR_RECONNECT_REQUIRED{_runtime_reconnect_attempt_tag()}"
    return f"{marker}: {detail}"


def _current_process_start_ticks(proc_root: Path = Path("/proc")) -> Optional[int]:
    """Return the launch identity used by the host's process inventory."""
    if os.name == "nt":
        import psutil

        return int(psutil.Process().create_time() * 1_000_000)
    process_id = os.getpid()
    try:
        stat_text = (proc_root / str(process_id) / "stat").read_text(encoding="utf-8")
        suffix = stat_text[stat_text.rfind(")") + 2 :].split()
        start_ticks = int(suffix[19])
    except (OSError, ValueError, IndexError):
        return None
    return start_ticks if start_ticks > 0 else None


def _register_provider_reconnect_runtime_ready() -> None:
    """Register a newly launched, nonce-bound MCP runtime after initialize."""
    attempt_token = os.environ.get(PROVIDER_RECONNECT_ATTEMPT_ENV)
    if not attempt_token:
        return
    terminal_id = os.environ.get("CAO_TERMINAL_ID")
    start_ticks = _current_process_start_ticks()
    if (
        not terminal_id
        or start_ticks is None
        or _SIDECAR_RUNTIME_GENERATION != ACTIVE_RUNTIME_GENERATION
    ):
        logger.warning("Rejected provider reconnect sidecar readiness registration")
        return
    try:
        accepted = record_workflow_provider_reconnect_runtime_ready(
            terminal_id,
            attempt_token,
            ACTIVE_RUNTIME_GENERATION,
            os.getpid(),
            start_ticks,
        )
    except Exception:
        logger.warning(
            "Provider reconnect sidecar readiness registration failed",
            exc_info=True,
        )
        return
    if not accepted:
        logger.warning("Provider reconnect sidecar readiness registration was fenced")


class _ProviderReconnectReadinessMiddleware(Middleware):
    """Publish readiness only after FastMCP accepts the client initialize request."""

    async def on_initialize(
        self,
        context: MiddlewareContext[mcp_types.InitializeRequest],
        call_next: CallNext[mcp_types.InitializeRequest, mcp_types.InitializeResult | None],
    ) -> mcp_types.InitializeResult | None:
        result = await call_next(context)
        if result is not None:
            _register_provider_reconnect_runtime_ready()
        return result


def _suspend_provider_execution(logical_turn_id: int) -> tuple[str, bool]:
    """Release a parent's slot while a blocking handoff waits for its child."""
    terminal_id = os.environ.get("CAO_TERMINAL_ID", "")
    released = bool(terminal_id and release_provider_execution(terminal_id, logical_turn_id))
    if released:
        inbox_service.wake_provider_execution_queue()
    return terminal_id, released


async def _resume_provider_execution(
    terminal_id: str, logical_turn_id: int, suspended: bool
) -> None:
    """Reacquire before returning a tool result that resumes the same model turn."""
    if not suspended:
        return
    from cli_agent_orchestrator.services.operations_service import (
        AdmissionDenied,
        acquire_provider_execution_slot,
    )

    while get_workflow_status(terminal_id) == "open":
        metadata = get_terminal_metadata(terminal_id)
        if metadata is None or metadata.get("runtime_lifecycle") != "running":
            return
        try:
            acquire_provider_execution_slot(terminal_id, logical_turn_id)
            return
        except AdmissionDenied as exc:
            if exc.reason_code not in {
                "PROVIDER_EXECUTION_CAPACITY_EXHAUSTED",
                "RESOURCE_HEALTH_REJECTED",
            }:
                raise
            await asyncio.sleep(0.1)


def _response_object(response: requests.Response, label: str) -> dict[str, object]:
    """Check the loopback response before interpreting any of its fields."""
    payload: object = response.json()
    if not isinstance(payload, dict) or not all(isinstance(key, str) for key in payload):
        raise ValueError(f"{label} response was not an object")
    return payload


def _active_runtime_generation() -> Optional[str]:
    """Read the generation of the API process serving this sidecar.

    The caller distinguishes a positively proven identity from every transport,
    HTTP, or schema failure. Managed sidecars must never treat unavailable
    compatibility evidence as permission to mutate durable state.
    """
    try:
        response = requests.get(f"{API_BASE_URL}{_RUNTIME_GENERATION_PATH}", timeout=2)
        response.raise_for_status()
        generation = _response_object(response, "runtime").get("generation")
    except (requests.RequestException, ValueError, AttributeError):
        return None
    return generation if isinstance(generation, str) and generation else None


def _fence_privileged_runtime() -> None:
    """Reject local privileged work from a sidecar launched by an old runtime.

    The immutable import-time compatibility identity is the code-ownership
    proof. In particular, changing ``os.environ[CAO_RUNTIME_GENERATION]`` in a
    surviving process must never bless old code to perform lifecycle,
    provider-exit, or worktree cleanup mutations.
    """
    sidecar_generation = _SIDECAR_RUNTIME_GENERATION
    if not sidecar_generation:
        return
    active_generation = _active_runtime_generation()
    if not active_generation:
        raise SidecarRuntimeIdentityUnavailable(
            "CAO_RUNTIME_GENERATION_UNAVAILABLE: privileged operation was not started; "
            "retry after the active runtime identity is available"
        )
    if sidecar_generation == active_generation:
        return
    logger.info(
        "Fenced stale cao-mcp-server sidecar generation %s; active generation is %s",
        sidecar_generation,
        active_generation,
    )
    raise SidecarRuntimeRecoveryRequired(
        _runtime_reconnect_required_message(
            "privileged operation was not started; reconnect/reinitialize before retrying"
        )
    )


def _runtime_reconnect_response(child_terminal_id: str) -> Dict[str, Any]:
    """Return the structured retry boundary used by retirement entrypoints."""
    return {
        "success": False,
        "child_terminal_id": child_terminal_id,
        "status": "runtime_reconnect_required",
        "recoverable": True,
        "error": _runtime_reconnect_required_message(
            "child retirement was not started; reconnect/reinitialize before retrying"
        ),
    }


def _runtime_identity_unavailable_response(child_terminal_id: str) -> Dict[str, Any]:
    """Return a retry boundary without claiming a proven code mismatch."""
    return {
        "success": False,
        "child_terminal_id": child_terminal_id,
        "status": "runtime_identity_unavailable",
        "recoverable": True,
        "error": (
            "CAO_RUNTIME_GENERATION_UNAVAILABLE: child retirement was not started; "
            "retry after the active runtime identity is available"
        ),
    }


def _retirement_runtime_fence(child_terminal_id: str) -> Optional[Dict[str, Any]]:
    """Recheck code ownership immediately before a retirement mutation boundary."""
    try:
        _fence_privileged_runtime()
    except SidecarRuntimeRecoveryRequired:
        return _runtime_reconnect_response(child_terminal_id)
    except SidecarRuntimeIdentityUnavailable:
        return _runtime_identity_unavailable_response(child_terminal_id)
    return None


def _finish_stale_retirement_boundary(
    effect: Dict[str, Any],
    child_terminal_id: str,
    runtime_fence: Dict[str, Any],
    *,
    claim_token: Optional[str] = None,
    exit_reserved_but_undispatched: bool = False,
) -> Dict[str, Any]:
    """Close local durable state when a generation fence rejects retirement."""
    released = True
    if claim_token is not None:
        if exit_reserved_but_undispatched:
            released = cancel_reserved_completed_assigned_child_retirement_exit(
                child_terminal_id, claim_token
            )
        else:
            released = release_completed_assigned_child_retirement(child_terminal_id, claim_token)
    _finish_privileged_effect(effect, "rejected" if released else "indeterminate")
    response = dict(runtime_fence)
    if not released:
        marker = (
            "CAO_RUNTIME_GENERATION_UNAVAILABLE"
            if response.get("status") == "runtime_identity_unavailable"
            else "CAO_SIDECAR_RECONNECT_REQUIRED"
        )
        if marker == "CAO_SIDECAR_RECONNECT_REQUIRED":
            response["error"] = _runtime_reconnect_required_message(
                "the durable retirement claim was retained for safe reconciliation"
            )
        else:
            response["error"] = (
                f"{marker}: the durable retirement claim was retained for safe reconciliation"
            )
    return response


def _workflow_effect_key(kind: str, *parts: object) -> str:
    """Return a stable operation identity without persisting task contents."""
    digest = hashlib.sha256("\x1f".join(map(str, parts)).encode()).hexdigest()
    return f"{kind}:{digest}"


def _claim_privileged_effect(
    logical_turn_id: int, kind: str, *identity: object
) -> Optional[Dict[str, Any]]:
    """Enforce the durable effect boundary at every privileged MCP entrypoint."""
    _fence_privileged_runtime()
    terminal_id = os.environ.get("CAO_TERMINAL_ID")
    if not terminal_id:
        return None
    return claim_workflow_effect(
        terminal_id, logical_turn_id, kind, _workflow_effect_key(kind, *identity)
    )


def _privileged_effect_rejection(
    logical_turn_id: int, kind: str, *identity: object
) -> Dict[str, Any]:
    """Return the durable reason for a rejected privileged operation."""
    terminal_id = os.environ.get("CAO_TERMINAL_ID")
    detail = describe_workflow_effect_rejection(
        terminal_id, logical_turn_id, kind, _workflow_effect_key(kind, *identity)
    )
    return {"success": False, "accepted": False, **detail, "error": detail["explanation"]}


def _finish_privileged_effect(effect: Dict[str, Any], outcome: str) -> bool:
    terminal_id = os.environ.get("CAO_TERMINAL_ID")
    return bool(
        terminal_id
        and finish_workflow_effect(terminal_id, effect["id"], effect["claim_token"], outcome)
    )


_AWAIT_HANDOFF_RESUMABLE_EFFECT_STATES = {"wait_timeout", "wait_retryable"}


def _await_handoff_effect_identity(terminal_id: str, wait_slice_id: int) -> tuple[object, ...]:
    """Keep slice zero compatible while giving each resumed wait a durable identity."""
    if wait_slice_id == 0:
        return (terminal_id,)
    return (terminal_id, f"wait-slice:{wait_slice_id}")


def _await_handoff_effect_key(terminal_id: str, wait_slice_id: int) -> str:
    return _workflow_effect_key(
        "await_handoff", *_await_handoff_effect_identity(terminal_id, wait_slice_id)
    )


def _await_handoff_effect_outcome(result: HandoffResult) -> str:
    """Separate one bounded wait outcome from the independent child lifecycle."""
    if result.state == HandoffState.COMPLETED:
        return "completed"
    if result.state == HandoffState.WAITING:
        return "wait_timeout" if result.reason_code == "WAIT_SLICE_EXPIRED" else "wait_retryable"
    if result.reason_code in {
        "HANDOFF_NOT_RESUMABLE",
        "HANDOFF_VALIDATION_FAILED",
        "HANDOFF_WORKER_ERROR",
    }:
        return "rejected"
    if result.reason_code in {
        "RUNTIME_IDENTITY_UNAVAILABLE",
        "RUNTIME_RECONNECT_REQUIRED",
    }:
        return "wait_retryable"
    return "indeterminate"


def _annotate_wait_slice(result: HandoffResult, wait_slice_id: int) -> HandoffResult:
    result.wait_slice_id = wait_slice_id
    if result.state == HandoffState.WAITING:
        result.next_wait_slice_id = wait_slice_id + 1
    return result


def _replayed_wait_slice_result(
    terminal_id: str, wait_slice_id: int, effect_state: str
) -> HandoffResult:
    disposition = (
        "expired without observing completion"
        if effect_state == "wait_timeout"
        else "ended with a known retryable outcome"
    )
    return HandoffResult(
        success=False,
        message=(
            f"Handoff wait slice {wait_slice_id} already {disposition}. "
            f"Start wait slice {wait_slice_id + 1} to observe the child's current state; "
            "the child lifecycle is unchanged by this replay."
        ),
        output=None,
        terminal_id=terminal_id,
        reason_code="WAIT_SLICE_ALREADY_RECORDED",
        state=HandoffState.WAITING,
        wait_slice_id=wait_slice_id,
        next_wait_slice_id=wait_slice_id + 1,
    )


def _delegation_effect_outcome(result: HandoffResult | dict[str, object]) -> str:
    """Classify delegation truth at the non-transactional launch boundary."""
    if isinstance(result, dict):
        success = result.get("success") is True
        terminal_id = result.get("terminal_id")
        reason_code = result.get("reason_code")
    else:
        success = result.success
        terminal_id = result.terminal_id
        reason_code = result.reason_code
    if success:
        return "completed"
    if terminal_id is not None and reason_code == "WAIT_SLICE_EXPIRED":
        # The child was already created and its input was sent. Only this
        # bounded observation expired; the independently durable child and
        # result lifecycles remain live.
        return "wait_timeout"
    if terminal_id is not None and reason_code in (
        PROVIDER_CONTENT_UNAVAILABLE,
        PROVIDER_MODEL_UNAVAILABLE,
    ):
        # Only the wait can be resumed. Do not purchase another child launch.
        return "wait_retryable"
    if (
        terminal_id is None
        and isinstance(reason_code, str)
        and reason_code in _SAFE_PRE_EFFECT_ADMISSION_REASONS
    ):
        # The API rejected admission before creating a child terminal. Keep the
        # attempt visible but safely reclaimable under this same logical turn.
        return "not_admitted"
    return "indeterminate"


def _finish_retired_child(
    effect: Dict[str, Any],
    child_terminal_id: str,
    claim_token: str,
    *,
    already_retired: bool = False,
    retiring_supervisor_terminal_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Fulfil exact cleanup intent, then CAS-seal final retirement."""
    runtime_fence = _retirement_runtime_fence(child_terminal_id)
    if runtime_fence is not None:
        return _finish_stale_retirement_boundary(
            effect,
            child_terminal_id,
            runtime_fence,
            claim_token=claim_token,
        )
    cleanup_state = get_assigned_child_retirement_cleanup_intent(child_terminal_id, claim_token)
    if cleanup_state is None:
        _finish_privileged_effect(effect, "indeterminate")
        return {
            "success": False,
            "child_terminal_id": child_terminal_id,
            "status": "retirement_cleanup_pending",
            "recoverable": True,
            "error": "retirement_cleanup_intent_not_confirmed",
            "reason_code": "RETIREMENT_CLEANUP_INTENT_NOT_CONFIRMED",
        }
    if retiring_supervisor_terminal_id is not None and not (
        revalidate_historical_assigned_child_retirement(
            retiring_supervisor_terminal_id, child_terminal_id, claim_token
        )
    ):
        _finish_privileged_effect(effect, "rejected")
        return {
            "success": False,
            "child_terminal_id": child_terminal_id,
            "status": "retirement_cleanup_pending",
            "recoverable": True,
            "error": "historical_retirement_authority_lost",
            "reason_code": "HISTORICAL_RETIREMENT_AUTHORITY_LOST",
        }
    runtime_fence = _retirement_runtime_fence(child_terminal_id)
    if runtime_fence is not None:
        return _finish_stale_retirement_boundary(
            effect,
            child_terminal_id,
            runtime_fence,
            claim_token=claim_token,
        )
    try:
        terminal_service.cleanup_managed_worktree(cleanup_state["intent"])
    except Exception as exc:
        _finish_privileged_effect(effect, "indeterminate")
        return {
            "success": False,
            "child_terminal_id": child_terminal_id,
            "status": "retirement_cleanup_pending",
            "recoverable": True,
            "error": "managed_worktree_cleanup_not_confirmed",
            "reason_code": "MANAGED_WORKTREE_CLEANUP_NOT_CONFIRMED",
            "detail": str(exc),
        }
    runtime_fence = _retirement_runtime_fence(child_terminal_id)
    if runtime_fence is not None:
        return _finish_stale_retirement_boundary(
            effect,
            child_terminal_id,
            runtime_fence,
            claim_token=claim_token,
        )
    if not complete_assigned_child_retirement(
        child_terminal_id,
        claim_token,
        cleanup_state["intent"],
        retiring_supervisor_terminal_id=retiring_supervisor_terminal_id,
    ):
        _finish_privileged_effect(effect, "indeterminate")
        return {
            "success": False,
            "child_terminal_id": child_terminal_id,
            "status": "retirement_cleanup_pending",
            "recoverable": True,
            "error": "retirement_cleanup_finalization_not_confirmed",
            "reason_code": "RETIREMENT_CLEANUP_FINALIZATION_NOT_CONFIRMED",
        }
    _finish_privileged_effect(effect, "completed")
    response: Dict[str, Any] = {
        "success": True,
        "child_terminal_id": child_terminal_id,
        "status": "already_retired" if already_retired else "retired",
    }
    if already_retired:
        response["already_retired"] = True
    return response


def _already_retired_response(effect: Dict[str, Any], child_terminal_id: str) -> Dict[str, Any]:
    _finish_privileged_effect(effect, "completed")
    return {
        "success": True,
        "child_terminal_id": child_terminal_id,
        "status": "already_retired",
        "already_retired": True,
    }


def _durable_handoff_fields(child_terminal_id: str) -> Dict[str, Any]:
    result = get_delegation_result_for_assignment(child_terminal_id)
    if result is None:
        return {}
    return _handoff_result_fields(result)


def _handoff_result_fields(result: Dict[str, Any]) -> Dict[str, Any]:
    """Project immutable delegation-result metadata onto a handoff response."""
    document = result.get("document")
    result_format = document.get("format") if isinstance(document, dict) else None
    return {
        "result_id": result["id"],
        "result_status": result["status"],
        "schema_version": result["schema_version"],
        "result_format": result_format if isinstance(result_format, str) else None,
    }


def _durable_handoff_terminal_result(
    parent_terminal_id: Optional[str], terminal_id: str
) -> Optional[HandoffResult]:
    """Return an already cleanup-safe durable result without provider polling.

    A restart can leave a handoff relation in a recovery state after its
    immutable result committed.  The result is then stronger evidence than a
    transient provider/process observation, and polling the provider first can
    turn a completed handoff into a needless full timeout.

    A direct claim is deliberately excluded: it commits the output before the
    provider /exit and direct-cleanup acknowledgement.  Returning it here
    would strand those exactly-once cleanup steps.
    """
    if not parent_terminal_id or get_handoff_parent_terminal_id(terminal_id) != parent_terminal_id:
        return None

    if get_claimed_handoff_child_result_direct(parent_terminal_id, terminal_id) is not None:
        return None

    result = get_delegation_result_for_assignment(terminal_id)
    if result is None or result["status"] == "awaiting":
        return None

    document = result.get("document")
    output = document.get("body_markdown") if isinstance(document, dict) else None
    fields = _handoff_result_fields(result)
    if result["status"] == "complete" and isinstance(output, str):
        return HandoffResult(
            success=True,
            message=f"Handoff worker {terminal_id} completed",
            output=output,
            terminal_id=terminal_id,
            **fields,
            state=HandoffState.COMPLETED,
        )

    return HandoffResult(
        success=False,
        message=f"Handoff worker {terminal_id} has durable {result['status']} result",
        output=output if isinstance(output, str) else None,
        terminal_id=terminal_id,
        **fields,
        state=HandoffState.FAILED,
    )


_LIVE_TERMINAL_LIFECYCLE = "running"
_EXACT_REVIEW_REVISION_PATTERN = re.compile(r"^[0-9a-f]{40}(?:[0-9a-f]{24})?$")
_PROGRESS_ONLY_RESULT_PATTERN = re.compile(
    r"^\s*[•*\-]?\s*(?:codex\s+is\s+)?"
    r"(?:working|thinking|processing|running|starting|analyzing|creating|"
    r"executing|reading|searching|editing|applying)(?:\s*\([^)]*\))?[.!…]*\s*$",
    re.IGNORECASE,
)
_CODEX_PROGRESS_SPINNER_RESULT_PATTERN = re.compile(
    r"^\s*[•*]?\s*(?:working|thinking|processing|running|starting|analyzing|"
    r"creating|executing|reading|searching|editing|applying)\b[^\n]*"
    r"\(\d+(?:\.\d+)?s\s*[•·]\s*esc\s+to\s+interrupt\)\s*[.!…]*\s*$",
    re.IGNORECASE,
)
_ANSI_CONTROL_PATTERN = re.compile(
    r"\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07]*(?:\x07|\x1b\\)|[()][0-2AB])"
)
_CODEX_CONTEXT_EXHAUSTION_RESULT_PATTERN = re.compile(
    r"""^\s*(?:(?:⚠️?|!+)\s*)?
    (?:
        (?:the\s+)?context(?:\s+(?:window|limit))?(?:\s+(?:has|is))?
        \s+(?:been\s+)?(?:exhausted|full|reached|exceeded)
        |(?:you(?:'|’)ve|you\s+have)\s+reached\s+(?:the\s+)?context
        (?:\s+(?:window|limit))?
        |out\s+of\s+context
    )
    (?:
        [.!…]?\s*
        (?:
            (?:please\s+)?(?:start|open|create)\s+(?:a\s+)?new\s+(?:conversation|chat)
            |(?:please\s+)?(?:use|run|try)\s+/?compact(?:ion)?(?:\s+to\s+continue)?
            |compact(?:\s+(?:the\s+)?(?:conversation|context))?(?:\s+to\s+continue)?
            |(?:please\s+)?restart(?:\s+(?:the\s+)?(?:conversation|chat))?
        )?[.!…]?\s*
    )$""",
    re.IGNORECASE | re.VERBOSE,
)
_CODEX_IDLE_CHROME_ONLY_RESULT_PATTERN = re.compile(
    r"""^\s*
    (?:Welcome\s+to\s+Codex(?:\r?\n(?:workdir|directory):[^\n]+)*)?
    (?:\r?\n)?
    (?:
        [›❯][ \t]*
        |[›❯][^\n]*\r?\n\s*
        (?:\?\s+for\s+shortcuts[^\n]*|[^\n]*\b\d+%\s+(?:context\s+)?left\s+·\s+(?:~|/)[^\n]*)
    )\s*$""",
    re.IGNORECASE | re.VERBOSE,
)
_INCOMPLETE_RESULT_PATTERN = re.compile(r"(?:\.\.\.|…)$")

# Environment variable to enable/disable working_directory parameter
ENABLE_WORKING_DIRECTORY = os.getenv("CAO_ENABLE_WORKING_DIRECTORY", "false").lower() == "true"

# Environment variable to enable/disable automatic sender terminal ID injection
ENABLE_SENDER_ID_INJECTION = os.getenv("CAO_ENABLE_SENDER_ID_INJECTION", "false").lower() == "true"

# Create MCP server
mcp = FastMCP(
    "cao-mcp-server",
    instructions="""
    # CLI Agent Orchestrator MCP Server

    This server provides tools to facilitate terminal delegation within CLI Agent Orchestrator sessions.

    ## Best Practices

    - Use specific agent profiles and providers
    - Provide clear and concise messages
    - Ensure you're running within a CAO terminal (CAO_TERMINAL_ID must be set)
    """,
)
mcp.add_middleware(_ProviderReconnectReadinessMiddleware())

LOAD_SKILL_TOOL_DESCRIPTION = """Retrieve the full Markdown body of an available skill from cao-server.

Use this tool when your prompt lists a CAO skill and you need its full instructions at runtime.

Args:
    name: Name of the skill to retrieve

Returns:
    The skill content on success, or a dict with success=False and an error message on failure
"""


def _resolve_child_allowed_tools(
    parent_allowed_tools: Optional[list[str]], child_profile_name: str
) -> Optional[str]:
    """Resolve allowed_tools for a child terminal via intersection.

    The child gets at most the union of: what the parent allows + what the
    child profile specifies. If the parent is unrestricted ("*"), the child
    profile's allowedTools are used as-is.

    Returns:
        Comma-separated string of allowed tools, or None for unrestricted.
    """
    from cli_agent_orchestrator.utils.agent_profiles import load_agent_profile
    from cli_agent_orchestrator.utils.tool_mapping import resolve_allowed_tools

    try:
        child_profile = load_agent_profile(child_profile_name)
        mcp_server_names = (
            list(child_profile.mcpServers.keys()) if child_profile.mcpServers else None
        )
        child_allowed = resolve_allowed_tools(
            child_profile.allowedTools, child_profile.role, mcp_server_names
        )
    except FileNotFoundError:
        child_allowed = None

    # If parent is unrestricted or has no restrictions, use child's tools
    if parent_allowed_tools is None or "*" in parent_allowed_tools:
        if child_allowed:
            return ",".join(child_allowed)
        return None

    # If child has no opinion (None), inherit parent's restrictions
    if child_allowed is None:
        return ",".join(parent_allowed_tools)

    # If child explicitly requests unrestricted ("*"), honor it
    if "*" in child_allowed:
        return None

    # Both have restrictions: child gets its own profile tools
    # (the child profile defines what it needs; parent's restrictions
    # are enforced by the parent not delegating unauthorized work)
    return ",".join(child_allowed)


def _create_terminal(
    agent_profile: str, working_directory: Optional[str] = None
) -> Tuple[str, str]:
    """Create a new terminal with the specified agent profile.

    Args:
        agent_profile: Agent profile for the terminal
        working_directory: Optional working directory for the terminal

    Returns:
        Tuple of (terminal_id, provider)

    Raises:
        Exception: If terminal creation fails
    """
    provider = DEFAULT_PROVIDER
    parent_allowed_tools = None
    explicit_working_directory = working_directory is not None

    # Get current terminal ID from environment
    current_terminal_id = os.environ.get("CAO_TERMINAL_ID")
    if current_terminal_id:
        # Get terminal metadata via API
        response = requests.get(f"{API_BASE_URL}/terminals/{current_terminal_id}")
        response.raise_for_status()
        terminal_metadata = _response_object(response, "parent terminal")

        parent_provider = terminal_metadata.get("provider")
        if not isinstance(parent_provider, str) or not parent_provider.strip():
            raise ValueError("parent terminal response did not include a provider")
        provider = parent_provider
        session_id = terminal_metadata.get("session_id")
        if not isinstance(session_id, str) or not session_id.strip():
            raise TerminalAdmissionError(
                "SESSION_IDENTITY_UNAVAILABLE",
                "terminal admission denied: canonical parent session identity is unavailable",
            )
        parent_allowed_tools = terminal_metadata.get("allowed_tools")
        if parent_allowed_tools is not None and (
            not isinstance(parent_allowed_tools, list)
            or not all(isinstance(tool, str) for tool in parent_allowed_tools)
        ):
            raise ValueError("parent terminal response included invalid allowed_tools")

        # If no working_directory specified, get conductor's current directory
        if working_directory is None:
            try:
                response = requests.get(
                    f"{API_BASE_URL}/terminals/{current_terminal_id}/working-directory"
                )
                if response.status_code == 200:
                    directory = _response_object(response, "working directory").get(
                        "working_directory"
                    )
                    if directory is not None and not isinstance(directory, str):
                        raise ValueError("invalid working directory")
                    working_directory = directory
                else:
                    logger.warning(
                        f"Failed to get conductor's working directory (status {response.status_code}), "
                        "will use server default"
                    )
            except (requests.RequestException, ValueError):
                logger.warning("Could not inherit working directory, will use server default")

        # Resolve child's allowed_tools via inheritance
        child_allowed_tools = _resolve_child_allowed_tools(parent_allowed_tools, agent_profile)

        # Create new terminal in existing session - always pass working_directory
        params = {"provider": provider, "agent_profile": agent_profile}
        if not explicit_working_directory:
            from cli_agent_orchestrator.utils.agent_profiles import load_agent_profile

            try:
                role = load_agent_profile(agent_profile).role
            except (FileNotFoundError, RuntimeError):
                role = None
            params["managed_worktree_kind"] = "reviewer" if role == "reviewer" else "task"
        if working_directory:
            params["working_directory"] = working_directory
        if child_allowed_tools:
            params["allowed_tools"] = child_allowed_tools

        response = requests.post(
            f"{API_BASE_URL}/sessions/{quote(session_id, safe='')}/terminals",
            params=params,
        )
        if response.status_code >= 400:
            raise TerminalAdmissionError.from_response(response)
    else:
        # Create new session with terminal
        session_name = generate_session_name()
        params = {
            "provider": provider,
            "agent_profile": agent_profile,
            "session_name": session_name,
        }
        if working_directory:
            params["working_directory"] = working_directory

        response = requests.post(f"{API_BASE_URL}/sessions", params=params)
        response.raise_for_status()
    terminal = _response_object(response, "created terminal")
    terminal_id = terminal.get("id")
    child_provider = terminal.get("provider", provider)
    if not isinstance(terminal_id, str) or not terminal_id.strip():
        raise ValueError("created terminal response did not include an id")
    if not isinstance(child_provider, str) or not child_provider.strip():
        raise ValueError("created terminal response included an invalid provider")
    return terminal_id, child_provider


class TerminalAdmissionError(RuntimeError):
    """Preserve a stable admission reason across the HTTP/MCP boundary."""

    def __init__(self, reason_code: str, message: str):
        self.reason_code = reason_code
        super().__init__(message)

    @classmethod
    def from_response(cls, response: requests.Response) -> "TerminalAdmissionError":
        try:
            detail = _response_object(response, "admission").get("detail")
        except ValueError:
            detail = None
        if isinstance(detail, dict) and isinstance(detail.get("reason_code"), str):
            return cls(detail["reason_code"], f"terminal admission denied: {detail['reason_code']}")
        if isinstance(detail, str) and detail:
            return cls("TERMINAL_ADMISSION_FAILED", detail)
        return cls(
            "TERMINAL_ADMISSION_FAILED", f"terminal admission failed ({response.status_code})"
        )


def _send_direct_input(
    terminal_id: str, message: str, orchestration_type: OrchestrationType, binding: str
) -> dict[str, object]:
    """Send input directly to a terminal (bypasses inbox).

    Args:
        terminal_id: Terminal ID
        message: Message to send
        orchestration_type: Orchestration mode for plugin event emission

    Raises:
        Exception: If sending fails
    """
    response = requests.post(
        f"{API_BASE_URL}/_internal/terminals/{terminal_id}/input",
        json={
            "message": message,
            "binding": binding,
            "sender_id": os.environ.get("CAO_TERMINAL_ID", "supervisor"),
            "orchestration_type": orchestration_type,
        },
    )
    response.raise_for_status()
    payload = _response_object(response, "direct input")
    # A successful HTTP exchange does not prove delivery. On an uncertain
    # receipt the caller checks the exact durable binding before cancellation.
    if (
        payload.get("success") is not True
        or payload.get("accepted", True) is not True
        or not isinstance(payload.get("queued", False), bool)
        or not isinstance(payload.get("status", ""), str)
        or not isinstance(payload.get("reason_code"), (str, type(None)))
        or not isinstance(payload.get("queue_reason"), (str, type(None)))
    ):
        raise ValueError("direct input was not confirmed")
    return payload


def _direct_handoff_payload(provider: str, message: str) -> str:
    """Build the exact payload retained by the handoff workflow turn."""
    message = _with_no_tg_notify(message)
    if provider != "codex":
        return (
            "[CAO Handoff] Submit the final result with "
            "submit_handoff_result_v1(logical_turn_id=<current logical-turn>, "
            "document=<V1 object>). After acceptance, finish the provider turn.\n\n"
            f"{message}"
        )
    supervisor_id = os.environ.get("CAO_TERMINAL_ID", "unknown")
    return (
        f"[CAO Handoff] Supervisor terminal ID: {supervisor_id}. "
        "This is a blocking handoff — the orchestrator will automatically "
        "capture your response when you finish. Complete the task and output "
        "your results directly. Submit the structured result with "
        "submit_handoff_result_v1(logical_turn_id=<current logical-turn>, "
        "document=<V1 object>) immediately before finishing; a successful call "
        "is the authoritative V1 artifact. Then emit exactly two logical lines "
        "for compatibility: line 1 must be CAO_RESULT_V1; line 2 must be one "
        "compact single-line JSON object matching V1, with no Markdown fence, "
        "bullet, prefix, suffix, extra text, or extra blank line. "
        "The injected trailing NO_TG_NOTIFY directive is input-only policy context; "
        "do not echo it in your final response. "
        "Do NOT use send_message to notify the supervisor "
        "unless explicitly needed — just do the work and present your deliverables.\n\n"
        f"{message}"
    )


def _send_direct_input_handoff(
    terminal_id: str, provider: str, message: str, binding: str
) -> dict[str, object]:
    """Send handoff payload to an agent, prepending orchestrator instructions if needed."""
    return _send_direct_input(
        terminal_id,
        _direct_handoff_payload(provider, message),
        OrchestrationType.HANDOFF,
        binding,
    )


def _direct_assign_payload(message: str) -> str:
    """Build the exact payload retained by the assigned workflow turn."""
    message = _strip_edge_notify_directives(message)
    if ENABLE_SENDER_ID_INJECTION:
        sender_id = os.environ.get("CAO_TERMINAL_ID", "unknown")
        message += f"\n\n[Assigned by terminal {sender_id}]"
    message += (
        "\n\nComplete this assignment with complete_workflow(logical_turn_id=<current "
        "logical turn>, reason=<substantive result>). ThreadCells delivers it to the parent."
    )
    return _with_no_tg_notify(message)


def _send_direct_input_assign(terminal_id: str, message: str, binding: str) -> dict[str, object]:
    """Send assign payload to a worker agent, appending callback instructions."""
    return _send_direct_input(
        terminal_id,
        _direct_assign_payload(message),
        OrchestrationType.ASSIGN,
        binding,
    )


def _with_no_tg_notify(message: str) -> str:
    """Make every delegated payload comply with Telegram ownership policy."""
    return f"{_strip_edge_notify_directives(message)}\n\nNO_TG_NOTIFY"


def _strip_edge_notify_directives(message: str) -> str:
    lines = message.splitlines()
    start, end = 0, len(lines)
    while start < end and lines[start].strip() in {"", "NO_TG_NOTIFY"}:
        start += 1
    while end > start and lines[end - 1].strip() in {"", "NO_TG_NOTIFY"}:
        end -= 1
    return "\n".join(lines[start:end])


def _send_to_inbox(receiver_id: str, message: str) -> dict[str, object]:
    """Send message to another terminal's inbox (queued delivery when IDLE).

    Args:
        receiver_id: Target terminal ID
        message: Message content

    Returns:
        Dict with message details

    Raises:
        ValueError: If CAO_TERMINAL_ID not set
        Exception: If API call fails
    """
    sender_id = os.getenv("CAO_TERMINAL_ID")
    if not sender_id:
        raise ValueError("CAO_TERMINAL_ID not set - cannot determine sender")

    response = requests.post(
        f"{API_BASE_URL}/terminals/{receiver_id}/inbox/messages",
        json={
            "sender_id": sender_id,
            "message": message,
        },
    )
    response.raise_for_status()
    payload = _response_object(response, "inbox")
    success = payload.get("success")
    if not isinstance(success, bool):
        raise ValueError("inbox response did not include a delivery status")
    if success and (
        payload.get("accepted", True) is not True
        or not isinstance(payload.get("duplicate", False), bool)
        or ("message_id" in payload and type(payload["message_id"]) is not int)
    ):
        raise ValueError("inbox response did not confirm delivery status")
    if (
        payload.get("sender_id", sender_id) != sender_id
        or payload.get("receiver_id", receiver_id) != receiver_id
    ):
        raise ValueError("inbox receipt did not match the requested conversation")
    return payload


def _extract_error_detail(response: requests.Response, fallback: str) -> str:
    """Extract a human-readable error detail from an API response."""
    try:
        payload = _response_object(response, "error")
    except ValueError:
        return fallback

    detail = payload.get("detail")
    if isinstance(detail, str) and detail:
        return detail
    return fallback


def _load_skill_impl(name: str) -> str | dict[str, object]:
    """Fetch a skill body from cao-server and return content or a structured error."""
    try:
        response = requests.get(f"{API_BASE_URL}/skills/{name}")
        response.raise_for_status()
        content = _response_object(response, "skill").get("content")
        if not isinstance(content, str):
            raise ValueError("skill response did not include text content")
        return content
    except requests.HTTPError as exc:
        detail = str(exc)
        if exc.response is not None:
            detail = _extract_error_detail(exc.response, detail)
        return {"success": False, "error": detail}
    except requests.ConnectionError:
        return {
            "success": False,
            "error": "Failed to connect to cao-server. The server may not be running.",
        }
    except Exception as exc:
        return {"success": False, "error": f"Failed to retrieve skill: {str(exc)}"}


# Implementation functions
def _read_terminal_state(terminal_id: str) -> tuple[str, str]:
    """Read authoritative provider status and lifecycle from the loopback API."""
    response = requests.get(f"{API_BASE_URL}/terminals/{terminal_id}")
    response.raise_for_status()
    terminal = _response_object(response, "terminal")
    terminal_status = terminal.get("status")
    if not isinstance(terminal_status, str):
        raise ValueError("terminal response did not include a status")
    lifecycle = terminal.get("lifecycle")
    if not isinstance(lifecycle, str):
        raise ValueError("terminal response included an invalid lifecycle")
    return terminal_status, lifecycle


def _read_handoff_terminal(terminal_id: str) -> tuple[str, str]:
    """Read provider status and process lifecycle for one durable terminal id."""
    return _read_terminal_state(terminal_id)


def _read_handoff_output(terminal_id: str) -> Optional[str]:
    response = requests.get(
        f"{API_BASE_URL}/terminals/{terminal_id}/output", params={"mode": "last"}
    )
    response.raise_for_status()
    output = _response_object(response, "handoff output").get("output")
    return output if isinstance(output, str) else None


def _handoff_output_problem(output: object) -> Optional[str]:
    """Reject known Codex capture artifacts without narrowing final reports."""
    if not isinstance(output, str) or not output.strip():
        return "empty or invalid final output"
    is_v1, document = parse_v1_result_capture(output)
    if is_v1 and document is None:
        return "malformed CAO_RESULT_V1 final output"
    # Terminal capture can retain SGR/cursor sequences around a live Codex
    # spinner.  The provider strips the same presentation noise before status
    # detection and extraction; normalize it here too so a decorated spinner
    # cannot bypass the final-output guard and trigger /exit.
    final_output = _ANSI_CONTROL_PATTERN.sub("", output)
    final_output = re.sub(r"[\x00-\x08\x0b-\x1f\x7f]", "", final_output).strip()
    if _CODEX_CONTEXT_EXHAUSTION_RESULT_PATTERN.fullmatch(final_output):
        return "context-exhausted output"
    if _CODEX_IDLE_CHROME_ONLY_RESULT_PATTERN.fullmatch(final_output):
        return "idle prompt chrome without a final verdict"
    if _PROGRESS_ONLY_RESULT_PATTERN.fullmatch(
        final_output
    ) or _CODEX_PROGRESS_SPINNER_RESULT_PATTERN.fullmatch(final_output):
        return "progress-only output"
    if _INCOMPLETE_RESULT_PATTERN.search(final_output):
        return "incomplete output"
    return None


def _waiting_handoff_result(terminal_id: str, timeout: float, reason: str) -> HandoffResult:
    return HandoffResult(
        success=False,
        message=(
            f"Handoff wait slice expired after {timeout} seconds: {reason}. "
            "Worker remains live; call await_handoff with this terminal_id and the "
            "returned next_wait_slice_id to resume."
        ),
        output=None,
        terminal_id=terminal_id,
        reason_code="WAIT_SLICE_EXPIRED",
        state=HandoffState.WAITING,
        next_wait_slice_id=0,
    )


def _provider_rejection_handoff_result(terminal_id: str) -> HandoffResult | None:
    """Retain a live handoff for deliberate continuation without false success."""
    outcome = get_workflow_provider_outcome(terminal_id)
    if not isinstance(outcome, dict):
        return None
    code = outcome.get("code")
    if not isinstance(code, str) or not is_nonretryable_provider_outcome(
        code, outcome.get("detail_code")
    ):
        return None
    message = (
        "Provider model unavailable; workflow state is preserved. "
        "Do not retry or launch a replacement automatically. "
        "Ask the operator to check model access and the selected profile."
        if code == PROVIDER_MODEL_UNAVAILABLE
        else "Provider response unavailable; workflow state is preserved. "
        "Continue the child through its normal workflow input where permitted, "
        "then call await_handoff with this terminal_id and the returned "
        "next_wait_slice_id to resume."
    )
    return HandoffResult(
        success=False,
        message=message,
        output=None,
        terminal_id=terminal_id,
        reason_code=code,
        workflow_state=get_workflow_status(terminal_id),
        state=HandoffState.WAITING,
        next_wait_slice_id=0,
    )


def _runtime_reconnect_handoff_result(terminal_id: Optional[str]) -> HandoffResult:
    return HandoffResult(
        success=False,
        message=_runtime_reconnect_required_message(
            "handoff lifecycle mutation was not started; reconnect/reinitialize before retrying"
        ),
        output=None,
        terminal_id=terminal_id,
        reason_code="RUNTIME_RECONNECT_REQUIRED",
        state=HandoffState.FAILED,
    )


def _runtime_identity_unavailable_handoff_result(
    terminal_id: Optional[str],
) -> HandoffResult:
    return HandoffResult(
        success=False,
        message=(
            "CAO_RUNTIME_GENERATION_UNAVAILABLE: handoff lifecycle mutation was not started; "
            "retry after the active runtime identity is available"
        ),
        output=None,
        terminal_id=terminal_id,
        reason_code="RUNTIME_IDENTITY_UNAVAILABLE",
        state=HandoffState.FAILED,
    )


def _handoff_runtime_fence_result(terminal_id: str) -> Optional[HandoffResult]:
    try:
        _fence_privileged_runtime()
    except SidecarRuntimeRecoveryRequired:
        return _runtime_reconnect_handoff_result(terminal_id)
    except SidecarRuntimeIdentityUnavailable:
        return _runtime_identity_unavailable_handoff_result(terminal_id)
    return None


def _finish_claimed_handoff_runtime_fence(
    terminal_id: str,
    claim_token: Optional[str],
    runtime_fence: HandoffResult,
) -> HandoffResult:
    """Release a pre-cleanup handoff retirement claim before retrying."""
    if claim_token is None or release_completed_assigned_child_retirement(terminal_id, claim_token):
        return runtime_fence
    marker = (
        "CAO_RUNTIME_GENERATION_UNAVAILABLE"
        if "CAO_RUNTIME_GENERATION_UNAVAILABLE" in runtime_fence.message
        else "CAO_SIDECAR_RECONNECT_REQUIRED"
    )
    message = f"{marker}: handoff retirement state release was not confirmed"
    if marker == "CAO_SIDECAR_RECONNECT_REQUIRED":
        message = _runtime_reconnect_required_message(
            "handoff retirement state release was not confirmed"
        )
    return HandoffResult(
        success=False,
        message=message,
        output=None,
        terminal_id=terminal_id,
        state=HandoffState.FAILED,
    )


def _cleanup_claimed_handoff_result(
    parent_terminal_id: Optional[str],
    terminal_id: str,
    lifecycle: str,
    timeout: float,
) -> HandoffResult:
    """Exit, retire managed worktree authority, then deliver one direct claim."""
    runtime_fence = _handoff_runtime_fence_result(terminal_id)
    if runtime_fence is not None:
        return runtime_fence
    if not parent_terminal_id:
        return _waiting_handoff_result(
            terminal_id, timeout, "direct-handoff parent identity is unavailable"
        )
    if lifecycle == _LIVE_TERMINAL_LIFECYCLE:
        try:
            response = requests.post(f"{API_BASE_URL}/terminals/{terminal_id}/exit")
            response.raise_for_status()
        except Exception as cleanup_exc:
            return _waiting_handoff_result(
                terminal_id,
                timeout,
                f"cleanup is retryable after final-result claim: {cleanup_exc}",
            )
    retirement: Dict[str, Any] = {"cleanup_required": False}
    claim_token: Optional[str] = None
    if managed_handoff_retirement_required(parent_terminal_id, terminal_id) is True:
        runtime_fence = _handoff_runtime_fence_result(terminal_id)
        if runtime_fence is not None:
            return runtime_fence
        retirement = claim_completed_handoff_child_retirement(parent_terminal_id, terminal_id)
        if not retirement.get("eligible"):
            return _waiting_handoff_result(
                terminal_id,
                timeout,
                "managed retirement is not yet eligible after final-result claim: "
                f"{retirement.get('error', 'unknown')}",
            )
    if retirement.get("cleanup_required"):
        if not retirement.get("already_retired"):
            claim_token = retirement.get("claim_token")
            if not isinstance(claim_token, str) or not claim_token:
                return _waiting_handoff_result(
                    terminal_id,
                    timeout,
                    "managed retirement claim is not durable",
                )
            runtime_fence = _handoff_runtime_fence_result(terminal_id)
            if runtime_fence is not None:
                return _finish_claimed_handoff_runtime_fence(
                    terminal_id, claim_token, runtime_fence
                )
            cleanup_state = get_child_retirement_cleanup_intent(terminal_id, claim_token)
            if cleanup_state is None:
                return _waiting_handoff_result(
                    terminal_id,
                    timeout,
                    "managed retirement cleanup intent is not durable",
                )
            runtime_fence = _handoff_runtime_fence_result(terminal_id)
            if runtime_fence is not None:
                return _finish_claimed_handoff_runtime_fence(
                    terminal_id, claim_token, runtime_fence
                )
            try:
                terminal_service.cleanup_managed_worktree(cleanup_state["intent"])
            except Exception as cleanup_exc:
                return _waiting_handoff_result(
                    terminal_id,
                    timeout,
                    f"managed worktree cleanup is retryable: {cleanup_exc}",
                )
            runtime_fence = _handoff_runtime_fence_result(terminal_id)
            if runtime_fence is not None:
                return _finish_claimed_handoff_runtime_fence(
                    terminal_id, claim_token, runtime_fence
                )
            if not complete_child_retirement(
                terminal_id, claim_token, cleanup_state["intent"], "handoff"
            ):
                return _waiting_handoff_result(
                    terminal_id,
                    timeout,
                    "managed retirement finalization is retryable",
                )
            claim_token = None
    runtime_fence = _handoff_runtime_fence_result(terminal_id)
    if runtime_fence is not None:
        return _finish_claimed_handoff_runtime_fence(terminal_id, claim_token, runtime_fence)
    acknowledged_output = acknowledge_handoff_child_result_direct(parent_terminal_id, terminal_id)
    if acknowledged_output is None:
        return _waiting_handoff_result(
            terminal_id,
            timeout,
            "cleanup completed but final acknowledgement is retryable",
        )
    return HandoffResult(
        success=True,
        message=f"Handoff worker {terminal_id} completed",
        output=acknowledged_output,
        terminal_id=terminal_id,
        **_durable_handoff_fields(terminal_id),
        state=HandoffState.COMPLETED,
    )


async def _await_handoff_impl(terminal_id: str, timeout: float = 600) -> HandoffResult:
    """Await a live child by durable id without creating or messaging another worker."""
    deadline = time.monotonic() + timeout
    guard_reason = "completion was not observed"
    parent_terminal_id = os.environ.get("CAO_TERMINAL_ID")

    try:
        while True:
            durable_result = _durable_handoff_terminal_result(parent_terminal_id, terminal_id)
            if durable_result is not None:
                return durable_result

            terminal_status, lifecycle = _read_handoff_terminal(terminal_id)
            acknowledged_output = (
                get_acknowledged_handoff_child_result_direct(parent_terminal_id, terminal_id)
                if parent_terminal_id
                else None
            )
            if acknowledged_output is not None:
                return HandoffResult(
                    success=True,
                    message=f"Handoff worker {terminal_id} completed",
                    output=acknowledged_output,
                    terminal_id=terminal_id,
                    **_durable_handoff_fields(terminal_id),
                    state=HandoffState.COMPLETED,
                )
            claimed_output = (
                get_claimed_handoff_child_result_direct(parent_terminal_id, terminal_id)
                if parent_terminal_id
                else None
            )
            if claimed_output is not None:
                # The first claim was made only after two stable valid live
                # captures.  A cleanup retry owns that durable output, so do
                # not require a new capture that may have changed or vanished
                # after the earlier /exit failure.
                return _cleanup_claimed_handoff_result(
                    parent_terminal_id, terminal_id, lifecycle, timeout
                )
            if (
                lifecycle != _LIVE_TERMINAL_LIFECYCLE
                and terminal_status != TerminalStatus.COMPLETED.value
            ):
                # A successful /exit can lose its response.  A pre-existing
                # direct claim is then safe to acknowledge because cleanup is
                # observable, while an unclaimed exited child remains invalid.
                cleanup_output = (
                    acknowledge_handoff_child_result_direct(parent_terminal_id, terminal_id)
                    if parent_terminal_id
                    else None
                )
                if cleanup_output is not None:
                    return HandoffResult(
                        success=True,
                        message=f"Handoff worker {terminal_id} completed",
                        output=cleanup_output,
                        terminal_id=terminal_id,
                        **_durable_handoff_fields(terminal_id),
                        state=HandoffState.COMPLETED,
                    )
                cancel_child_assignments_for_terminal(terminal_id)
                return HandoffResult(
                    success=False,
                    message=(
                        "Handoff worker process already exited; persistent tmux state "
                        "is not a resumable worker"
                    ),
                    output=None,
                    terminal_id=terminal_id,
                    reason_code="HANDOFF_NOT_RESUMABLE",
                    state=HandoffState.FAILED,
                )
            if lifecycle == _LIVE_TERMINAL_LIFECYCLE and terminal_status in (
                TerminalStatus.IDLE.value,
                TerminalStatus.ERROR.value,
                TerminalStatus.WAITING_USER_ANSWER.value,
            ):
                rejection = _provider_rejection_handoff_result(terminal_id)
                if rejection is not None:
                    return rejection
            if terminal_status == TerminalStatus.ERROR.value:
                cancel_child_assignments_for_terminal(terminal_id)
                return HandoffResult(
                    success=False,
                    message="Handoff worker reached ERROR; worker was not exited by handoff",
                    output=None,
                    terminal_id=terminal_id,
                    reason_code="HANDOFF_WORKER_ERROR",
                    state=HandoffState.FAILED,
                )

            if terminal_status == TerminalStatus.COMPLETED.value:
                active_children, failed_children = get_parent_completion_barrier(terminal_id)
                if active_children:
                    guard_reason = f"completion barrier is waiting for {active_children} assigned child result(s)"
                    if failed_children:
                        guard_reason += (
                            f" ({failed_children} callback delivery failure(s) retained)"
                        )
                else:
                    # A strict V1 submission is authenticated and immutable.
                    # Once this exact direct relation has completed, claim it
                    # before consulting mutable terminal rendering.  A missing
                    # or invalid stage intentionally falls through to the
                    # longstanding capture parser.
                    staged_claimed = (
                        claim_staged_handoff_result_direct(parent_terminal_id, terminal_id)
                        if parent_terminal_id
                        else None
                    )
                    if staged_claimed is True:
                        staged_output = get_claimed_handoff_child_result_direct(
                            parent_terminal_id, terminal_id
                        )
                        if staged_output is None:
                            return _waiting_handoff_result(
                                terminal_id,
                                timeout,
                                "staged final-result claim is awaiting durable cleanup state",
                            )
                        return _cleanup_claimed_handoff_result(
                            parent_terminal_id, terminal_id, lifecycle, timeout
                        )
                    if staged_claimed is False:
                        guard_reason = (
                            "direct-handoff staged result is not claimable by this parent"
                        )
                    elif (rejection := _provider_rejection_handoff_result(terminal_id)) is not None:
                        return rejection
                    elif is_managed_structured_handoff_child(terminal_id):
                        # New managed handoffs possess an injected V1
                        # capability. Provider terminal prose is evidence of
                        # neither success nor a legacy compatibility result.
                        guard_reason = "managed handoff is awaiting authoritative V1 result"
                    else:
                        output = _read_handoff_output(terminal_id)
                        problem = _handoff_output_problem(output)
                        if problem is None:
                            verified_status, verified_lifecycle = _read_handoff_terminal(
                                terminal_id
                            )
                            if verified_lifecycle not in (
                                _LIVE_TERMINAL_LIFECYCLE,
                                "exited",
                            ):
                                return HandoffResult(
                                    success=False,
                                    message="Handoff worker exited during final-output validation",
                                    output=None,
                                    terminal_id=terminal_id,
                                    reason_code="HANDOFF_VALIDATION_FAILED",
                                    state=HandoffState.FAILED,
                                )
                            if verified_status == TerminalStatus.COMPLETED.value:
                                verified_output = _read_handoff_output(terminal_id)
                                verified_problem = _handoff_output_problem(verified_output)
                                if (
                                    verified_problem is None
                                    and isinstance(output, str)
                                    and verified_output == output
                                ):
                                    direct_claimed = (
                                        claim_handoff_child_result_direct(
                                            parent_terminal_id, terminal_id, output
                                        )
                                        if parent_terminal_id
                                        else None
                                    )
                                    if direct_claimed is False:
                                        guard_reason = "direct-handoff result is queued for durable parent continuation"
                                    elif direct_claimed is True:
                                        return _cleanup_claimed_handoff_result(
                                            parent_terminal_id,
                                            terminal_id,
                                            verified_lifecycle,
                                            timeout,
                                        )
                                    else:
                                        # No registered direct relation: retain
                                        # legacy capture-only compatibility.
                                        if verified_lifecycle == _LIVE_TERMINAL_LIFECYCLE:
                                            try:
                                                response = requests.post(
                                                    f"{API_BASE_URL}/terminals/{terminal_id}/exit"
                                                )
                                                response.raise_for_status()
                                            except Exception as cleanup_exc:
                                                return _waiting_handoff_result(
                                                    terminal_id,
                                                    timeout,
                                                    "cleanup is retryable after legacy final capture: "
                                                    f"{cleanup_exc}",
                                                )
                                        return HandoffResult(
                                            success=True,
                                            message=f"Handoff worker {terminal_id} completed",
                                            output=output,
                                            terminal_id=terminal_id,
                                            state=HandoffState.COMPLETED,
                                        )
                                guard_reason = (
                                    verified_problem or "final output changed between captures"
                                )
                            else:
                                guard_reason = "status changed after final-output capture"
                        else:
                            guard_reason = problem

            # An exited process can still be accepted only through the stable
            # completed-output path above.  Without that evidence it has no
            # live boundary on which a later wait slice could safely recover.
            if lifecycle != _LIVE_TERMINAL_LIFECYCLE:
                cancel_child_assignments_for_terminal(terminal_id)
                return HandoffResult(
                    success=False,
                    message=(
                        "Handoff worker process already exited; persistent tmux state "
                        "is not a resumable worker"
                    ),
                    output=None,
                    terminal_id=terminal_id,
                    reason_code="HANDOFF_NOT_RESUMABLE",
                    state=HandoffState.FAILED,
                )

            remaining = deadline - time.monotonic()
            if remaining <= 0:
                return _waiting_handoff_result(terminal_id, timeout, guard_reason)
            await asyncio.sleep(min(1.0, remaining))
    except Exception as exc:
        return HandoffResult(
            success=False,
            message=f"Handoff wait failed: {str(exc)}",
            output=None,
            terminal_id=terminal_id,
            reason_code="WAIT_OUTCOME_UNKNOWN",
            state=HandoffState.FAILED,
        )


async def _handoff_impl(
    agent_profile: str,
    message: str,
    timeout: int = 600,
    working_directory: Optional[str] = None,
    *,
    runtime_fence: bool = True,
    request_effect: Optional[Dict[str, Any]] = None,
    request_workflow_turn_id: Optional[int] = None,
    replaces_assignment_id: Optional[int] = None,
) -> HandoffResult:
    """Create a child, submit one task, then wait through one resumable slice."""
    start_time = time.time()
    deadline = time.monotonic() + timeout
    terminal_id: Optional[str] = None

    try:
        # This is intentionally before terminal creation, input delivery, and
        # the workflow relation.  A stale sidecar therefore has no initial
        # handoff effect to duplicate after client reinitialization.
        if runtime_fence:
            _fence_privileged_runtime()
        terminal_id, provider = _create_terminal(agent_profile, working_directory)
        ready_timeout = min(120.0, max(0.0, deadline - time.monotonic()))
        if ready_timeout <= 0 or not wait_until_terminal_status(
            terminal_id,
            {TerminalStatus.IDLE, TerminalStatus.COMPLETED},
            timeout=ready_timeout,
        ):
            return HandoffResult(
                success=False,
                message=(
                    f"Terminal {terminal_id} did not reach ready status within "
                    f"the {timeout}-second handoff deadline"
                ),
                output=None,
                terminal_id=terminal_id,
                state=HandoffState.FAILED,
            )

        # A direct handoff is normally consumed by this live MCP call.  Store
        # the parent/child edge before input nevertheless: after a service
        # restart its valid final result can be persisted into the parent's
        # Inbox and trigger that same parent's next model turn.
        parent_terminal_id = os.environ.get("CAO_TERMINAL_ID")
        request_effect_id = request_effect.get("id") if request_effect is not None else None
        registered = False
        if parent_terminal_id:
            registered = (
                register_handoff_child(parent_terminal_id, terminal_id)
                if request_effect is None
                else register_handoff_child(
                    parent_terminal_id,
                    terminal_id,
                    workflow_turn_id=request_workflow_turn_id,
                    workflow_effect_id=request_effect.get("id"),
                    request_message=message,
                    replaces_assignment_id=replaces_assignment_id,
                )
            )
            if not registered and (
                request_effect is not None or get_workflow_status(parent_terminal_id) != "open"
            ):
                return HandoffResult(
                    success=False,
                    message=(
                        "Could not register exact handoff authority"
                        if request_effect is not None
                        else "Parent workflow closed before handoff input could be sent"
                    ),
                    output=None,
                    terminal_id=terminal_id,
                    state=HandoffState.FAILED,
                )
        binding: Optional[str] = None
        delivery: Dict[str, Any] = {}
        direct_payload = _direct_handoff_payload(provider, message)
        try:
            from cli_agent_orchestrator.services.operations_service import (
                workflow_execution_admission_fence,
            )

            with workflow_execution_admission_fence():
                binding = issue_workflow_input_binding(
                    terminal_id,
                    direct_payload,
                    child_assignment_workflow_effect_id=(
                        int(request_effect_id) if request_effect_id is not None else None
                    ),
                )
            if binding is None:
                raise RuntimeError("Could not create handoff child workflow binding")
            if (
                parent_terminal_id
                and request_effect is not None
                and not bind_child_assignment_input_turn(terminal_id, binding)
            ):
                raise RuntimeError("Could not bind handoff child workflow authority")
            delivery = _send_direct_input_handoff(terminal_id, provider, message, binding) or {}
        except Exception:
            retained = (
                get_workflow_input_binding_delivery(
                    terminal_id,
                    binding,
                    expected_payload=direct_payload,
                )
                if binding is not None
                else None
            )
            if retained is not None and retained["accepted"]:
                delivery = retained
            elif parent_terminal_id and registered:
                if request_effect_id is None:
                    cancel_child_assignments_for_terminal(terminal_id)
                    raise
                else:
                    cancelled = cancel_child_assignment_attempt(
                        parent_terminal_id, terminal_id, int(request_effect_id)
                    )
                    if not cancelled and binding is not None:
                        # Queue/provider admission may win after the first
                        # observation.  Cancellation is fenced in the same DB
                        # writer transaction; re-read that winner instead of
                        # reporting a failure for an input now durably owned.
                        retained = get_workflow_input_binding_delivery(
                            terminal_id,
                            binding,
                            expected_payload=direct_payload,
                        )
                        if retained is not None and retained["accepted"]:
                            delivery = retained
                        else:
                            raise
                    else:
                        raise
            else:
                raise
        remaining = max(0, deadline - time.monotonic())
        result = await _await_handoff_impl(terminal_id, timeout=remaining)
        if result.state == HandoffState.WAITING:
            # The initial handoff wait is outside the explicit await_handoff
            # effect sequence. Its known continuation is therefore slice 0.
            result.wait_slice_id = None
            result.next_wait_slice_id = 0
        elif result.state == HandoffState.COMPLETED:
            result.message = (
                f"Successfully handed off to {agent_profile} ({provider}) in "
                f"{time.time() - start_time:.2f}s"
            )
        return result
    except TerminalAdmissionError as exc:
        return HandoffResult(
            success=False,
            message=str(exc),
            output=None,
            terminal_id=terminal_id,
            reason_code=exc.reason_code,
            state=HandoffState.FAILED,
        )
    except Exception as exc:
        return HandoffResult(
            success=False,
            message=f"Handoff failed: {str(exc)}",
            output=None,
            terminal_id=terminal_id,
            state=HandoffState.FAILED,
        )


class _HandoffReplacement(TypedDict, total=False):
    replaces_assignment_id: int


_HandoffTimeout = Annotated[
    int,
    Field(
        description="Maximum time to wait for the agent to complete the task (in seconds)",
        ge=1,
        le=3600,
    ),
]


async def _handoff_with_directory(
    logical_turn_id: int = Field(
        description="Admitted durable workflow logical-turn that owns this handoff"
    ),
    agent_profile: str = Field(
        description='The agent profile to hand off to (e.g., "developer", "analyst")'
    ),
    message: str = Field(description="The message/task to send to the target agent"),
    timeout: _HandoffTimeout = 600,
    working_directory: Annotated[
        Optional[str],
        Field(
            description='Optional working directory where the agent should execute (e.g., "/path/to/workspace/src/Package")'
        ),
    ] = None,
    replaces_assignment_id: Optional[int] = Field(
        default=None,
        description=("Exact fenced assignment replaced by this one-time recovery handoff"),
    ),
) -> HandoffResult:
    """Hand off a task to another agent via CAO terminal and wait for completion.

    This tool allows handing off tasks to other agents by creating a new terminal
    in the same session. It sends the message, waits for completion, and captures the output.

    ## Usage

    Use this tool to hand off tasks to another agent and wait for the results.
    The tool will:
    1. Create a new terminal with the specified agent profile and provider
    2. Set the working directory for the terminal (defaults to supervisor's cwd)
    3. Send the message to the terminal
    4. Monitor until completion
    5. Return the agent's response
    6. Clean up the terminal with /exit

    ## Working Directory

    - By default, agents start in the supervisor's current working directory
    - You can specify a custom directory via working_directory parameter
    - Directory must exist and be accessible

    ## Requirements

    - Must be called from within a CAO terminal (CAO_TERMINAL_ID environment variable)
    - Target session must exist and be accessible
    - If working_directory is provided, it must exist and be accessible

    Args:
        agent_profile: The agent profile for the new terminal
        message: The task/message to send
        timeout: Maximum wait time in seconds
        working_directory: Optional directory path where agent should execute

    Returns:
        HandoffResult with success status, message, and agent output
    """
    replaces_assignment_id = (
        replaces_assignment_id
        if isinstance(replaces_assignment_id, int) and not isinstance(replaces_assignment_id, bool)
        else None
    )
    effect_identity = (
        (agent_profile, message)
        if replaces_assignment_id is None
        else (agent_profile, message, replaces_assignment_id)
    )
    effect = _claim_privileged_effect(logical_turn_id, "handoff", *effect_identity)
    if effect is None:
        rejection = _privileged_effect_rejection(logical_turn_id, "handoff", *effect_identity)
        return HandoffResult(
            success=False,
            message=str(rejection["error"]),
            output=None,
            terminal_id=None,
            reason_code=rejection["reason_code"],
            workflow_state=rejection["workflow_state"],
            state=HandoffState.FAILED,
        )
    execution_terminal, execution_suspended = _suspend_provider_execution(logical_turn_id)
    try:
        replacement: _HandoffReplacement = {}
        if replaces_assignment_id is not None:
            replacement["replaces_assignment_id"] = replaces_assignment_id
        result = await _handoff_impl(
            agent_profile,
            message,
            timeout,
            working_directory,
            runtime_fence=False,
            request_effect=effect,
            request_workflow_turn_id=logical_turn_id,
            **replacement,
        )
    except Exception:
        _finish_privileged_effect(effect, "indeterminate")
        raise
    finally:
        await _resume_provider_execution(execution_terminal, logical_turn_id, execution_suspended)
    _finish_privileged_effect(effect, _delegation_effect_outcome(result))
    return result


async def _handoff_inherited_directory(
    logical_turn_id: int = Field(
        description="Admitted durable workflow logical-turn that owns this handoff"
    ),
    agent_profile: str = Field(
        description='The agent profile to hand off to (e.g., "developer", "analyst")'
    ),
    message: str = Field(description="The message/task to send to the target agent"),
    timeout: _HandoffTimeout = 600,
    replaces_assignment_id: Optional[int] = Field(
        default=None,
        description=("Exact fenced assignment replaced by this one-time recovery handoff"),
    ),
) -> HandoffResult:
    """Hand off a task to another agent via CAO terminal and wait for completion.

    This tool allows handing off tasks to other agents by creating a new terminal
    in the same session. It sends the message, waits for completion, and captures the output.

    ## Usage

    Use this tool to hand off tasks to another agent and wait for the results.
    The tool will:
    1. Create a new terminal with the specified agent profile and provider
    2. Send the message to the terminal (starts in supervisor's current directory)
    3. Monitor until completion
    4. Return the agent's response
    5. Clean up the terminal with /exit

    ## Requirements

    - Must be called from within a CAO terminal (CAO_TERMINAL_ID environment variable)
    - Target session must exist and be accessible

    Args:
        agent_profile: The agent profile for the new terminal
        message: The task/message to send
        timeout: Maximum wait time in seconds

    Returns:
        HandoffResult with success status, message, and agent output
    """
    return await _handoff_with_directory(
        logical_turn_id, agent_profile, message, timeout, None, replaces_assignment_id
    )


handoff = mcp.tool(name="handoff")(
    _handoff_with_directory if ENABLE_WORKING_DIRECTORY else _handoff_inherited_directory
)


@mcp.tool()
async def await_handoff(
    logical_turn_id: int = Field(
        description="Admitted durable workflow logical-turn that owns this handoff recovery"
    ),
    terminal_id: str = Field(description="Durable terminal ID returned by a waiting handoff"),
    timeout: int = Field(
        default=600,
        description="Maximum additional wait slice in seconds",
        ge=1,
        le=3600,
    ),
    wait_slice_id: Annotated[
        int,
        Field(
            description=(
                "Sequential bounded-wait identity within this logical turn. Start at 0; "
                "after a waiting result, retry with its next_wait_slice_id."
            ),
            ge=0,
        ),
    ] = 0,
) -> HandoffResult:
    """Resume waiting for an existing handoff worker without sending it another task.

    A waiting result retains the same terminal_id and returns the exact next
    wait_slice_id. This tool observes the independent child lifecycle, validates
    its final output, and exits it after a successful result. Replaying an exact
    slice is idempotent; a later slice must use the returned sequential identity.
    """
    effect_identity = _await_handoff_effect_identity(terminal_id, wait_slice_id)
    owner_terminal_id = os.environ.get("CAO_TERMINAL_ID")
    if wait_slice_id > 0:
        predecessor_state = (
            get_workflow_effect_state(
                owner_terminal_id,
                logical_turn_id,
                "await_handoff",
                _await_handoff_effect_key(terminal_id, wait_slice_id - 1),
            )
            if owner_terminal_id
            else None
        )
        if predecessor_state not in _AWAIT_HANDOFF_RESUMABLE_EFFECT_STATES:
            return HandoffResult(
                success=False,
                message=(
                    f"Handoff wait slice {wait_slice_id} was not admitted: "
                    f"slice {wait_slice_id - 1} has no durable resumable outcome."
                ),
                output=None,
                terminal_id=terminal_id,
                reason_code="WAIT_SLICE_PREDECESSOR_REQUIRED",
                state=HandoffState.FAILED,
                wait_slice_id=wait_slice_id,
            )
    try:
        effect = _claim_privileged_effect(logical_turn_id, "await_handoff", *effect_identity)
    except SidecarRuntimeRecoveryRequired:
        return _runtime_reconnect_handoff_result(terminal_id)
    if effect is None:
        rejection = _privileged_effect_rejection(logical_turn_id, "await_handoff", *effect_identity)
        if (
            rejection.get("reason_code") == "DUPLICATE_EFFECT"
            and rejection.get("effect_state") in _AWAIT_HANDOFF_RESUMABLE_EFFECT_STATES
        ):
            return _replayed_wait_slice_result(
                terminal_id, wait_slice_id, str(rejection["effect_state"])
            )
        return HandoffResult(
            success=False,
            message=str(rejection["error"]),
            output=None,
            terminal_id=terminal_id,
            reason_code=rejection["reason_code"],
            workflow_state=rejection["workflow_state"],
            state=HandoffState.FAILED,
            wait_slice_id=wait_slice_id,
        )
    execution_terminal, execution_suspended = _suspend_provider_execution(logical_turn_id)
    try:
        result = await _await_handoff_impl(terminal_id, timeout)
        result = _annotate_wait_slice(result, wait_slice_id)
        if not _finish_privileged_effect(effect, _await_handoff_effect_outcome(result)):
            raise RuntimeError("await_handoff effect finalization was not confirmed")
    except Exception:
        _finish_privileged_effect(effect, "indeterminate")
        raise
    finally:
        await _resume_provider_execution(execution_terminal, logical_turn_id, execution_suspended)
    return result


@mcp.tool()
async def submit_handoff_result_v1(
    logical_turn_id: int = Field(
        description="Current admitted workflow turn for this direct-handoff child submission"
    ),
    document: HandoffResultDocumentV1 = Field(
        description="Strict V1 result document; no relation or result identifiers are caller supplied"
    ),
) -> dict[str, object]:
    """Finalize the admitted direct handoff with its authenticated V1 result.

    This local endpoint trusts the bearer capability injected by agentctl to
    identify its managed terminal; it does not authenticate a model or accept
    caller-selected terminal/result identities. The accepted submission atomically records the result,
    completes the child workflow and queues delivery to an eligible parent.
    """
    token = os.environ.get("CAO_TERMINAL_AUTH_TOKEN")
    if not token:
        return {"accepted": False, "error": "terminal structured-result auth is unavailable"}
    try:
        response = requests.post(
            f"{API_BASE_URL}/_internal/delegation-results/handoff-v1",
            headers={"Authorization": f"Bearer {token}"},
            json={"logical_turn_id": logical_turn_id, "document": document.model_dump(mode="json")},
            timeout=5,
        )
    except requests.RequestException as exc:
        return {"accepted": False, "error": f"structured-result submission unavailable: {exc}"}
    if response.status_code >= 400:
        detail = _extract_error_detail(response, "structured-result submission rejected")
        return {"accepted": False, "error": detail}
    try:
        receipt = _response_object(response, "structured result")
        accepted = receipt.get("accepted")
        result_id = receipt.get("result_id")
        if isinstance(accepted, bool) and (
            not accepted or (isinstance(result_id, str) and result_id.strip())
        ):
            return receipt
    except ValueError:
        pass
    return {"accepted": False, "error": "structured-result submission was not confirmed"}


# Implementation function for assign
def _assign_impl(
    agent_profile: str,
    message: str,
    working_directory: Optional[str] = None,
    *,
    reviewer_terminal_id: Optional[str] = None,
    review_revision: Optional[str] = None,
    request_effect: Optional[Dict[str, Any]] = None,
    request_workflow_turn_id: Optional[int] = None,
) -> dict[str, object]:
    """Implementation of assign logic."""
    try:
        reviewer_id = reviewer_terminal_id.strip() if isinstance(reviewer_terminal_id, str) else ""
        reused_reviewer = bool(reviewer_id)
        review_authority: Optional[Dict[str, str]] = None
        if reused_reviewer:
            terminal_id = reviewer_id
            metadata = get_terminal_metadata(terminal_id)
            actual_profile = metadata.get("agent_profile") if metadata is not None else None
            reviewer_profile = actual_profile == "reviewer" or str(actual_profile or "").startswith(
                "reviewer_"
            )
            if (
                metadata is None
                or not reviewer_profile
                or actual_profile != agent_profile
                or metadata.get("runtime_lifecycle") != _LIVE_TERMINAL_LIFECYCLE
                or working_directory is not None
            ):
                return {
                    "success": False,
                    "terminal_id": None,
                    "reviewer_terminal_id": terminal_id,
                    "reason_code": "REVIEWER_REUSE_NOT_ELIGIBLE",
                    "message": ("Existing reviewer is not eligible for an exact bounded rereview"),
                }
        else:
            # A new assignment retains the existing terminal-admission path.
            terminal_id, _ = _create_terminal(agent_profile, working_directory)

        # Guard: wait for the terminal to be genuinely ready before sending
        # the task message. create_terminal() calls provider.initialize() which
        # already waits 30 s for IDLE, but that check can return a false-positive
        # on the pre-existing shell ❯ prompt (zsh/bash) before claude starts.
        # A secondary API-level wait (same as handoff uses) catches that race.
        if not wait_until_terminal_status(
            terminal_id,
            {TerminalStatus.IDLE, TerminalStatus.COMPLETED},
            timeout=60.0,
        ):
            return {
                "success": False,
                "terminal_id": None if reused_reviewer else terminal_id,
                "reviewer_terminal_id": terminal_id if reused_reviewer else None,
                "reason_code": ("REVIEWER_REUSE_NOT_ELIGIBLE" if reused_reviewer else None),
                "message": f"Terminal {terminal_id} did not reach ready status within 60 seconds — agent may not have started",
            }

        # Record the callback expectation before input reaches the worker: a
        # very fast child must never be able to reply before its parent has a
        # durable completion barrier. Top-level assigns have no parent ID and
        # retain their existing fire-and-forget behavior.
        parent_terminal_id = os.environ.get("CAO_TERMINAL_ID")
        request_effect_id = request_effect.get("id") if request_effect is not None else None
        registered = False
        if parent_terminal_id:
            registered = (
                register_child_assignment(parent_terminal_id, terminal_id)
                if request_effect is None
                else register_child_assignment(
                    parent_terminal_id,
                    terminal_id,
                    workflow_turn_id=request_workflow_turn_id,
                    workflow_effect_id=request_effect.get("id"),
                    request_message=message,
                    require_existing_reviewer_attempt=reused_reviewer,
                    requested_review_revision=review_revision,
                )
            )
            if not registered and (
                request_effect is not None or get_workflow_status(parent_terminal_id) != "open"
            ):
                return {
                    "success": False,
                    "terminal_id": None if reused_reviewer else terminal_id,
                    "reviewer_terminal_id": terminal_id if reused_reviewer else None,
                    "reason_code": ("REVIEWER_REUSE_NOT_ELIGIBLE" if reused_reviewer else None),
                    "message": (
                        "Could not register exact assignment authority"
                        if request_effect is not None
                        else "Parent workflow closed before assignment input could be sent"
                    ),
                }
        binding: Optional[str] = None
        delivery: Dict[str, Any] = {}
        direct_payload: Optional[str] = None
        try:
            from cli_agent_orchestrator.services.operations_service import (
                workflow_execution_admission_fence,
            )

            if parent_terminal_id and request_effect_id is not None:
                review_authority = get_child_assignment_request_authority(
                    parent_terminal_id, terminal_id, int(request_effect_id)
                )
                explicit_revision_unbound = bool(
                    review_revision is not None
                    and (
                        review_authority is None
                        or review_authority.get("revision") != review_revision
                        or review_authority.get("revision_source") != "explicit"
                    )
                )
                if explicit_revision_unbound or (reused_reviewer and review_authority is None):
                    cancel_child_assignment_attempt(
                        parent_terminal_id,
                        terminal_id,
                        int(request_effect_id),
                        reason_code="review_authority_unbound",
                    )
                    return {
                        "success": False,
                        "terminal_id": terminal_id,
                        "reviewer_terminal_id": terminal_id if reused_reviewer else None,
                        "reason_code": (
                            "REVIEW_REVISION_UNAVAILABLE"
                            if explicit_revision_unbound
                            else "REVIEWER_REVIEW_AUTHORITY_UNBOUND"
                        ),
                        "message": (
                            "Reviewer could not be bound to the explicitly requested immutable "
                            "revision"
                            if explicit_revision_unbound
                            else "Existing reviewer could not be bound to an exact immutable "
                            "revision"
                        ),
                    }
                if review_authority is not None:
                    message = (
                        f"{_strip_edge_notify_directives(message)}\n\n"
                        "[CAO immutable review authority: "
                        f"attempt_id={review_authority['attempt_id']} "
                        f"subject_id={review_authority['subject_id']} "
                        f"exact_revision={review_authority['revision']}]"
                    )
            direct_payload = _direct_assign_payload(message)
            with workflow_execution_admission_fence():
                binding = issue_workflow_input_binding(
                    terminal_id,
                    direct_payload,
                    child_assignment_workflow_effect_id=(
                        int(request_effect_id) if request_effect_id is not None else None
                    ),
                )
            if binding is None:
                raise RuntimeError("Could not create assigned child workflow binding")
            if (
                parent_terminal_id
                and request_effect is not None
                and not bind_child_assignment_input_turn(terminal_id, binding)
            ):
                raise RuntimeError("Could not bind assigned child workflow authority")
            delivery = _send_direct_input_assign(terminal_id, message, binding) or {}
        except Exception:
            retained = (
                get_workflow_input_binding_delivery(
                    terminal_id,
                    binding,
                    expected_payload=direct_payload,
                )
                if binding is not None
                else None
            )
            if retained is not None and retained["accepted"]:
                delivery = retained
            elif parent_terminal_id and registered:
                if request_effect_id is None:
                    cancel_child_assignments_for_terminal(terminal_id)
                    raise
                else:
                    cancelled = cancel_child_assignment_attempt(
                        parent_terminal_id, terminal_id, int(request_effect_id)
                    )
                    if not cancelled and binding is not None:
                        # Queue/provider admission may win after the first
                        # observation.  Cancellation is fenced in the same DB
                        # writer transaction; re-read that winner instead of
                        # reporting a failure for an input now durably owned.
                        retained = get_workflow_input_binding_delivery(
                            terminal_id,
                            binding,
                            expected_payload=direct_payload,
                        )
                        if retained is not None and retained["accepted"]:
                            delivery = retained
                        else:
                            raise
                    else:
                        raise
            else:
                raise

        result = {
            "success": True,
            "terminal_id": terminal_id,
            "reviewer_reused": reused_reviewer,
            **({"review_attempt": review_authority} if review_authority is not None else {}),
            "message": f"Task assigned to {agent_profile} (terminal: {terminal_id})",
        }
        if delivery.get("queued"):
            result.update(
                {
                    "queued": True,
                    "status": delivery.get("status", "queued_provider_execution"),
                    "reason_code": delivery.get("reason_code") or delivery.get("queue_reason"),
                }
            )
        return result

    except TerminalAdmissionError as e:
        return {
            "success": False,
            "terminal_id": None,
            "message": str(e),
            "reason_code": e.reason_code,
        }
    except Exception as e:
        return {"success": False, "terminal_id": None, "message": f"Assignment failed: {str(e)}"}


def _build_assign_description(enable_sender_id: bool, enable_workdir: bool) -> str:
    """Build the assign tool description based on feature flags."""
    desc = (
        "Assigns a task to another agent without blocking. "
        "The worker calls complete_workflow with its logical turn and final result. "
        "Read the delivered result and acknowledge it after incorporating it."
    )
    if enable_sender_id:
        desc += " The sender's terminal ID will automatically be appended."

    if enable_workdir:
        desc += """

## Working Directory

- By default, agents start in the supervisor's current working directory
- You can specify a custom directory via working_directory parameter
- Directory must exist and be accessible"""

    desc += """

Args:
    agent_profile: Agent profile for the worker terminal
    message: Task scope and expected deliverable"""

    if enable_workdir:
        desc += """
    working_directory: Optional working directory where the agent should execute"""

    desc += """
    reviewer_terminal_id: Optional existing assigned reviewer terminal for one bounded rereview.
        The reviewer profile and parent relation must match and its prior result must be final.
        Omit this to create a new child.
    review_revision: Optional exact full Git commit ID to bind as immutable review authority.
        The server must prove this commit in the review repository or assignment fails closed."""

    desc += """

Returns:
    Dict with success status, worker terminal_id, and message"""

    return desc


_assign_description = _build_assign_description(
    ENABLE_SENDER_ID_INJECTION, ENABLE_WORKING_DIRECTORY
)
_assign_message_field_desc = "Task scope and expected deliverable for the assigned worker."


async def _assign_with_directory(
    logical_turn_id: int = Field(
        description="Admitted durable workflow logical-turn that owns this assignment"
    ),
    agent_profile: str = Field(
        description='The agent profile for the worker agent (e.g., "developer", "analyst")'
    ),
    message: str = Field(description=_assign_message_field_desc),
    working_directory: Annotated[
        Optional[str],
        Field(description="Optional working directory where the agent should execute"),
    ] = None,
    reviewer_terminal_id: Optional[str] = Field(
        default=None,
        description="Existing assigned reviewer terminal to reuse for a bounded rereview",
    ),
    review_revision: Optional[str] = Field(
        default=None,
        description="Exact full Git commit ID for immutable review authority",
    ),
) -> dict[str, object]:
    reviewer_terminal_id = reviewer_terminal_id if isinstance(reviewer_terminal_id, str) else None
    if isinstance(review_revision, str):
        review_revision = review_revision.strip().lower()
        if not _EXACT_REVIEW_REVISION_PATTERN.fullmatch(review_revision):
            return {
                "success": False,
                "terminal_id": None,
                "reason_code": "REVIEW_REVISION_INVALID",
                "message": "review_revision must be an exact full Git commit ID",
            }
    else:
        review_revision = None
    effect_identity = (
        (agent_profile, message)
        if reviewer_terminal_id is None
        else (agent_profile, reviewer_terminal_id, message)
    )
    if review_revision is not None:
        effect_identity = (*effect_identity, review_revision)
    effect = _claim_privileged_effect(logical_turn_id, "assign", *effect_identity)
    if effect is None:
        return _privileged_effect_rejection(logical_turn_id, "assign", *effect_identity)
    try:
        result = _assign_impl(
            agent_profile,
            message,
            working_directory,
            reviewer_terminal_id=reviewer_terminal_id,
            review_revision=review_revision,
            request_effect=effect,
            request_workflow_turn_id=logical_turn_id,
        )
    except Exception:
        _finish_privileged_effect(effect, "indeterminate")
        raise
    _finish_privileged_effect(effect, _delegation_effect_outcome(result))
    return result


async def _assign_inherited_directory(
    logical_turn_id: int = Field(
        description="Admitted durable workflow logical-turn that owns this assignment"
    ),
    agent_profile: str = Field(
        description='The agent profile for the worker agent (e.g., "developer", "analyst")'
    ),
    message: str = Field(description=_assign_message_field_desc),
    reviewer_terminal_id: Optional[str] = Field(
        default=None,
        description="Existing assigned reviewer terminal to reuse for a bounded rereview",
    ),
    review_revision: Optional[str] = Field(
        default=None,
        description="Exact full Git commit ID for immutable review authority",
    ),
) -> dict[str, object]:
    return await _assign_with_directory(
        logical_turn_id, agent_profile, message, None, reviewer_terminal_id, review_revision
    )


assign = mcp.tool(name="assign", description=_assign_description)(
    _assign_with_directory if ENABLE_WORKING_DIRECTORY else _assign_inherited_directory
)


def _assigned_send_receipt(
    continuation: Mapping[str, object], sender_id: str, receiver_id: str
) -> dict[str, object]:
    scheduled_message = continuation.get("message")
    message_id: object = getattr(scheduled_message, "id", None)
    if (
        continuation.get("accepted") is not True
        or "message" not in continuation
        or not isinstance(continuation.get("duplicate"), bool)
        or type(continuation.get("turn_id")) is not int
        or type(continuation.get("assignment_id")) is not int
        or not isinstance(continuation.get("result_id"), str)
        or (scheduled_message is not None and type(message_id) is not int)
    ):
        return {"success": False, "error": "assigned continuation was not confirmed"}
    return {
        "success": True,
        "duplicate": continuation["duplicate"],
        "message_id": message_id,
        "sender_id": sender_id,
        "receiver_id": receiver_id,
        "logical_turn_id": continuation["turn_id"],
        "assignment_id": continuation["assignment_id"],
        "result_id": continuation["result_id"],
        "assigned_child_continuation": True,
    }


# Implementation function for send_message
def _send_message_impl(
    receiver_id: str,
    message: str,
    effect: Optional[Dict[str, Any]] = None,
    logical_turn_id: Optional[int] = None,
) -> Dict[str, Any]:
    """Implementation of send_message logic."""
    from cli_agent_orchestrator.services.operations_service import (
        workflow_execution_admission_fence,
    )

    try:
        sender_id = os.environ.get("CAO_TERMINAL_ID")
        # Auto-inject sender terminal ID suffix when enabled
        if ENABLE_SENDER_ID_INJECTION:
            message += (
                f"\n\n[Message from terminal {sender_id or 'unknown'}. "
                "Use send_message MCP tool for any follow-up work.]"
            )

        if sender_id and effect is not None and logical_turn_id is not None:
            # Managed/assigned callbacks persist their Inbox turn locally.
            # Generic messages use the HTTP API below, whose persistence
            # boundary owns this same cross-process fence.
            with workflow_execution_admission_fence():
                assigned_continuation = schedule_assigned_child_continuation(
                    sender_id,
                    receiver_id,
                    message,
                    workflow_effect_id=effect["id"],
                    workflow_turn_id=logical_turn_id,
                )
                if assigned_continuation.get("managed"):
                    if not assigned_continuation.get("accepted"):
                        return {
                            "success": False,
                            "reason_code": assigned_continuation["reason_code"],
                            "assigned_child_continuation": True,
                            "error": "assigned child continuation was not admitted",
                        }
                    scheduled_message = assigned_continuation.get("message")
                    if scheduled_message is not None:
                        try:
                            inbox_service.check_and_send_pending_messages(receiver_id)
                        except Exception as exc:
                            logger.warning(
                                "Immediate assigned continuation delivery failed: %s", exc
                            )
                    return _assigned_send_receipt(assigned_continuation, sender_id, receiver_id)
                continuation = schedule_managed_handoff_continuation(
                    sender_id, receiver_id, message
                )
                if continuation.get("managed"):
                    if not continuation.get("accepted"):
                        return {
                            "success": False,
                            "reason_code": continuation["reason_code"],
                            "error": "managed handoff continuation was not admitted",
                        }
                    scheduled_message = continuation.get("message")
                    if scheduled_message is not None:
                        try:
                            inbox_service.check_and_send_pending_messages(receiver_id)
                        except Exception as exc:
                            # The persisted Inbox/turn pair is authoritative.  A
                            # later watchdog tick retries the same child turn.
                            logger.warning(
                                "Immediate managed continuation delivery failed: %s", exc
                            )
                    return {
                        "success": True,
                        "duplicate": bool(continuation.get("duplicate")),
                        "message_id": (
                            scheduled_message.id if scheduled_message is not None else None
                        ),
                        "sender_id": sender_id,
                        "receiver_id": receiver_id,
                        "logical_turn_id": continuation["turn_id"],
                        "managed_handoff_continuation": True,
                    }
                # Assigned children may send ordinary progress or coordination
                # messages. Final result authority belongs to their explicit
                # complete_workflow effect, never to the first message that
                # happens to target the assigning parent. This also prevents a
                # nested result, commit notice, or status update from completing
                # the enclosing attempt.
        return _send_to_inbox(receiver_id, message)
    except Exception as e:
        return {"success": False, "error": str(e)}


@mcp.tool()
async def send_message(
    logical_turn_id: int = Field(
        description="Admitted durable workflow logical-turn that owns this inbox write"
    ),
    receiver_id: str = Field(description="Target terminal ID to send message to"),
    message: str = Field(description="Message content to send"),
) -> Dict[str, Any]:
    """Send a message to another terminal's inbox.

    The message will be delivered when the destination terminal is IDLE.
    Messages are delivered in order (oldest first).

    Args:
        receiver_id: Terminal ID of the receiver
        message: Message content to send

    Returns:
        Dict with success status and message details
    """
    effect = _claim_privileged_effect(logical_turn_id, "send_message", receiver_id, message)
    if effect is None:
        rejection = _privileged_effect_rejection(
            logical_turn_id, "send_message", receiver_id, message
        )
        sender_id = os.environ.get("CAO_TERMINAL_ID")
        if rejection.get("reason_code") == "DUPLICATE_EFFECT" and sender_id:
            receipt = schedule_assigned_child_continuation(
                sender_id,
                receiver_id,
                message,
                workflow_turn_id=logical_turn_id,
                replay_effect_key=_workflow_effect_key("send_message", receiver_id, message),
            )
            if receipt.get("duplicate"):
                return _assigned_send_receipt(receipt, sender_id, receiver_id)
        return rejection
    try:
        result = _send_message_impl(receiver_id, message, effect, logical_turn_id)
    except Exception:
        _finish_privileged_effect(effect, "indeterminate")
        raise
    outcome = "completed" if result.get("success") else "indeterminate"
    if not result.get("success") and result.get("assigned_child_continuation"):
        outcome = "not_admitted"
    _finish_privileged_effect(effect, outcome)
    return result


@mcp.tool()
async def acknowledge_assigned_result(
    logical_turn_id: int = Field(
        description="Admitted durable workflow logical-turn that owns this acknowledgement"
    ),
    child_terminal_id: Optional[str] = Field(
        default=None, description="Assigned child terminal whose delivered result is consumed"
    ),
    result_id: Optional[str] = Field(
        default=None, description="Preferred immutable durable result ID"
    ),
) -> Dict[str, Any]:
    """Acknowledge that this parent has incorporated an assigned child's result.

    Call this only after processing the child's Inbox callback.  The durable
    acknowledgement releases the parent's handoff completion barrier; until
    then a delivered callback is retained for at-least-once restart replay.
    """
    parent_terminal_id = os.environ.get("CAO_TERMINAL_ID")
    if not parent_terminal_id:
        return {"success": False, "error": "CAO_TERMINAL_ID is required to acknowledge a child"}
    # FastMCP resolves Field defaults at the transport boundary.  Direct
    # in-process callers used by the compatibility API see FieldInfo objects
    # for omitted arguments, so normalize them before identity comparison.
    child_terminal_id = child_terminal_id if isinstance(child_terminal_id, str) else None
    result_id = result_id if isinstance(result_id, str) else None
    identity = result_id or child_terminal_id
    if not identity:
        return {"success": False, "error": "child_terminal_id or result_id is required"}
    replay = describe_child_assignment_acknowledgement(
        parent_terminal_id, child_terminal_id, result_id
    )
    # A caller that supplies both immutable identities must prove they select
    # one assignment before it can claim an acknowledgement effect.  This
    # keeps a cross-child mismatch entirely inert and prevents the response
    # from echoing an identity that was not mutated.
    if replay.get("reason_code") == "RESULT_IDENTITY_MISMATCH":
        return {
            "success": False,
            "accepted": False,
            **replay,
            "error": "result_id and child_terminal_id do not identify the same assignment.",
        }
    # A same-turn acknowledgement replay has no new privileged side effect;
    # return its durable lifecycle reason before the generic effect dedupe.
    if replay.get("reason_code") == "RESULT_ALREADY_ACKNOWLEDGED" and has_admitted_workflow_turn(
        parent_terminal_id, logical_turn_id
    ):
        return {
            "success": False,
            "accepted": False,
            **replay,
            "error": "The result was already acknowledged; no lifecycle mutation was repeated.",
        }
    if replay.get("reason_code") is not None:
        return {
            "success": False,
            "accepted": False,
            **replay,
            "error": "The result acknowledgement is not eligible in its current durable state.",
        }
    canonical_identity = replay.get("result_id") or replay.get("child_terminal_id") or identity
    effect = _claim_privileged_effect(
        logical_turn_id,
        "acknowledge_assignment",
        str(canonical_identity),
    )
    if effect is None:
        return _privileged_effect_rejection(
            logical_turn_id,
            "acknowledge_assignment",
            str(canonical_identity),
        )
    outcome = acknowledge_child_assignment_result_outcome(
        parent_terminal_id, child_terminal_id, result_id
    )
    _finish_privileged_effect(effect, "completed" if outcome["accepted"] else "not_admitted")
    if not outcome["accepted"]:
        return {
            "success": False,
            "accepted": False,
            **outcome,
            "error": "The result acknowledgement is not eligible in its current durable state.",
        }
    return {
        "success": True,
        "parent_terminal_id": parent_terminal_id,
        "child_terminal_id": outcome.get("child_terminal_id"),
        "result_id": outcome.get("result_id"),
    }


@mcp.tool()
async def retire_completed_child(
    logical_turn_id: int = Field(
        description="Admitted durable workflow turn that owns this assigned-child retirement"
    ),
    child_terminal_id: str = Field(
        description="Acknowledged ordinary assigned child terminal to retire"
    ),
) -> Dict[str, Any]:
    """Retire one fully incorporated ordinary assigned child and its managed worktree.

    This narrow resource-hygiene operation excludes handoffs and verifies the
    immutable result, child workflow, descendant barrier, and metadata before
    it crosses the canonical provider-exit boundary.
    """
    parent_terminal_id = os.environ.get("CAO_TERMINAL_ID")
    if not parent_terminal_id:
        return {"success": False, "error": "CAO_TERMINAL_ID is required"}
    if child_terminal_id == parent_terminal_id:
        return {"success": False, "error": "child_terminal_id must not identify the caller"}

    try:
        effect = _claim_privileged_effect(
            logical_turn_id, "retire_completed_child", child_terminal_id
        )
    except SidecarRuntimeRecoveryRequired:
        return _runtime_reconnect_response(child_terminal_id)
    except SidecarRuntimeIdentityUnavailable:
        return _runtime_identity_unavailable_response(child_terminal_id)
    if effect is None:
        return _privileged_effect_rejection(
            logical_turn_id, "retire_completed_child", child_terminal_id
        )
    runtime_fence = _retirement_runtime_fence(child_terminal_id)
    if runtime_fence is not None:
        return _finish_stale_retirement_boundary(effect, child_terminal_id, runtime_fence)
    fence = claim_completed_assigned_child_retirement(parent_terminal_id, child_terminal_id)
    if not fence["eligible"]:
        _finish_privileged_effect(effect, "rejected")
        return {"success": False, **fence}
    if fence.get("already_retired"):
        return _already_retired_response(effect, child_terminal_id)

    claim_token = fence["claim_token"]
    retiring_supervisor_terminal_id = (
        parent_terminal_id if fence.get("historical_recovery") else None
    )
    if fence.get("exit_dispatch_reserved"):
        # A prior process crossed the durable external-effect boundary.  Its
        # response may have been lost, so this is reconciliation only: never
        # issue a second automatic /exit while the provider is still running.
        try:
            terminal_status, lifecycle = _read_terminal_state(child_terminal_id)
        except Exception as exc:
            _finish_privileged_effect(effect, "indeterminate")
            return {
                "success": False,
                "child_terminal_id": child_terminal_id,
                "status": "exit_dispatch_indeterminate",
                "recoverable": True,
                "error": "child_terminal_unavailable",
                "detail": str(exc),
            }
        if lifecycle == "exited":
            return _finish_retired_child(
                effect,
                child_terminal_id,
                claim_token,
                already_retired=True,
                retiring_supervisor_terminal_id=retiring_supervisor_terminal_id,
            )
        _finish_privileged_effect(effect, "indeterminate")
        return {
            "success": False,
            "child_terminal_id": child_terminal_id,
            "status": "exit_dispatch_indeterminate",
            "recoverable": True,
            "error": "child_retirement_exit_indeterminate",
            "lifecycle": lifecycle,
        }

    try:
        terminal_status, lifecycle = _read_terminal_state(child_terminal_id)
    except Exception as exc:
        release_completed_assigned_child_retirement(child_terminal_id, claim_token)
        _finish_privileged_effect(effect, "indeterminate")
        return {"success": False, "error": "child_terminal_unavailable", "detail": str(exc)}
    if lifecycle == "exited":
        return _finish_retired_child(
            effect,
            child_terminal_id,
            claim_token,
            already_retired=True,
            retiring_supervisor_terminal_id=retiring_supervisor_terminal_id,
        )
    if not terminal_service.is_terminal_quiescent(terminal_status):
        release_completed_assigned_child_retirement(child_terminal_id, claim_token)
        _finish_privileged_effect(effect, "rejected")
        return {"success": False, "error": "child_terminal_not_completed"}
    if lifecycle != "running":
        release_completed_assigned_child_retirement(child_terminal_id, claim_token)
        _finish_privileged_effect(effect, "rejected")
        return {"success": False, "error": "child_terminal_lifecycle_unknown"}
    if not revalidate_completed_assigned_child_retirement(
        parent_terminal_id, child_terminal_id, claim_token
    ):
        release_completed_assigned_child_retirement(child_terminal_id, claim_token)
        _finish_privileged_effect(effect, "rejected")
        return {"success": False, "error": "child_retirement_quiescence_lost"}

    # Provider state is non-transactional, so reread it immediately before
    # crossing /exit.  The durable claim has meanwhile fenced new workflow
    # input and descendants, while this makes a resumed PROCESSING child fail
    # safely instead of being retired on an old lifecycle observation.
    try:
        terminal_status, lifecycle = _read_terminal_state(child_terminal_id)
    except Exception as exc:
        release_completed_assigned_child_retirement(child_terminal_id, claim_token)
        _finish_privileged_effect(effect, "indeterminate")
        return {"success": False, "error": "child_terminal_unavailable", "detail": str(exc)}
    if lifecycle == "exited":
        return _finish_retired_child(
            effect,
            child_terminal_id,
            claim_token,
            already_retired=True,
            retiring_supervisor_terminal_id=retiring_supervisor_terminal_id,
        )
    if not terminal_service.is_terminal_quiescent(terminal_status):
        release_completed_assigned_child_retirement(child_terminal_id, claim_token)
        _finish_privileged_effect(effect, "rejected")
        return {"success": False, "error": "child_terminal_not_completed"}
    if lifecycle != "running":
        release_completed_assigned_child_retirement(child_terminal_id, claim_token)
        _finish_privileged_effect(effect, "rejected")
        return {"success": False, "error": "child_terminal_lifecycle_unknown"}
    runtime_fence = _retirement_runtime_fence(child_terminal_id)
    if runtime_fence is not None:
        return _finish_stale_retirement_boundary(
            effect,
            child_terminal_id,
            runtime_fence,
            claim_token=claim_token,
        )
    if not reserve_completed_assigned_child_retirement_exit(child_terminal_id, claim_token):
        # Do not release this claim: the failed compare-and-mutate may mean a
        # prior process already reserved /exit.  Holding the fence is safer
        # than admitting a new input across an unknown provider outcome.
        _finish_privileged_effect(effect, "indeterminate")
        return {
            "success": False,
            "child_terminal_id": child_terminal_id,
            "status": "exit_dispatch_indeterminate",
            "recoverable": True,
            "error": "child_retirement_exit_reservation_not_confirmed",
        }
    runtime_fence = _retirement_runtime_fence(child_terminal_id)
    if runtime_fence is not None:
        return _finish_stale_retirement_boundary(
            effect,
            child_terminal_id,
            runtime_fence,
            claim_token=claim_token,
            exit_reserved_but_undispatched=True,
        )
    try:
        retired = terminal_service.exit_terminal(child_terminal_id)
    except Exception:
        # A provider exit can raise after an unknown remote outcome.  The
        # durable reservation and quiescence claim remain so a fresh turn can
        # reconcile an exited child but can never issue another automatic exit.
        _finish_privileged_effect(effect, "indeterminate")
        raise
    if not retired:
        # A false provider response is likewise an unknown remote outcome.
        # Keep the reservation and report a recoverable reconciliation state.
        _finish_privileged_effect(effect, "indeterminate")
        return {
            "success": False,
            "child_terminal_id": child_terminal_id,
            "status": "exit_dispatch_indeterminate",
            "recoverable": True,
            "error": "child_retirement_exit_indeterminate",
        }
    return _finish_retired_child(
        effect,
        child_terminal_id,
        claim_token,
        retiring_supervisor_terminal_id=retiring_supervisor_terminal_id,
    )


@mcp.tool()
async def read_delegation_result(
    logical_turn_id: int = Field(description="Current admitted workflow turn for this read"),
    result_id: str = Field(description="Immutable delegation result ID"),
) -> Dict[str, Any]:
    """Read a durable result owned by this parent or produced by this child.

    This is deliberately read-only: it validates current admission but does
    not consume a workflow effect, so replayed reads remain repeatable.
    """
    terminal_id = os.environ.get("CAO_TERMINAL_ID")
    if not terminal_id or not has_admitted_workflow_turn(terminal_id, logical_turn_id):
        return {"success": False, "error": "workflow turn is not admitted"}
    result = get_delegation_result(result_id)
    if result is None:
        return {"success": False, "error": "delegation result not found"}
    if terminal_id not in (result["parent_terminal_id"], result["child_terminal_id"]):
        return {"success": False, "error": "delegation result is not owned by this terminal"}
    return {"success": True, "result": result}


@mcp.tool()
async def complete_workflow(
    logical_turn_id: int = Field(
        description="Admitted durable workflow logical-turn that owns this terminal transition"
    ),
    reason: str = Field(default="", description="Concise terminal completion reason"),
) -> Dict[str, Any]:
    """Complete the admitted workflow turn. Assigned workers put the final deliverable in reason."""
    terminal_id = os.environ.get("CAO_TERMINAL_ID")
    if not terminal_id:
        return {"success": False, "error": "CAO_TERMINAL_ID is required"}
    active_children, failed_children = get_parent_completion_barrier(terminal_id)
    if active_children:
        return {
            "success": False,
            "terminal_id": terminal_id,
            "status": "open",
            "retryable": True,
            "error": "active child completion barrier",
            "active_children": active_children,
            "failed_children": failed_children,
        }
    if is_delegated_child_terminal(terminal_id):
        problem = managed_final_problem(reason)
        if problem is not None:
            return {
                "success": False,
                "accepted": False,
                "reason_code": problem,
                "workflow_state": get_workflow_status(terminal_id),
                "error": "Delegated completion requires a substantive final result.",
            }
    effect = _claim_privileged_effect(logical_turn_id, "complete_workflow", reason)
    if effect is None:
        return _privileged_effect_rejection(logical_turn_id, "complete_workflow", reason)
    try:
        completion_result, _duplicate = create_assigned_child_completion_result_message(
            terminal_id,
            reason or "Assigned child completed without a separate result message.",
            effect["id"],
            logical_turn_id,
        )
        if completion_result is not None:
            try:
                inbox_service.check_and_send_pending_messages(completion_result.receiver_id)
            except Exception as exc:
                # The finalization is durable; startup/watchdog reconciliation
                # reuses this one Inbox row if the immediate parent wake loses
                # the provider-idle boundary.
                logger.warning("Immediate assigned-completion delivery failed: %s", exc)
    except ActiveChildCompletionBarrier as barrier:
        # No completion state crossed the database boundary. Keep this exact
        # logical effect safely reclaimable after the descendant is
        # incorporated, matching the pre-effect fast-path above.
        _finish_privileged_effect(effect, "not_admitted")
        return {
            "success": False,
            "terminal_id": terminal_id,
            "status": "open",
            "retryable": True,
            "error": "active child completion barrier",
            "active_children": barrier.active_children,
            "failed_children": barrier.failed_children,
        }
    except Exception:
        _finish_privileged_effect(effect, "indeterminate")
        raise
    success = set_workflow_terminal_state(
        terminal_id, "terminal", reason or None, require_no_active_children=True
    )
    if success:
        inbox_service.wake_provider_execution_queue()
    if success:
        effect_outcome = "completed"
    else:
        active_children, failed_children = get_parent_completion_barrier(terminal_id)
        effect_outcome = "not_admitted" if active_children else "indeterminate"
    _finish_privileged_effect(effect, effect_outcome)
    retry: Dict[str, Any] = {"retryable": True, "error": "active child completion barrier"}
    if not success and active_children:
        retry.update(active_children=active_children, failed_children=failed_children)
    return {
        "success": success,
        "terminal_id": terminal_id,
        "status": "terminal" if success else "open",
        **(retry if not success else {}),
    }


@mcp.tool()
async def owner_gate_workflow(
    logical_turn_id: int = Field(
        description="Admitted durable workflow logical-turn that owns this owner gate"
    ),
    reason: str = Field(description="Why owner authority is required"),
) -> Dict[str, Any]:
    """Explicitly stop autonomous wakes because this workflow needs its owner."""
    terminal_id = os.environ.get("CAO_TERMINAL_ID")
    if not terminal_id:
        return {"success": False, "error": "CAO_TERMINAL_ID is required"}
    if is_delegated_child_terminal(terminal_id):
        return {
            "success": False,
            "accepted": False,
            "reason_code": "CHILD_NOT_AUTHORIZED",
            "workflow_state": get_workflow_status(terminal_id),
            "error": "Delegated children must return structured blockers to their parent.",
        }
    effect = _claim_privileged_effect(logical_turn_id, "owner_gate_workflow", reason)
    if effect is None:
        return _privileged_effect_rejection(logical_turn_id, "owner_gate_workflow", reason)
    success = set_workflow_terminal_state(terminal_id, "owner_gate", reason)
    if success:
        inbox_service.wake_provider_execution_queue()
    _finish_privileged_effect(effect, "completed" if success else "indeterminate")
    return {
        "success": success,
        "terminal_id": terminal_id,
        "status": "owner_gate",
    }


@mcp.tool()
async def claim_workflow_turn_receipt(
    logical_turn_id: int = Field(
        description="Current logical-turn ID from a CAO workflow input envelope"
    ),
    resume_token: Optional[str] = Field(
        default=None,
        description=(
            "Opaque token returned by the prior successful admission; provide it only when "
            "that admitted model execution was interrupted before its work completed"
        ),
    ),
) -> Dict[str, Any]:
    """Admit the current workflow input before model-dependent work.

    The runtime accepts the ID only when it matches the turn that CAO bound
    immediately before this input was sent. Call this first; only
    ``accepted=true`` owns the supervisor's one logical effect. A false result
    means the delivery was duplicated, stale, or the workflow was closed.
    """
    receiver_terminal_id = os.environ.get("CAO_TERMINAL_ID")
    if not receiver_terminal_id:
        return {"accepted": False, "error": "CAO_TERMINAL_ID is required"}
    effective_resume_token = resume_token if isinstance(resume_token, str) else None
    # The separately protected terminal bearer lets the control plane
    # re-derive this receipt's current resume capability after a proven Codex
    # compaction. It is never returned or stored by this MCP process.
    terminal_auth_token = os.environ.get("CAO_TERMINAL_AUTH_TOKEN")
    admission = claim_or_resume_workflow_turn_receipt(
        receiver_terminal_id,
        logical_turn_id,
        resume_token=effective_resume_token,
        terminal_auth_token=terminal_auth_token,
    )
    return {**admission, "receiver_terminal_id": receiver_terminal_id}


@mcp.tool()
async def fence_managed_attempt(
    logical_turn_id: int = Field(description="Admitted owner workflow turn that owns this fence"),
    assignment_id: int = Field(description="Exact child assignment ID", ge=1),
    attempt_id: str = Field(description="Exact immutable child attempt ID"),
    parent_terminal_id: str = Field(description="Exact parent terminal ID"),
    child_terminal_id: str = Field(description="Exact child terminal ID"),
    request_workflow_effect_id: int = Field(
        description="Exact parent handoff/assign effect ID", ge=1
    ),
    child_workflow_turn_id: int = Field(description="Exact current child workflow turn ID", ge=1),
    reason_code: str = Field(description="Stable uppercase fencing reason code"),
    expected_runtime_generation: str = Field(
        description="Exact child runtime generation observed before fencing"
    ),
    expected_writer_authority_generation: str = Field(
        description="Exact child writer authority generation observed before fencing"
    ),
) -> Dict[str, Any]:
    """Atomically fence one orphaned managed attempt and retire its runtime."""
    owner_terminal_id = os.environ.get("CAO_TERMINAL_ID")
    if (
        not owner_terminal_id
        or not terminal_has_critical_owner_authority(owner_terminal_id)
        or not managed_attempt_fence_caller_is_authorized(
            owner_terminal_id,
            assignment_id=assignment_id,
            parent_terminal_id=parent_terminal_id,
            reason_code=reason_code,
        )
    ):
        return {
            "success": False,
            "accepted": False,
            "reason_code": "MANAGED_ATTEMPT_FENCE_CALLER_SCOPE_MISMATCH",
        }
    identity = (
        assignment_id,
        attempt_id,
        parent_terminal_id,
        child_terminal_id,
        request_workflow_effect_id,
        child_workflow_turn_id,
        reason_code,
        expected_runtime_generation,
        expected_writer_authority_generation,
    )
    effect = _claim_privileged_effect(logical_turn_id, "fence_managed_attempt", *identity)
    if effect is None:
        lifecycle = get_managed_attempt_lifecycle(assignment_id=assignment_id)
        if (
            lifecycle is not None
            and lifecycle.get("state") == "fenced"
            and managed_attempt_fence_identity_matches(
                lifecycle,
                assignment_id=assignment_id,
                attempt_id=attempt_id,
                parent_terminal_id=parent_terminal_id,
                child_terminal_id=child_terminal_id,
                request_workflow_effect_id=request_workflow_effect_id,
                child_workflow_turn_id=child_workflow_turn_id,
                reason_code=reason_code,
                expected_runtime_generation=expected_runtime_generation,
                expected_writer_authority_generation=expected_writer_authority_generation,
            )
        ):
            return {"success": True, "accepted": True, "duplicate": True, **lifecycle}
        return _privileged_effect_rejection(logical_turn_id, "fence_managed_attempt", *identity)
    try:
        result = managed_attempt_service.fence_managed_attempt(
            caller_terminal_id=owner_terminal_id,
            assignment_id=assignment_id,
            attempt_id=attempt_id,
            parent_terminal_id=parent_terminal_id,
            child_terminal_id=child_terminal_id,
            request_workflow_effect_id=request_workflow_effect_id,
            child_workflow_turn_id=child_workflow_turn_id,
            reason_code=reason_code,
            expected_runtime_generation=expected_runtime_generation,
            expected_writer_authority_generation=expected_writer_authority_generation,
        )
    except Exception as exc:
        _finish_privileged_effect(effect, "rejected")
        return {
            "success": False,
            "accepted": False,
            "reason_code": getattr(exc, "reason_code", "MANAGED_ATTEMPT_FENCE_FAILED"),
        }
    _finish_privileged_effect(
        effect, "completed" if result.get("state") == "fenced" else "indeterminate"
    )
    return {"success": result.get("state") == "fenced", **result}


# Keep Markdown as plain text and errors as unwrapped objects on the wire.
@mcp.tool(description=LOAD_SKILL_TOOL_DESCRIPTION, output_schema=None)
async def load_skill(
    name: str = Field(description="Name of the skill to retrieve"),
) -> str | dict[str, object]:
    """Retrieve skill content from cao-server."""
    return _load_skill_impl(name)


def main():
    """Main entry point for the MCP server."""
    if os.name == "nt":
        # requests also consults the Windows registry. Keep private MCP traffic
        # on loopback even when Internet access needs a system proxy.
        bypass = os.environ.get("NO_PROXY", "").split(",")
        os.environ["NO_PROXY"] = ",".join(
            dict.fromkeys([*filter(None, bypass), "localhost", "127.0.0.1", "::1"])
        )
    mcp.run()


if __name__ == "__main__":
    main()
