"""Optional, per-launch provider choices for portable built-in profiles."""

from __future__ import annotations

from typing import Literal, Self, TypedDict

from pydantic import BaseModel, ConfigDict, Field, StrictBool, model_validator

from cli_agent_orchestrator.providers.connections import DEEPSEEK_IDS, DEEPSEEK_MODELS

PORTABLE_PROFILES = {
    "code_supervisor": "supervisor",
    "developer": "developer",
    "reviewer": "reviewer",
}


class AgentChoice(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    provider: Literal["codex", "claude_code", "deepseek_api", "deepseek_harness"]
    model: str | None = Field(default=None, pattern=r"^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,95}$")

    @model_validator(mode="after")
    def valid_model(self) -> Self:
        if self.provider in DEEPSEEK_IDS and self.model and self.model not in DEEPSEEK_MODELS:
            raise ValueError("Unsupported DeepSeek model")
        return self

    @property
    def effective_model(self) -> str | None:
        if self.provider in DEEPSEEK_IDS and self.model is None:
            return DEEPSEEK_MODELS[0]
        return self.model


class LaunchSelection(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    provider_override: StrictBool = False
    model: str | None = Field(default=None, max_length=96)
    team: dict[Literal["developer", "reviewer"], AgentChoice] = Field(default_factory=dict)

    @model_validator(mode="after")
    def explicit_choice(self) -> Self:
        if not self.provider_override and (self.team or self.model is not None):
            raise ValueError("An explicit provider selection is required")
        return self

    def choice(self, provider: str) -> AgentChoice:
        return AgentChoice.model_validate({"provider": provider, "model": self.model})


class SelectionArgs(TypedDict, total=False):
    selection: LaunchSelection


def selection_args(selection: LaunchSelection | None) -> SelectionArgs:
    return {} if selection is None or not selection.provider_override else {"selection": selection}


class InvalidProviderSelection(ValueError):
    def __init__(self) -> None:
        super().__init__("INVALID_PROVIDER_SELECTION")
