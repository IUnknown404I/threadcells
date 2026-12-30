"""Settings service for persisting user configuration."""

import json
import logging
from pathlib import Path

from cli_agent_orchestrator.constants import CAO_HOME_DIR

logger = logging.getLogger(__name__)

SETTINGS_FILE = CAO_HOME_DIR / "settings.json"

# Default agent directories per provider
_DEFAULTS = {
    "kiro_cli": str(Path.home() / ".kiro" / "agents"),
    "q_cli": str(Path.home() / ".aws" / "amazonq" / "cli-agents"),
    "claude_code": str(Path.home() / ".aws" / "cli-agent-orchestrator" / "agent-store"),
    "codex": str(Path.home() / ".aws" / "cli-agent-orchestrator" / "agent-store"),
    "cao_installed": str(Path.home() / ".aws" / "cli-agent-orchestrator" / "agent-context"),
}


def _load() -> dict[str, object]:
    """Load settings from disk."""
    if SETTINGS_FILE.exists():
        try:
            data: object = json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
            logger.warning("Ignoring settings because the JSON root is not an object")
        except (OSError, ValueError, RecursionError) as exc:
            logger.warning("Failed to read settings (%s)", type(exc).__name__)
    return {}


def _save(data: dict[str, object]) -> None:
    """Save settings to disk."""
    CAO_HOME_DIR.mkdir(parents=True, exist_ok=True)
    SETTINGS_FILE.write_text(json.dumps(data, indent=2), encoding="utf-8")


def _saved_agent_dirs(settings: dict[str, object]) -> dict[str, str]:
    saved = settings.get("agent_dirs")
    if not isinstance(saved, dict):
        return {}
    return {
        provider: path
        for provider, path in saved.items()
        if isinstance(provider, str) and isinstance(path, str)
    }


def get_agent_dirs() -> dict[str, str]:
    """Get configured agent directories per provider.

    Returns dict like:
      {"kiro_cli": "/home/user/.kiro/agents", "q_cli": "...", ...}
    """
    return {**_DEFAULTS, **_saved_agent_dirs(_load())}


def set_agent_dirs(dirs: dict[str, str]) -> dict[str, str]:
    """Update agent directories. Only updates providers that are specified."""
    settings = _load()
    current = _saved_agent_dirs(settings)
    for provider, path in dirs.items():
        if provider in _DEFAULTS:
            current[provider] = path
    settings["agent_dirs"] = current
    _save(settings)
    logger.info("Updated agent directories for %d providers", len(current))
    return get_agent_dirs()


def get_extra_agent_dirs() -> list[str]:
    """Get extra agent scan directories (user-added custom paths)."""
    saved = _load().get("extra_agent_dirs")
    if not isinstance(saved, list):
        return []
    return [path for path in saved if isinstance(path, str) and path.strip()]


def set_extra_agent_dirs(dirs: list[str]) -> list[str]:
    """Set extra agent scan directories."""
    settings = _load()
    paths = [d for d in dirs if d.strip()]
    settings["extra_agent_dirs"] = paths
    _save(settings)
    return paths
