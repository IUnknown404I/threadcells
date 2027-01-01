"""Named, immutable Chat Completions connections with explicit tool checks."""

from __future__ import annotations

import json
import re
import secrets
from typing import Any, Self
from urllib.parse import urlsplit

import httpx
from pydantic import BaseModel, ConfigDict, Field, SecretStr, model_validator

from cli_agent_orchestrator.providers import connections as store
from cli_agent_orchestrator.providers.connections import ConnectionFailure
from cli_agent_orchestrator.providers.contracts import (
    AuthenticationState,
    ProviderPreflight,
    ProviderState,
)

# A cloud key can only go to the vendor selected when it was entered.
CLOUD = {
    "openai": "https://api.openai.com/v1",
    "anthropic": "https://api.anthropic.com/v1",
    "gemini": "https://generativelanguage.googleapis.com/v1beta/openai",
    "mistral": "https://api.mistral.ai/v1",
    "openrouter": "https://openrouter.ai/api/v1",
    "groq": "https://api.groq.com/openai/v1",
    "xai": "https://api.x.ai/v1",
    "moonshot": "https://api.moonshot.ai/v1",
}
LOCAL = {"ollama", "lmstudio", "local"}
IDENTITY = r"model-[a-f0-9]{24}"


class ModelConnection(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid", frozen=True)
    vendor: str
    name: str = Field(min_length=1, max_length=64)
    model: str = Field(pattern=r"^[A-Za-z0-9][A-Za-z0-9_./:@+-]{0,159}$")
    endpoint: str = Field(default="", max_length=180)
    api_key: SecretStr = Field(default=SecretStr(""), repr=False)

    @model_validator(mode="after")
    def validate_target(self) -> Self:
        key = self.api_key.get_secret_value()
        if (
            not self.name.strip()
            or not self.name.isprintable()
            or not re.fullmatch(r"[!-~]{0,2048}", key)
        ):
            raise ValueError("Invalid connection")
        if self.vendor in CLOUD:
            if self.endpoint or not key:
                raise ValueError("Select a vendor and enter its API key")
        elif self.vendor in LOCAL:
            url = urlsplit(self.endpoint)
            if not (
                re.fullmatch(
                    r"http://(?:127\.0\.0\.1|localhost|\[::1\]):[0-9]{1,5}(?:/[A-Za-z0-9_-]+)*/?",
                    self.endpoint,
                )
                and url.port
                and url.port != 0
            ):
                raise ValueError("Use a local HTTP endpoint with an explicit port")
        else:
            raise ValueError("Unsupported API vendor")
        return self

    @property
    def base_url(self) -> str:
        return (
            CLOUD.get(
                self.vendor, self.endpoint.replace("http://localhost:", "http://127.0.0.1:")
            ).rstrip("/")
            + "/"
        )

    def output_limit(self) -> dict[str, int]:
        if self.vendor in LOCAL:
            return {}
        return {"max_completion_tokens" if self.vendor == "openai" else "max_tokens": 4096}

    def client(self) -> httpx.AsyncClient:
        key = self.api_key.get_secret_value()
        return httpx.AsyncClient(
            base_url=self.base_url,
            headers={"Authorization": "Bearer " + key} if key else {},
            timeout=httpx.Timeout(120, connect=8),
            follow_redirects=False,
            trust_env=self.vendor in CLOUD,
        )

    def public(self, identity: str) -> dict[str, str]:
        return {
            "id": identity,
            "name": self.name,
            "model": self.model,
            "vendor": self.vendor,
            "endpoint": self.endpoint,
            "label": f"{self.name} · {self.model}",
        }


def load(identity: str) -> ModelConnection:
    if not re.fullmatch(IDENTITY, identity):
        raise ConnectionFailure("INVALID_PROVIDER_SELECTION")
    try:
        return ModelConnection.model_validate_json(
            store._load(store._directory() / (identity + ".model"))
        )
    except Exception:
        raise ConnectionFailure("MODEL_CONNECTION_UNAVAILABLE") from None


def entries() -> list[dict[str, str]]:
    result = []
    for path in store._directory().glob("model-*.model"):
        try:
            result.append(load(path.stem).public(path.stem))
        except ConnectionFailure:
            continue
    return sorted(result, key=lambda row: (row["name"].casefold(), row["id"]))


def save(spec: ModelConnection) -> dict[str, str]:
    identity = "model-" + secrets.token_hex(12)
    body = spec.model_dump(exclude={"api_key"})
    body["api_key"] = spec.api_key.get_secret_value()
    store._store(store._directory(create=True) / (identity + ".model"), json.dumps(body).encode())
    return spec.public(identity)


def remove(identity: str) -> None:
    if not re.fullmatch(IDENTITY, identity):
        raise ConnectionFailure("INVALID_PROVIDER_SELECTION")
    (store._directory() / (identity + ".model")).unlink(missing_ok=True)


def status() -> ProviderPreflight:
    models = tuple(entry["id"] for entry in entries())
    return ProviderPreflight(
        installed=True,
        state=ProviderState.CONNECTED if models else ProviderState.NOT_CONFIGURED,
        authentication=(
            AuthenticationState.AUTHENTICATED if models else AuthenticationState.NOT_AUTHENTICATED
        ),
        models=models,
        message="Saved model connections" if models else "Add an API or a local model",
    )


async def verify(spec: ModelConnection) -> None:
    """Check a real tool call without sending workspace data or executing any tool."""
    probe: dict[str, Any] = {
        "model": spec.model,
        "messages": [
            {
                "role": "user",
                "content": "Call the check_connection function now with no arguments. Do not answer in text.",
            }
        ],
        "tools": [
            {
                "type": "function",
                "function": {
                    "name": "check_connection",
                    "description": "Verify the connection",
                    "parameters": {"type": "object", "properties": {}},
                },
            }
        ],
        "stream": False,
    }
    probe.update(spec.output_limit())
    try:
        async with spec.client() as client:
            response = await client.post("chat/completions", json=probe, timeout=40)
            if response.status_code in (401, 403):
                raise ConnectionFailure("MODEL_KEY_INVALID")
            if response.status_code in (402, 429):
                raise ConnectionFailure("MODEL_QUOTA")
            response.raise_for_status()
            choice = response.json()["choices"][0]
            calls = choice["message"].get("tool_calls") or []
            if (
                choice.get("finish_reason") != "tool_calls"
                or len(calls) != 1
                or calls[0].get("type") != "function"
                or not calls[0].get("id")
                or calls[0]["function"]["name"] != "check_connection"
                or json.loads(calls[0]["function"]["arguments"]) != {}
            ):
                raise ConnectionFailure("MODEL_TOOLS_REQUIRED")
    except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError, IndexError):
        raise ConnectionFailure("MODEL_CHECK_FAILED") from None
