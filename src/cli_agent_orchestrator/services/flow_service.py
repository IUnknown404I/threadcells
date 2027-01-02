"""Flow service for scheduled agent sessions."""

import hashlib
import json
import logging
import subprocess
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime, timedelta
from pathlib import Path
from typing import Dict, List, Tuple

import frontmatter
from apscheduler.triggers.cron import CronTrigger

from cli_agent_orchestrator.clients.database import create_flow as db_create_flow
from cli_agent_orchestrator.clients.database import delete_flow as db_delete_flow
from cli_agent_orchestrator.clients.database import get_flow as db_get_flow
from cli_agent_orchestrator.clients.database import get_flows_to_run as db_get_flows_to_run
from cli_agent_orchestrator.clients.database import list_flows as db_list_flows
from cli_agent_orchestrator.clients.database import (
    project_ready_for_flow,
)
from cli_agent_orchestrator.clients.database import update_flow_enabled as db_update_flow_enabled
from cli_agent_orchestrator.clients.database import update_flow_next_run as db_update_flow_next_run
from cli_agent_orchestrator.clients.database import (
    update_flow_run_times as db_update_flow_run_times,
)
from cli_agent_orchestrator.constants import CAO_HOME_DIR, DEFAULT_PROVIDER
from cli_agent_orchestrator.models.flow import Flow
from cli_agent_orchestrator.models.provider_selection import (
    PORTABLE_PROFILES,
    LaunchSelection,
    selection_args,
)
from cli_agent_orchestrator.services import project_service
from cli_agent_orchestrator.services.terminal_service import create_terminal, send_input
from cli_agent_orchestrator.utils.platform_locks import lock_exclusive, open_lock
from cli_agent_orchestrator.utils.template import render_template
from cli_agent_orchestrator.utils.terminal import generate_session_name

logger = logging.getLogger(__name__)


def _get_next_run_time(cron_expression: str) -> datetime:
    """Calculate next run time from cron expression."""
    trigger = CronTrigger.from_crontab(cron_expression)
    next_time = trigger.get_next_fire_time(
        None, datetime.now(trigger.timezone) + timedelta(microseconds=1)
    )
    if next_time is None:
        raise ValueError(
            f"Could not calculate next run time for cron expression: {cron_expression}"
        )
    if not isinstance(next_time, datetime):
        raise ValueError("Cron trigger returned an invalid next run time")
    return next_time


def _parse_flow_file(file_path: Path) -> Tuple[Dict, str]:
    """Parse flow file and return metadata and prompt template.

    Returns:
        Tuple of (metadata dict, prompt template string)
    """
    if not file_path.exists():
        raise ValueError(f"Flow file not found: {file_path}")

    with open(file_path, "r", encoding="utf-8-sig") as f:
        post = frontmatter.load(f)

    return post.metadata, post.content


def add_flow(file_path: str, project_context: dict[str, str] | None = None) -> Flow:
    """Add flow from file."""
    try:
        path = Path(file_path).resolve()
        metadata, prompt = _parse_flow_file(path)

        # Validate required fields
        required_fields = ["name", "schedule", "agent_profile"]
        for field in required_fields:
            if field not in metadata:
                raise ValueError(f"Missing required field: {field}")

        name = metadata["name"]
        schedule = metadata["schedule"]
        agent_profile = metadata["agent_profile"]
        provider = metadata.get(
            "provider", DEFAULT_PROVIDER
        )  # Optional, defaults to DEFAULT_PROVIDER
        script = metadata.get("script", "")  # Optional
        if not prompt.strip():
            raise ValueError("Flow prompt must not be empty")
        selection = None
        # Never infer an override from a legacy database row: its provider may
        # simply be the historical CLI default, unrelated to the profile.
        if "provider" in metadata and agent_profile in PORTABLE_PROFILES:
            selection = LaunchSelection(provider_override=True)
        if "selection" in metadata:
            from cli_agent_orchestrator.services.control_plane_registry import (
                RegistryConflictError,
                RegistryNotFoundError,
                resolve_launch,
            )

            selection = LaunchSelection.model_validate(metadata["selection"])
            if not selection.provider_override or not metadata.get("provider"):
                raise ValueError("Flow selection requires an explicit provider")
            try:
                resolve_launch(agent_profile, provider, selection=selection)
            except (RegistryNotFoundError, RegistryConflictError, ValueError) as exc:
                raise ValueError(
                    "Check the flow profile, provider, model and reasoning level"
                ) from exc
        project_id = metadata.get("project_id")
        project_name = metadata.get("project_name")
        project_path = metadata.get("project_path")
        project_description = metadata.get("project_description")
        if project_context is not None:
            project_id = project_context["id"]
            project_name = project_context["name"]
            project_path = project_context["path"]
            project_description = project_context.get("description")
        elif project_id:
            # CLI-created flow files receive the same authoritative resolution
            # as the HTTP/UI path before their historical context is persisted.
            _, resolved_context = project_service.launch_context(str(project_id))
            assert resolved_context is not None
            project_name = resolved_context["name"]
            project_path = resolved_context["path"]
            project_description = resolved_context.get("description")

        # Validate cron expression and calculate next run
        try:
            next_run = _get_next_run_time(schedule)
        except Exception as e:
            raise ValueError(f"Invalid cron expression '{schedule}': {e}")

        # Create flow in database
        flow = db_create_flow(
            name=name,
            file_path=str(path),
            schedule=schedule,
            agent_profile=agent_profile,
            provider=provider,
            script=script,
            next_run=next_run,
            project_id=project_id,
            project_name=project_name,
            project_path=project_path,
            project_description=project_description,
            selection_json=selection.model_dump_json(exclude_none=True) if selection else None,
        )

        logger.info(f"Added flow: {name}")
        return flow

    except Exception as e:
        logger.error(f"Failed to add flow from {file_path}: {e}")
        raise


