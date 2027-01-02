"""Non-authoritative local picker hints. Never expose raw CLI settings or cache records."""

import json
import os
import re
import tomllib
from pathlib import Path
from typing import Any

from cli_agent_orchestrator.models.provider_selection import MODEL_ID, codex_default_model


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


def catalog() -> dict[str, Any]:
    home = Path(os.environ.get("CODEX_HOME") or Path.home() / ".codex")
    result: dict[str, Any] = {}
    models: dict[str, dict[str, Any]] = {}
    settings = _read(home / "config.toml")
    model = settings.get("model")
    if isinstance(model, str) and re.fullmatch(MODEL_ID, model):
        result["configured_model"] = model
    effort = settings.get("model_reasoning_effort")
    if effort in ("minimal", "low", "medium", "high", "xhigh", "max", "ultra", "persistent"):
        result["configured_effort"] = effort
    items = _read(home / "models_cache.json").get("models")
    for item in items[:256] if isinstance(items, list) else []:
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
                for level in ("minimal", "low", "medium", "high")
                if any(isinstance(e, dict) and e.get("effort") == level for e in levels)
            ]
    if default := codex_default_model():
        result["default_model"] = default
        models.setdefault(default, {"id": default})
    result["models"] = list(models.values())
    return result
