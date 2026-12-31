"""Process identities shared by the terminal backends."""

from collections.abc import Mapping
from dataclasses import dataclass


@dataclass(frozen=True)
class PaneDeliveryTarget:
    """One positively identified terminal pane suitable for control delivery."""

    pane_id: str
    current_command: str


@dataclass(frozen=True)
class RuntimePaneTarget:
    """Exact process-backed pane identity used for control delivery and retirement."""

    pane_id: str
    pane_pid: int
    current_command: str
    terminal_id: str
    runtime_generation: str
    process_start_ticks: int
    generation_inherited: bool = True
    process_group_id: int | None = None
    process_session_id: int | None = None


def matches_runtime_target(terminal: Mapping[str, object], target: RuntimePaneTarget) -> bool:
    durable_identity = (
        terminal.get("runtime_pane_id"),
        terminal.get("runtime_pane_pid"),
        terminal.get("runtime_generation"),
        terminal.get("runtime_process_start_ticks"),
    )
    observed_identity = (
        target.pane_id,
        target.pane_pid,
        target.runtime_generation,
        target.process_start_ticks,
    )
    origin = terminal.get("runtime_generation_origin")
    return (
        target.terminal_id == terminal.get("id")
        and all(value not in (None, "") for value in durable_identity)
        and durable_identity == observed_identity
        and origin in {"launch", "reconciled"}
        and ((origin == "launch") == bool(target.generation_inherited))
    )


class PaneTargetError(RuntimeError):
    """A fail-closed exact-pane inventory result."""

    def __init__(self, reason_code: str, message: str):
        super().__init__(message)
        self.reason_code = reason_code
