"""Local picker hints, never an assertion of account access or a launch override."""

import json
import os
import re
import tomllib
from pathlib import Path
from typing import Any

from cli_agent_orchestrator.models.provider_selection import MODEL_ID

_LIMIT = 1_048_576
# Preserve quoted strings (including URLs) when reading OpenCode's JSONC.
_JSONC = re.compile(r'"(?:[^"\\]|\\.)*+"|//[^\r\n]*|/\*.*?\*/', re.DOTALL)
_TRAILING = re.compile(r'"(?:[^"\\]|\\.)*+"|,(?=\s*[\]}])', re.DOTALL)


def _mapping(value: object) -> dict[str, Any]:
    return value if isinstance(value, dict) else {}


def _read(path: Path) -> dict[str, Any]:
    try:
        if not path.is_absolute() or path.is_symlink() or not path.is_file():
            return {}
        with path.open("rb") as stream:
            raw = stream.read(_LIMIT + 1)
        if len(raw) > _LIMIT:
            return {}
        text = raw.decode("utf-8-sig")
        if path.suffix == ".toml":
            return tomllib.loads(text)
        if path.suffix == ".jsonc":
            for pattern in (_JSONC, _TRAILING):
                text = pattern.sub(lambda m: m[0] if m[0].startswith('"') else " ", text)
        return _mapping(json.loads(text))
    except (ValueError, OSError, RecursionError, OverflowError):
        return {}


def _dir(variable: str, fallback: Path) -> Path:
    return Path(os.environ.get(variable) or fallback)


def _valid(value: object) -> bool:
    return (
        isinstance(value, str)
        and re.fullmatch(MODEL_ID, value) is not None
        and "://" not in value
        and ".." not in value
        and not value.startswith(("sk-", "ghp_", "github_pat_", "AIza", "AKIA"))
    )


def _opencode(home: Path) -> tuple[object, list[str]]:
    # The launcher supplies its own OPENCODE_CONFIG for the role. OpenCode
    # still merges the user's global settings. Do not inspect project files.
    root = _dir("XDG_CONFIG_HOME", home / ".config") / "opencode"
    names: list[str] = []
    configured: object = None
    for filename in ("config.json", "opencode.json", "opencode.jsonc"):
        settings = _read(root / filename)
        configured = settings.get("model", configured)
        small = settings.get("small_model")
        if isinstance(small, str) and "/" in small:
            names.append(small)
        for provider, details in _mapping(settings.get("provider")).items():
            if not _valid(provider) or "/" in provider:
                continue
            for key, entry in _mapping(_mapping(details).get("models")).items():
                if isinstance(entry, dict) and _valid(key):
                    names.append(f"{provider}/{key}")
    state = _dir("XDG_STATE_HOME", home / ".local/state") / "opencode/model.json"
    history = _read(state)
    for category in ("favorite", "recent"):
        items = history.get(category)
        for item in items[:128] if isinstance(items, list) else ():
            vendor, model = _mapping(item).get("providerID"), _mapping(item).get("modelID")
            if _valid(vendor) and _valid(model):
                names.append(f"{vendor}/{model}")
    return configured, names


def catalog(provider_id: str) -> dict[str, Any]:
    """Return only recognized model identifiers, with the configured option first."""
    home = Path.home()
    configured: object = None
    names: list[str] = []
    if provider_id == "gemini_cli":
        settings = _read(_dir("GEMINI_CLI_HOME", home) / ".gemini/settings.json")
        value = settings.get("model")
        configured = os.environ.get("GEMINI_MODEL") or (
            value if isinstance(value, str) else _mapping(value).get("name")
        )
        # Gemini CLI's documented aliases resolve according to the installed release.
        names = ["auto", "pro", "flash", "flash-lite"]
    elif provider_id == "copilot_cli":
        root = _dir("COPILOT_HOME", home / ".copilot")
        settings = _read(root / "settings.json")
        configured = settings.get("model") or _read(root / "config.json").get("model")
        names = ["auto"]
    elif provider_id == "kimi_cli":
        root = _dir("KIMI_SHARE_DIR", home / ".kimi")
        settings = _read(root / "config.toml") or _read(root / "config.json")
        # --model accepts the configuration alias, not the upstream provider ID.
        names = [
            key for key, item in _mapping(settings.get("models")).items() if isinstance(item, dict)
        ]
        if settings.get("default_model") in names:
            configured = settings["default_model"]
    elif provider_id == "kiro_cli":
        configured = _read(home / ".kiro/settings/cli.json").get("chat.defaultModel")
        names = ["auto"]
    elif provider_id == "q_cli":
        root = _dir("XDG_DATA_HOME", home / ".local/share")
        configured = _read(root / "amazon-q/settings.json").get("chat.defaultModel")
    elif provider_id == "opencode_cli":
        configured, names = _opencode(home)

    result: dict[str, Any] = {}
    if isinstance(configured, str) and _valid(configured):
        result["configured_model"] = configured
        names.insert(0, configured)
    result["models"] = [{"id": key} for key in list(dict.fromkeys(filter(_valid, names)))[:256]]
    return result
