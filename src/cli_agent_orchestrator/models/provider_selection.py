"""Optional, per-launch provider choices for portable built-in profiles."""

from __future__ import annotations

import re
import sys
from typing import Literal, Self, TypedDict, get_args

from pydantic import BaseModel, ConfigDict, Field, StrictBool, model_validator

from cli_agent_orchestrator.constants import CAO_HOME_DIR
from cli_agent_orchestrator.providers.connections import DEEPSEEK_IDS, DEEPSEEK_MODELS

# Insertion order is also the order of the launch picker.
BUILTIN_ROLES = {
    "supervisor": "supervisor",
    "developer": "developer",
    "reviewer": "reviewer",
    "investigator": "reviewer",
    "architect": "reviewer",
    "frontend": "developer",
}
PORTABLE_PROFILES = {**BUILTIN_ROLES, "code_supervisor": "supervisor"}
COORDINATORS = frozenset(name for name, role in PORTABLE_PROFILES.items() if role == "supervisor")


MODEL_ID = r"^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,95}$"


def codex_default_model() -> str | None:
    """Optional local preference for portable roles. Never edit the user's Codex config."""
    try:
        path = CAO_HOME_DIR / "codex-model.txt"
        if path.is_symlink() or not path.is_file():
            return None
        with path.open(encoding="utf-8-sig") as source:
            value = source.read(100)
    except (OSError, UnicodeError):
        return None
    model = value.strip()
    return model if len(value) < 100 and re.fullmatch(MODEL_ID, model) else None


ReasoningLevel = Literal[
    "minimal", "low", "medium", "high", "xhigh", "max", "ultra", "persistent", "none"
]
CODEX_LEVELS: tuple[str, ...] = tuple(x for x in get_args(ReasoningLevel) if x != "none")


def reasoning_levels(provider: str, model: str | None) -> tuple[str, ...]:
    if provider == "antigravity":
        # Keep saved flows readable even if the account catalog changes.
        return ("none", "low", "medium", "high", "xhigh", "max")
    if provider == "codex":
        return CODEX_LEVELS
    if provider in DEEPSEEK_IDS:
        return ("low", "high", "max")
    if provider != "claude_code":
        return ()
    name = (model or "").lower().removeprefix("claude-")
    common = ("low", "medium", "high")
    if name in ("", "sonnet", "opus"):
        return common + ("max",)
    if re.match(r"^(opus-4-6|sonnet-4-6)(?:-|$)", name):
        return common + ("max",)
    if re.match(r"^(opus-(4-[789]|[5-9])|sonnet-[5-9]|haiku-5-5|fable)(?:-|$)", name):
        return common + ("xhigh", "max")
    return ()


class AgentChoice(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    provider: Literal[
        "codex",
        "claude_code",
        "model_api",
        "deepseek_api",
        "deepseek_harness",
        "antigravity",
        "gemini_cli",
        "copilot_cli",
        "opencode_cli",
        "kiro_cli",
        "kimi_cli",
        "q_cli",
    ]
    reasoning_level: ReasoningLevel | None = None
    model: str | None = Field(default=None, pattern=MODEL_ID)

    @model_validator(mode="after")
    def valid_model(self) -> Self:
        if self.reasoning_level:
            if self.reasoning_level not in reasoning_levels(self.provider, self.model):
                raise ValueError("Unsupported reasoning level for provider")
        if self.provider == "model_api":
            from cli_agent_orchestrator.providers.model_api import IDENTITY

            if not self.model or not re.fullmatch(IDENTITY, self.model):
                raise ValueError("Choose a saved model connection")
        if self.provider == "kimi_cli" and sys.platform != "linux":
            raise ValueError("Managed Kimi CLI requires Linux")
        if self.provider in DEEPSEEK_IDS and self.model and self.model not in DEEPSEEK_MODELS:
            raise ValueError("Unsupported DeepSeek model")
        return self

    @property
    def effective_model(self) -> str | None:
        if self.provider in DEEPSEEK_IDS and self.model is None:
            return DEEPSEEK_MODELS[0]
        if self.provider == "codex" and self.model is None:
            return codex_default_model()
        return self.model


class LaunchSelection(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    provider_override: StrictBool = False
    reasoning_level: ReasoningLevel | None = None
    model: str | None = Field(default=None, max_length=96)
    team: dict[Literal["developer", "reviewer"], AgentChoice] = Field(default_factory=dict)

    @model_validator(mode="after")
    def explicit_choice(self) -> Self:
        if not self.provider_override and (
            self.team or self.model is not None or self.reasoning_level
        ):
            raise ValueError("An explicit provider selection is required")
        return self

    def choice(self, provider: str) -> AgentChoice:
        return AgentChoice.model_validate(
            {"provider": provider, "model": self.model, "reasoning_level": self.reasoning_level}
        )


class SelectionArgs(TypedDict, total=False):
    selection: LaunchSelection


def selection_args(selection: LaunchSelection | None) -> SelectionArgs:
    return {} if selection is None or not selection.provider_override else {"selection": selection}


class InvalidProviderSelection(ValueError):
    def __init__(self) -> None:
        super().__init__("INVALID_PROVIDER_SELECTION")