def _enrich_flow_with_prompt(flow: Flow) -> Flow:
    """Read the prompt template from the flow file and attach it."""
    try:
        _, prompt = _parse_flow_file(Path(flow.file_path))
        flow.prompt_template = prompt.strip()
    except Exception:
        flow.prompt_template = None
    return flow


def list_flows() -> List[Flow]:
    """List all flows."""
    return [_enrich_flow_with_prompt(f) for f in db_list_flows()]


def get_flow(name: str) -> Flow:
    """Get flow by name."""
    flow = db_get_flow(name)
    if not flow:
        raise FlowNotFoundError(f"Flow '{name}' not found")
    return _enrich_flow_with_prompt(flow)


class FlowNotFoundError(ValueError):
    pass


class FlowProjectNotReady(ValueError):
    """Git source is not ready for isolated scheduled work."""


class FlowBusyError(RuntimeError):
    pass


@contextmanager
def _flow_lock(name: str) -> Iterator[None]:
    # Share a lock across CLI, manual requests and scheduler processes. An OS
    # handle is released on crash, so a failed run cannot strand a DB lease.
    folder = CAO_HOME_DIR / "flow-locks"
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    with open_lock(folder / (hashlib.sha256(name.encode()).hexdigest() + ".lock")) as handle:
        try:
            lock_exclusive(handle)
        except BlockingIOError as exc:
            raise FlowBusyError("This flow is already starting") from exc
        yield


def remove_flow(name: str) -> bool:
    """Remove flow."""
    with _flow_lock(name):
        if not db_delete_flow(name):
            raise FlowNotFoundError(f"Flow '{name}' not found")
        logger.info(f"Removed flow: {name}")
        return True


def disable_flow(name: str) -> bool:
    """Disable flow."""
    with _flow_lock(name):
        if not db_update_flow_enabled(name, enabled=False):
            raise FlowNotFoundError(f"Flow '{name}' not found")
        logger.info(f"Disabled flow: {name}")
        return True


def enable_flow(name: str) -> bool:
    """Enable flow and recalculate next_run."""
    with _flow_lock(name):
        flow = get_flow(name)

        # Recalculate next_run from now
        next_run = _get_next_run_time(flow.schedule)

        if not db_update_flow_enabled(name, enabled=True, next_run=next_run):
            raise ValueError(f"Failed to enable flow '{name}'")

        logger.info(f"Enabled flow: {name}")
        return True


def run_due_flow(due: Flow) -> bool:
    """Recheck a scheduler snapshot after any concurrent manual run or pause."""
    try:
        with _flow_lock(due.name):
            current = db_get_flow(due.name)
            if (
                not current
                or not current.enabled
                or current.next_run is None
                or current.next_run != due.next_run
                or current.file_path != due.file_path
                or current.next_run > datetime.now(current.next_run.tzinfo)
            ):
                return False
            return _execute(current, scheduled=True)
    except FlowBusyError:
        return False


def execute_flow(name: str) -> bool:
    """Explicit manual launch, including a paused schedule."""
    with _flow_lock(name):
        flow = db_get_flow(name)
        if not flow:
            raise FlowNotFoundError(f"Flow '{name}' not found")
        return _execute(flow)


def _project(flow: Flow) -> tuple[str | None, dict[str, str] | None]:
    if not flow.project_id:
        return flow.project_path or None, None
    path, context = project_service.launch_context(flow.project_id)
    if not context or not path or (flow.project_path and Path(flow.project_path) != Path(path)):
        raise project_service.ProjectResolutionError(
            "The project directory changed. Recreate the flow for the new directory."
        )
    if not project_ready_for_flow(path):
        raise FlowProjectNotReady(
            "Check Git HEAD and commit or stash local changes before running this flow"
        )
    return path, context


