"""Connection status and explicit, operator-authorized provider actions."""

from __future__ import annotations

import hashlib
import os
import re
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

import httpx

from cli_agent_orchestrator.providers.connections import (
    DEEPSEEK_IDS,
    DEEPSEEK_MODELS,
    ConnectionFailure,
    deepseek_key,
    key_source,
    managed_program,
    resolve_cli,
    set_deepseek_key,
    validate_key,
)
from cli_agent_orchestrator.providers.contracts import (
    classify_provider_preflight,
    provider_preflight_is_launchable,
)
from cli_agent_orchestrator.providers.installation import install, installable
from cli_agent_orchestrator.providers.manager import provider_manager

NAMES = {
    "antigravity": "Antigravity CLI",
    "model_api": "Model API",
    "codex": "Codex",
    "claude_code": "Claude Code",
    "deepseek_harness": "DeepSeek Harness",
    "deepseek_api": "DeepSeek API",
    "gemini_cli": "Gemini CLI",
    "copilot_cli": "GitHub Copilot CLI",
    "opencode_cli": "OpenCode",
    "kiro_cli": "Kiro CLI",
    "kimi_cli": "Kimi CLI",
    "q_cli": "Amazon Q Developer",
}
PROGRAMS = {
    "antigravity": "agy",
    "codex": "codex",
    "claude_code": "claude",
    "deepseek_harness": "dsh",
    "gemini_cli": "gemini",
    "copilot_cli": "copilot",
    "opencode_cli": "opencode",
    "kiro_cli": "kiro-cli",
    "kimi_cli": "kimi",
    "q_cli": "q",
}
LOGIN = {
    "antigravity": ["login"],
    "claude_code": ["auth", "login"],
    "codex": ["login"],
    "gemini_cli": [],
    "copilot_cli": ["login"],
    "opencode_cli": ["auth", "login"],
    "kiro_cli": ["login"],
    "kimi_cli": ["login"],
    "q_cli": ["login"],
}
INSTALL_COMMANDS = {
    "gemini_cli": "npm install -g @google/gemini-cli",
    "copilot_cli": "npm install -g @github/copilot",
    "opencode_cli": "npm install -g opencode-ai",
}
URLS = {
    "antigravity": "https://antigravity.google/docs/cli/",
    "model_api": "/docs/providers",
    "codex": "https://developers.openai.com/codex/cli/",
    "claude_code": "https://code.claude.com/docs/en/setup",
    "deepseek_harness": "https://github.com/deepseek-ai/deepseek-harness",
    "deepseek_api": "https://api-docs.deepseek.com/",
    "gemini_cli": "https://geminicli.com/docs/get-started/",
    "copilot_cli": "https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/install-copilot-cli",
    "opencode_cli": "https://opencode.ai/docs/",
    "kiro_cli": "https://kiro.dev/docs/cli/",
    "kimi_cli": "https://moonshotai.github.io/kimi-cli/en/",
    "q_cli": "https://docs.aws.amazon.com/amazonq/latest/qdeveloper-ug/upgrade-to-kiro.html",
}
_action_lock = threading.Lock()
_checked: tuple[bytes, float, tuple[str, ...], dict[str, str] | None] | None = None


def desktop_confirmation() -> bool:
    return sys.platform == "win32" and os.environ.get("THREADCELLS_DESKTOP_PID") == str(os.getpid())


def confirm_desktop_action(provider_id: str, action: str) -> bool:
    if sys.platform == "win32" and desktop_confirmation():
        import ctypes

        labels = {
            "model_add": "Run a small tool test and save this model",
            "model_delete": "Remove this model connection and its stored key",
            "install": "Download and install the official CLI in ThreadCells storage",
            "login": "Start sign-in in a separate terminal",
            "check": "Verify the connection with the provider",
            "save": "Verify and save a new API key for both DeepSeek connections",
            "remove": "Remove the saved API key for both DeepSeek connections",
        }
        question = (
            labels[action]
            + "?\n\n"
            + NAMES[provider_id]
            + "\nOnly allow this if you requested it in ThreadCells."
        )
        # An unrecognized choice, timeout, or unavailable interactive desktop denies the request.
        result = ctypes.windll.user32.MessageBoxTimeoutW(
            None, question, "ThreadCells", 0x4 | 0x20 | 0x100 | 0x10000, 0, 90000
        )
        return bool(result == 6)
    return False


