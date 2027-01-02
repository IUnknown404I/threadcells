"""Regression coverage for built-in metadata surfaced by /agents/profiles."""

from importlib import resources
from unittest.mock import patch

import frontmatter

from cli_agent_orchestrator.utils.agent_profiles import list_agent_profiles

ACTIVE = {"supervisor", "developer", "reviewer", "architect", "investigator", "frontend"}


def _contains_cyrillic(text: str) -> bool:
    return any("\u0400" <= char <= "\u052f" for char in text)


def test_active_builtin_profile_descriptions_are_english_metadata():
    store = resources.files("cli_agent_orchestrator.agent_store")
    descriptions = [
        frontmatter.loads(item.read_text(encoding="utf-8")).metadata.get("description", "")
        for item in store.iterdir()
        if item.name.endswith(".md")
    ]

    assert descriptions
    assert all(description.strip() for description in descriptions)
    assert not any(_contains_cyrillic(description) for description in descriptions)
    assert all(description.endswith(".") for description in descriptions)


def test_packaged_legacy_inventory_matches_approved_metadata(tmp_path):
    """Pin packaged discovery without depending on private host profile state."""
    with (
        patch(
            "cli_agent_orchestrator.services.control_plane_registry.registry_is_initialized",
            return_value=False,
        ),
        patch("cli_agent_orchestrator.utils.agent_profiles.LOCAL_AGENT_STORE_DIR", tmp_path),
        patch("cli_agent_orchestrator.services.settings_service.get_agent_dirs", return_value={}),
        patch(
            "cli_agent_orchestrator.services.settings_service.get_extra_agent_dirs",
            return_value=[],
        ),
    ):
        profiles = list_agent_profiles()

    assert [p["name"] for p in profiles] == sorted(ACTIVE)
    assert len({p["description"] for p in profiles}) == len(ACTIVE)
    assert all(p["source"] == "built-in" and p["description"].strip() for p in profiles)
