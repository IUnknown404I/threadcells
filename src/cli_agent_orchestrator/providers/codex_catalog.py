"""Non-authoritative local picker hints. Never expose raw CLI settings or cache records."""

import json
import os
import re
import subprocess
import threading
import time
import tomllib
from pathlib import Path
from typing import Any

from cli_agent_orchestrator.models.provider_selection import (
    CODEX_LEVELS,
    MODEL_ID,
    codex_default_model,
)


def _read(path: Path) -> dict[str, Any]:
    try:
        if path.is_file() and not path.is_symlink():
            with path.open("rb") as source:
                data = source.read(8_388_609)
            if len(data) <= 8_388_608:
                text = data.decode("utf-8-sig")
                value = tomllib.loads(text) if path.suffix == ".toml" else json.loads(text)
                if isinstance(value, dict):
                    return value
    except (OSError, ValueError, RecursionError):
        pass
    return {}


_lock = threading.Lock()
_recent: tuple[Path, float, list[dict[str, Any]] | None] | None = None


def _cli_models(home: Path, refresh: bool) -> list[dict[str, Any]] | None:
    """Prefer the installed CLI over a cache shared with other Codex clients."""
    from cli_agent_orchestrator.providers.builtin_adapters import probe_environment
    from cli_agent_orchestrator.providers.connections import resolve_cli

    global _recent
    with _lock:
        if not refresh and _recent and home == _recent[0] and time.monotonic() < _recent[1]:
            return _recent[2]
        models = None
        try:
            program = resolve_cli("codex")
            if program:
                result = subprocess.run(
                    [*program, "debug", "models"],
                    cwd=Path.home(),
                    env=probe_environment("codex"),
                    stdin=subprocess.DEVNULL,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.DEVNULL,
                    creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                    timeout=5,
                    check=True,
                )
                if len(result.stdout) <= 8_388_608:
                    data = json.loads(result.stdout)
                    if isinstance(data, dict) and isinstance(data.get("models"), list):
                        models = _normalize(data["models"])
        except (OSError, ValueError, RecursionError, subprocess.SubprocessError):
            pass
        _recent = (home, time.monotonic() + (60 if models is not None else 15), models)
        return models


def _normalize(items: list[Any]) -> list[dict[str, Any]]:
    models: dict[str, dict[str, Any]] = {}
    for item in items[:256]:
        if not isinstance(item, dict) or item.get("visibility") != "list":
            continue
        slug = item.get("slug")
        if not isinstance(slug, str) or not re.fullmatch(MODEL_ID, slug):
            continue
        models[slug] = {"id": slug}
        levels = item.get("supported_reasoning_levels")
        if isinstance(levels, list):
            models[slug]["reasoning_levels"] = [
                level
                for level in CODEX_LEVELS
                if any(isinstance(e, dict) and e.get("effort") == level for e in levels)
            ]
    return list(models.values())


def catalog(*, probe: bool = False, refresh: bool = False) -> dict[str, Any]:
    home = Path(os.environ.get("CODEX_HOME") or Path.home() / ".codex")
    result: dict[str, Any] = {}
    settings = _read(home / "config.toml")
    model = settings.get("model")
    if isinstance(model, str) and re.fullmatch(MODEL_ID, model):
        result["configured_model"] = model
    effort = settings.get("model_reasoning_effort")
    if effort in CODEX_LEVELS:
        result["configured_effort"] = effort
    models = _cli_models(home, refresh) if probe else None
    if probe:
        result["catalog_source"] = "cli" if models is not None else "cache"
    if models is None:
        items = _read(home / "models_cache.json").get("models")
        models = _normalize(items if isinstance(items, list) else [])
    if default := codex_default_model():
        result["default_model"] = default
    result["models"] = models
    return result


def compatible(model: str | None, effort: str | None) -> bool:
    data = catalog(probe=True)
    selected = model or data.get("configured_model")
    configured = effort or data.get("configured_effort")
    if not configured:
        return True
    for item in data["models"]:
        if item["id"] == selected and "reasoning_levels" in item:
            return configured in item["reasoning_levels"]
    # Preserve existing basic profiles if an older CLI provides no catalog.
    return effort is None or effort in ("minimal", "low", "medium", "high")