def _verify(key: str) -> tuple[tuple[str, ...], dict[str, str] | None]:
    # Read-only discovery. Never submit a chat completion or relay raw response text.
    try:
        with httpx.Client(
            base_url="https://api.deepseek.com",
            headers={"Authorization": "Bearer " + key},
            follow_redirects=False,
            timeout=10,
        ) as client:
            result = client.get("/models")
            if result.status_code in (401, 403):
                raise ConnectionFailure("DEEPSEEK_KEY_INVALID")
            result.raise_for_status()
            ids = {m["id"] for m in result.json()["data"]}
            if "deepseek-v4-flash" in ids:
                ids.add("deepseek-flash")
            models = tuple(m for m in DEEPSEEK_MODELS if m in ids)
            if not models:
                raise ConnectionFailure("DEEPSEEK_CHECK_FAILED")
            limits = None
            try:
                balance = client.get("/user/balance")
                if balance.status_code == 200:
                    info = balance.json()["balance_infos"][0]
                    currency = info["currency"]
                    total = info["total_balance"]
                    if re.fullmatch(r"[A-Z]{3}", currency) and re.fullmatch(
                        r"-?\d{1,18}(?:\.\d{1,12})?", total
                    ):
                        limits = {"currency": currency, "balance": total}
            except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError):
                pass
            return models, limits
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        raise ConnectionFailure("DEEPSEEK_CHECK_FAILED") from None


def _identity(key: str) -> bytes:
    return hashlib.sha256(key.encode("ascii")).digest()


def describe(provider_id: str, *, include_limits: bool = False) -> dict[str, Any]:
    runtime = provider_manager.adapter_registry.preflight(provider_id)
    state = {
        **runtime.model_dump(mode="json"),
        "availability": classify_provider_preflight(runtime).value,
        "available": provider_preflight_is_launchable(runtime),
    }
    binary = PROGRAMS.get(provider_id)
    instructions = {"install_url": URLS[provider_id]}
    record: dict[str, Any] = {
        "adapter_id": provider_id,
        "display_name": NAMES[provider_id],
        "runtime": state,
        "instructions": instructions,
        "models": [],
        "can_install": not runtime.installed and bool(binary and installable(binary)),
        "can_login": provider_id in LOGIN and runtime.installed and desktop_confirmation(),
    }
    if provider_id == "antigravity" and state["available"]:
        from cli_agent_orchestrator.providers.antigravity import catalog as agy_catalog

        record.update(agy_catalog())
    if provider_id == "model_api":
        from cli_agent_orchestrator.providers.model_api import entries

        record["models"] = entries()
        return record
    if provider_id in {
        "gemini_cli",
        "kimi_cli",
        "copilot_cli",
        "q_cli",
        "kiro_cli",
        "opencode_cli",
    }:
        from cli_agent_orchestrator.providers.cli_catalog import catalog as cli_catalog

        record.update(cli_catalog(provider_id))
    if provider_id in INSTALL_COMMANDS:
        instructions["install_command"] = INSTALL_COMMANDS[provider_id]
    if provider_id in LOGIN and binary:
        instructions["login_url"] = URLS[provider_id]
        login_binary = binary
        if managed_program(binary):
            if sys.platform == "win32":
                login_binary = rf'& (Join-Path $env:LOCALAPPDATA "ThreadCells\State\provider-tools\{binary}\{binary}.exe")'
            else:
                login_binary = (
                    '"${CAO_HOME_DIR:-$HOME/.aws/cli-agent-orchestrator}/provider-tools/'
                    f'{binary}/{binary}"'
                )
        instructions["login_command"] = " ".join([login_binary, *LOGIN[provider_id]])
    if sys.platform != "linux" and provider_id == "kimi_cli":
        # This adapter passes the MCP credential through a Linux-only memfd.
        state.update(
            available=False,
            compatible=False,
            state="incompatible",
            reason_code="KIMI_MCP_LINUX_ONLY",
        )
        record["can_login"] = False
    if provider_id == "codex":
        from cli_agent_orchestrator.providers.codex_catalog import catalog as codex_catalog

        record.update(codex_catalog(probe=runtime.installed, refresh=True))
    if provider_id == "claude_code":
        record.update(permissions="ask", models=[{"id": x} for x in ("sonnet", "opus", "haiku")])
    if provider_id in DEEPSEEK_IDS:
        try:
            source = key_source()
        except OSError:
            source = "none"
            state.update(
                state="error",
                available=False,
                availability="INSTALLED_BUT_UNHEALTHY",
                reason_code="PROVIDER_STORAGE_FAILED",
                message="Check provider storage",
            )
        instructions["login_url"] = "https://platform.deepseek.com/api_keys"
        record.update(
            api_key_configured=source != "none", key_source=source, permissions="workspace"
        )
        models: tuple[str, ...] = DEEPSEEK_MODELS
        verified = _checked
        if verified and verified[1] > time.monotonic():
            try:
                key = deepseek_key()
            except ConnectionFailure:
                key = None
            if key and _identity(key) == verified[0]:
                models = verified[2]
                if include_limits:
                    record["limits"] = verified[3]
                if (
                    runtime.installed
                    and runtime.compatible
                    and state["state"] not in ("error", "disabled", "incompatible")
                ):
                    state.update(
                        state="connected",
                        authentication="authenticated",
                        available=True,
                        availability="INSTALLED_AND_READY",
                        reason_code=None,
                        message="Connection verified",
                    )
        record.update(default_model=models[0], models=[{"id": m} for m in models])
    return record