def _execute(flow: Flow, *, scheduled: bool = False) -> bool:
    name = flow.name
    try:
        logger.info("Executing flow: %s", name)
        file_path = Path(flow.file_path)
        _, prompt_template = _parse_flow_file(file_path)
        if not prompt_template.strip():
            raise ValueError("Flow prompt must not be empty")
        working_directory, flow_context = _project(flow)

        # Plain prompts may contain literal [[links]]. Only script-backed flows
        # should interpolate template variables.
        rendered_prompt = prompt_template
        if flow.script:
            script_path = Path(flow.script)
            if not script_path.is_absolute():
                script_path = file_path.parent / script_path

            if not script_path.exists():
                raise ValueError(f"Script not found: {script_path}")

            result = subprocess.run([str(script_path)], capture_output=True, text=True, timeout=30)

            if result.returncode != 0:
                raise ValueError(f"Script failed with exit code {result.returncode}")

            # Parse JSON output
            try:
                output = json.loads(result.stdout)
            except json.JSONDecodeError as e:
                raise ValueError(f"Script output is not valid JSON: {e}")

            if not isinstance(output, dict) or not isinstance(output.get("execute"), bool):
                raise ValueError("Script output requires a boolean 'execute' field")

            variables = output.get("output")
            if not isinstance(variables, dict):
                raise ValueError("Script output requires an 'output' object")
            if not output["execute"]:
                db_update_flow_run_times(
                    name, last_run=datetime.now(), next_run=_get_next_run_time(flow.schedule)
                )
                logger.info("Flow %s: skipped (execute=false)", name)
                return False
            rendered_prompt = render_template(prompt_template, variables)
            # A poll script can take up to 30 seconds; resolve again before launch.
            working_directory, flow_context = _project(flow)
        session_name = generate_session_name()
        selection = flow.selection
        if selection is not None:
            from cli_agent_orchestrator.services.control_plane_registry import (
                initialize_control_plane_registries,
                registry_is_initialized,
            )

            if not registry_is_initialized():
                initialize_control_plane_registries()
        terminal = create_terminal(
            session_name=session_name,
            provider=flow.provider,
            agent_profile=flow.agent_profile,
            new_session=True,
            working_directory=working_directory,
            project_context=flow_context,
            **selection_args(selection),
        )

        # Scheduled prompts use the same durable workflow/provider admission
        # as UI and CAO transports, so a full execution pool retains the turn.
        from cli_agent_orchestrator.clients.database import queue_workflow_input_for_provider
        from cli_agent_orchestrator.services import inbox_service, workflow_service
        from cli_agent_orchestrator.services.operations_service import AdmissionDenied

        prepared = workflow_service.prepare_external_input(terminal.id, rendered_prompt)
        if prepared.get("accepted") is False:
            raise RuntimeError(
                "Scheduled flow terminal could not accept provider workflow input: "
                f"{prepared.get('reason_code', 'unknown')}"
            )
        turn_id = prepared["turn_id"]
        if prepared["queued"]:
            inbox_service.wake_provider_execution_queue()
        else:
            try:
                sent = send_input(
                    terminal.id,
                    workflow_service.admission_message(rendered_prompt, turn_id),
                    logical_turn_id=turn_id,
                )
                if not sent:
                    raise RuntimeError("Provider did not accept the flow input")
            except Exception as exc:
                # A fresh ConPTY may not yet accept bracketed paste. As in the
                # composer, retry only when the same unreceipted turn is retained.
                reason = (
                    exc.reason_code
                    if isinstance(exc, AdmissionDenied)
                    else "PROVIDER_TRANSPORT_RETRY_PENDING"
                )
                if not queue_workflow_input_for_provider(
                    terminal.id, turn_id, rendered_prompt, reason
                ):
                    raise
                inbox_service.wake_provider_execution_queue()
        db_update_flow_run_times(
            name, last_run=datetime.now(), next_run=_get_next_run_time(flow.schedule)
        )

        logger.info(f"Flow {name}: launched session {session_name}")
        return True

    except Exception as e:
        # A scheduled failure must not hot-loop every daemon tick. Preserve the
        # previous truthful last_run and advance only the next attempt.
        try:
            if scheduled:
                db_update_flow_next_run(name, _get_next_run_time(flow.schedule))
        except Exception:
            logger.warning("Flow %s next-run recovery failed", name)
        logger.error(f"Flow {name} failed: {e}", exc_info=True)
        raise


def get_flows_to_run() -> List[Flow]:
    """Get flows that should run now."""
    return db_get_flows_to_run()
