"""DeepSeek chat completions with a role-bound, local tool loop."""

from __future__ import annotations

import asyncio
import json
from typing import TYPE_CHECKING, Any

import httpx

from cli_agent_orchestrator.providers.connections import (
    DEEPSEEK_MODELS,
    ConnectionFailure,
    deepseek_key,
)
from cli_agent_orchestrator.providers.contracts import (
    AdapterSettings,
    AuthenticationState,
    ProviderConfiguration,
    ProviderLaunchContext,
    ProviderPreflight,
    ProviderState,
)
from cli_agent_orchestrator.providers.deepseek_tools import AgentTools

if TYPE_CHECKING:
    from cli_agent_orchestrator.providers.base import BaseProvider
    from cli_agent_orchestrator.providers.deepseek_terminal import TurnContext
    from cli_agent_orchestrator.providers.model_api import ModelConnection

API_URL = "https://api.deepseek.com"
MAX_ROUNDS = 16
MAX_CONTEXT = 160000


def preflight(configuration: ProviderConfiguration, settings: AdapterSettings) -> ProviderPreflight:
    try:
        present = bool(deepseek_key())
    except ConnectionFailure as exc:
        return ProviderPreflight(
            installed=True,
            state=ProviderState.ERROR,
            compatible=False,
            reason_code=exc.code,
            message="Check the local DeepSeek connection",
        )
    return ProviderPreflight(
        installed=True,
        state=ProviderState.NOT_CONFIGURED,
        authentication=(
            AuthenticationState.UNKNOWN if present else AuthenticationState.NOT_AUTHENTICATED
        ),
        models=DEEPSEEK_MODELS,
        reason_code="AUTHENTICATION_UNVERIFIED" if present else "AUTHENTICATION_REQUIRED",
        message="Check this key in Providers" if present else "Add a DeepSeek API key in Providers",
    )


def factory(context: ProviderLaunchContext, settings: AdapterSettings) -> BaseProvider:
    from cli_agent_orchestrator.providers.deepseek_terminal import create_provider

    return create_provider(context, "deepseek_api", default_model=DEEPSEEK_MODELS[0])


class DeepSeekDriver:
    def __init__(self, context: TurnContext, *, connection: ModelConnection | None = None):
        self.connection = connection
        self.context = context
        self.tools = AgentTools(context)
        self.client = (
            connection.client()
            if connection
            else httpx.AsyncClient(
                base_url=API_URL,
                headers={"Authorization": "Bearer " + context.api_key},
                follow_redirects=False,
                timeout=httpx.Timeout(120, connect=10),
            )
        )
        # Private transport state only. Never forward this to the terminal or usage store.
        self._history: list[list[dict[str, Any]]] = []

    async def start(self) -> None:
        if not self.connection and self.context.model not in DEEPSEEK_MODELS:
            raise ConnectionFailure("INVALID_PROVIDER_SELECTION")
        await self.tools.start()

    async def close(self) -> None:
        try:
            await self.tools.close()
        finally:
            self._history.clear()
            await self.client.aclose()

    async def handle_turn(self, text: str) -> str:
        system = self.context.system_prompt
        if self.context.mcp_methods:
            system += "\nUse the local functions by their exact names. Claim any required workflow receipt before performing work. Submit delegated results with submit_handoff_result_v1 when requested."
        prefix = [{"role": "system", "content": system}]
        turn: list[dict[str, Any]] = [{"role": "user", "content": text}]
        effort = self.context.reasoning_effort
        thinking = self.connection is None and effort in ("low", "high", "max")
        for _ in range(MAX_ROUNDS):
            if len(json.dumps(turn, ensure_ascii=False)) + len(system) > MAX_CONTEXT:
                raise ConnectionFailure("DEEPSEEK_CONTEXT_LIMIT")
            while (
                self._history
                and len(json.dumps([self._history, turn], ensure_ascii=False)) + len(system)
                > MAX_CONTEXT
            ):
                self._history.pop(0)
            body: dict[str, Any] = {
                "model": self.context.model,
                "messages": prefix + [m for pair in self._history for m in pair] + turn,
                "stream": False,
            }
            if self.connection:
                body.update(self.connection.output_limit())
            else:
                body["max_tokens"] = 8192
                body["thinking"] = {"type": "enabled" if thinking else "disabled"}
                if thinking:
                    body["reasoning_effort"] = effort
            if self.tools.schemas:
                body["tools"] = self.tools.schemas
            try:
                async with asyncio.timeout(180):
                    response = await self.client.post(
                        "chat/completions" if self.connection else "/chat/completions", json=body
                    )
                if response.status_code != 200:
                    code = {
                        401: "DEEPSEEK_KEY_INVALID",
                        402: "DEEPSEEK_INSUFFICIENT_BALANCE",
                        429: "DEEPSEEK_RATE_LIMIT",
                    }.get(response.status_code, "DEEPSEEK_REQUEST_FAILED")
                    raise ConnectionFailure(code)
                data = response.json()
                usage = data.get("usage") or {}
                if all(
                    isinstance(usage.get(k), int) and usage[k] >= 0
                    for k in ("prompt_tokens", "completion_tokens")
                ):
                    self.context.record_usage(
                        input_tokens=usage["prompt_tokens"],
                        output_tokens=usage["completion_tokens"],
                    )
                choice = data["choices"][0]
                msg = choice["message"]
                answer = msg.get("content") or ""
                if not isinstance(answer, str):
                    raise ValueError
                assistant: dict[str, Any] = {"role": "assistant", "content": answer}
                # DeepSeek requires every prior assistant message (including final
                # replies) to retain this field when tools accompany the request.
                if thinking and self.tools.schemas and msg.get("reasoning_content") is not None:
                    if not isinstance(msg["reasoning_content"], str):
                        raise ValueError
                    assistant["reasoning_content"] = msg["reasoning_content"]
                if (
                    choice["finish_reason"] == "stop"
                    and not msg.get("tool_calls")
                    and answer.strip()
                ):
                    turn.append(assistant)
                    self._history.append(turn)
                    self._history = self._history[-10:]
                    return answer
                if choice["finish_reason"] != "tool_calls":
                    raise ConnectionFailure("DEEPSEEK_INCOMPLETE_RESPONSE")
                calls = msg["tool_calls"]
                if not isinstance(calls, list) or not 1 <= len(calls) <= 12:
                    raise ValueError
                assistant["tool_calls"] = calls
                turn.append(assistant)
                for call in calls:
                    function = call["function"]
                    name = function["name"]
                    call_id = call["id"]
                    if (
                        call["type"] != "function"
                        or not isinstance(name, str)
                        or not isinstance(call_id, str)
                    ):
                        raise ValueError
                    try:
                        arguments = json.loads(function["arguments"])
                        if not isinstance(arguments, dict):
                            raise ValueError
                    except (TypeError, ValueError):
                        result = "Expected a JSON object for tool arguments"
                    else:
                        result = await self.tools.call(name, arguments)
                    turn.append({"role": "tool", "tool_call_id": call_id, "content": result})
            except (
                httpx.HTTPError,
                TimeoutError,
                ValueError,
                TypeError,
                AttributeError,
                IndexError,
                KeyError,
            ):
                # Do not propagate request objects, prompt text or untrusted errors to logs.
                raise ConnectionFailure("DEEPSEEK_REQUEST_FAILED") from None
        raise ConnectionFailure("DEEPSEEK_TOOL_LIMIT")


def create_driver(context: TurnContext) -> DeepSeekDriver:
    return DeepSeekDriver(context)