def catalog() -> dict[str, Any]:
    # Independent CLI probes can take seconds each, especially on Windows.
    with ThreadPoolExecutor(max_workers=4) as pool:
        providers = list(pool.map(describe, NAMES))
    providers.sort(key=lambda p: p["runtime"]["availability"] != "INSTALLED_AND_READY")
    return {
        "platform": {"win32": "windows", "linux": "linux"}.get(sys.platform, "other"),
        "desktop_confirmation": desktop_confirmation(),
        "providers": providers,
    }


def _login(provider_id: str) -> None:
    program = resolve_cli(PROGRAMS[provider_id])
    if not program or not desktop_confirmation():
        raise ConnectionFailure("PROVIDER_ACTION_UNAVAILABLE")
    from cli_agent_orchestrator.providers.builtin_adapters import probe_environment

    env = probe_environment(provider_id)
    try:
        subprocess.Popen(
            [*program, *LOGIN[provider_id]],
            cwd=Path.home(),
            env=env,
            creationflags=getattr(subprocess, "CREATE_NEW_CONSOLE", 0),
            close_fds=True,
        )
    except OSError:
        raise ConnectionFailure("PROVIDER_LOGIN_FAILED") from None


def perform(
    provider_id: str, action: str, *, key: str | None = None, desktop: bool = False
) -> dict[str, Any]:
    global _checked
    if (
        provider_id == "model_api"
        or provider_id not in NAMES
        or action not in ("install", "login", "check", "save", "remove")
    ):
        raise ConnectionFailure("PROVIDER_ACTION_UNAVAILABLE")
    if action in {"save", "remove"} and provider_id not in DEEPSEEK_IDS:
        raise ConnectionFailure("PROVIDER_ACTION_UNAVAILABLE")
    if action == "login" and provider_id not in LOGIN:
        raise ConnectionFailure("PROVIDER_ACTION_UNAVAILABLE")
    if not _action_lock.acquire(blocking=False):
        raise ConnectionFailure("PROVIDER_ACTION_BUSY")
    try:
        if desktop and not confirm_desktop_action(provider_id, action):
            raise ConnectionFailure("PROVIDER_ACTION_DECLINED")
        if action == "install":
            binary = PROGRAMS.get(provider_id)
            if not binary or resolve_cli(binary):
                raise ConnectionFailure("PROVIDER_ACTION_UNAVAILABLE")
            install(binary)
        elif action == "login":
            _login(provider_id)
        elif action == "remove":
            set_deepseek_key(None)
            _checked = None
        elif provider_id == "antigravity" and action == "check":
            from cli_agent_orchestrator.providers.antigravity import refresh

            entry = describe(provider_id)
            if not entry["runtime"]["available"]:
                return entry
            refresh()
        elif provider_id in DEEPSEEK_IDS:
            if action == "save" and key_source() == "environment":
                raise ConnectionFailure("DEEPSEEK_KEY_MANAGED")
            candidate = validate_key(key or "") if action == "save" else deepseek_key()
            if not candidate:
                raise ConnectionFailure("DEEPSEEK_KEY_INVALID")
            if action == "check":
                _checked = None
            models, limits = _verify(candidate)
            if action == "save":
                set_deepseek_key(candidate)
            _checked = (_identity(candidate), time.monotonic() + 300, models, limits)
        return describe(provider_id, include_limits=True)
    except OSError:
        raise ConnectionFailure("PROVIDER_STORAGE_FAILED") from None
    finally:
        _action_lock.release()
