"""Check the portable role catalog and compatibility-only identifiers."""

from importlib import resources
from pathlib import Path

import pytest
import yaml

from cli_agent_orchestrator.models.provider_selection import BUILTIN_ROLES
from cli_agent_orchestrator.utils.agent_profiles import (
    CANONICAL_BUILTIN_PROFILE_IDS,
    _load_legacy_agent_profile,
)


def test_named_resources_and_permissions(tmp_path, monkeypatch):
    store = resources.files("cli_agent_orchestrator.agent_store")
    assert {
        p.name[:-3] for p in store.iterdir() if p.name.endswith(".md")
    } == CANONICAL_BUILTIN_PROFILE_IDS
    monkeypatch.setattr(
        "cli_agent_orchestrator.utils.agent_profiles.LOCAL_AGENT_STORE_DIR", tmp_path
    )
    for name, role in BUILTIN_ROLES.items():
        (tmp_path / f"{name}.md").write_text("untrusted shadow")
        profile = _load_legacy_agent_profile(name)
        assert profile.role == role
        assert not profile.model and not profile.owner_authorization_required
        assert "cao-mcp-server" in profile.mcpServers
        assert profile.codexConfig["sandbox_mode"] == (
            "read-only" if role == "reviewer" else "workspace-write"
        )
        assert "critical_sol_xhigh_owner" not in profile.system_prompt


def test_retired_owner_cannot_be_shadowed(tmp_path, monkeypatch):
    monkeypatch.setattr(
        "cli_agent_orchestrator.utils.agent_profiles.LOCAL_AGENT_STORE_DIR", tmp_path
    )
    (tmp_path / "critical_sol_xhigh_owner.md").write_text("shadow")
    with pytest.raises(FileNotFoundError):
        _load_legacy_agent_profile("critical_sol_xhigh_owner")


def test_routing_catalog_matches_portable_roles():
    catalog = yaml.safe_load(
        (Path(__file__).resolve().parents[2] / "deployment/cao-routing-catalog.yaml").read_text()
    )
    assert list(catalog["profiles"]) == list(BUILTIN_ROLES)
    assert [name for name, entry in catalog["profiles"].items() if entry.get("default")] == [
        "supervisor"
    ]
    for name, entry in catalog["profiles"].items():
        assert _load_legacy_agent_profile(name).execution_mode == entry["execution_mode"]
    for section in ("routing", "implementation_routing"):
        assert set(catalog[section].values()) <= BUILTIN_ROLES.keys()
