import asyncio
import json
import threading

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from cli_agent_orchestrator.clients import database
from cli_agent_orchestrator.clients.database import Base
from cli_agent_orchestrator.providers.contracts import default_provider_configuration
from cli_agent_orchestrator.providers.registry import build_provider_adapter_registry
from cli_agent_orchestrator.services import control_plane_registry as registry_service

EXPECTED_BUILTIN_PROFILE_IDS = {
    "supervisor",
    "developer",
    "reviewer",
    "frontend",
    "architect",
    "investigator",
}


@pytest.fixture
def registry_db(tmp_path, monkeypatch):
    db_engine = create_engine(
        f"sqlite:///{tmp_path / 'registry.db'}",
        connect_args={"check_same_thread": False, "timeout": 5},
    )
    Base.metadata.create_all(bind=db_engine)
    sessions = sessionmaker(bind=db_engine, autocommit=False, autoflush=False)
    monkeypatch.setattr(database, "engine", db_engine)
    monkeypatch.setattr(database, "SessionLocal", sessions)
    monkeypatch.setattr(registry_service, "_registry_initialized", False)
    monkeypatch.setattr(registry_service, "_registry_engine_identity", None)
    monkeypatch.setattr(
        "cli_agent_orchestrator.constants.LOCAL_AGENT_STORE_DIR", tmp_path / "missing-store"
    )
    monkeypatch.setattr(
        "cli_agent_orchestrator.services.settings_service.get_agent_dirs", lambda: {}
    )
    monkeypatch.setattr(
        "cli_agent_orchestrator.services.settings_service.get_extra_agent_dirs", lambda: []
    )
    yield sessions
    db_engine.dispose()


def _profile(**overrides):
    document = {
        "schema_version": 1,
        "profile_id": "custom-reviewer",
        "display_name": "Custom reviewer",
        "description": "Reviews a bounded change.",
        "provider_config_id": "builtin-codex",
        "role": "reviewer",
        "execution_mode": "reviewer",
        "enabled": True,
        "owner_authorization_required": False,
        "authority": {
            "approval_policy": "never",
            "sandbox_mode": "read-only",
            "unrestricted_tools_authorized": False,
        },
        "model": None,
        "reasoning_level": "medium",
        "allowed_tools": ["@builtin", "fs_read"],
        "mcp_server_refs": [],
        "timeouts": {"turn": 120},
        "instructions": "Review the assigned bounded change.",
    }
    document.update(overrides)
    return document


def test_registry_revisions_are_immutable_and_launch_snapshot_is_exact(registry_db):
    adapters = build_provider_adapter_registry(discover=False)
    registry_service.initialize_control_plane_registries(adapters)
    first = registry_service.save_profile(_profile(), actor="operator")
    second = registry_service.save_profile(
        _profile(instructions="Review the assigned bounded change and report findings."),
        actor="operator",
    )

    assert first["revision_number"] == 1
    assert second["revision_number"] == 2
    assert first["revision_id"] != second["revision_id"]
    resolution = registry_service.resolve_launch("custom-reviewer", fallback_provider="codex")
    assert resolution.profile_revision_id == second["revision_id"]
    assert resolution.snapshot["instructions"].endswith("report findings.")
    assert resolution.snapshot["provider_config_revision_id"]

    database.create_terminal(
        "snapshot-terminal",
        "cao-snapshot",
        "reviewer",
        "codex",
        "custom-reviewer",
        context_role="supervisor",
        profile_revision_id=resolution.profile_revision_id,
        provider_config_revision_id=resolution.provider_config_revision_id,
        launch_snapshot=resolution.snapshot,
    )
    metadata = database.get_terminal_metadata("snapshot-terminal")
    assert metadata["launch_snapshot_status"] == "available"
    assert metadata["launch_snapshot"] == resolution.snapshot

    # A live terminal keeps its admitted revision and effective tool list after restart.
    from cli_agent_orchestrator.providers.manager import ProviderManager

    third = registry_service.save_profile(_profile(model="new-model"), actor="operator")
    restored = ProviderManager().get_provider("snapshot-terminal")
    command = restored._build_codex_command()
    assert "new-model" not in command
    assert "report findings." in command
    assert 'sandbox_mode="read-only"' in command
    assert restored._allowed_tools == resolution.snapshot["tools"]

    with registry_db() as db:
        revisions = (
            db.query(database.ProfileRevisionModel)
            .filter_by(profile_id="custom-reviewer")
            .order_by(database.ProfileRevisionModel.revision_number)
            .all()
        )
        assert [row.id for row in revisions] == [
            first["revision_id"],
            second["revision_id"],
            third["revision_id"],
        ]


def test_packaged_bootstrap_restores_complete_accepted_profile_inventory(registry_db):
    registry_service.initialize_control_plane_registries(
        build_provider_adapter_registry(discover=False)
    )

    records = registry_service.list_profiles(include_disabled=True)
    assert {record["profile_id"] for record in records} == EXPECTED_BUILTIN_PROFILE_IDS
    assert len(records) == 6
    assert all(record["built_in"] and record["enabled"] for record in records)

    for profile_id in ("developer", "code_supervisor"):
        assert (
            registry_service.resolve_launch(profile_id, "codex").profile.codexConfig[
                "approval_policy"
            ]
            == "never"
        )

    specialist = registry_service.resolve_launch("developer_sol_medium", fallback_provider="codex")
    assert specialist.profile.model == "gpt-6.2-sol"
    assert specialist.profile.execution_mode == "executor"
    assert specialist.profile.codexConfig["model_reasoning_effort"] == "medium"
    assert specialist.snapshot["timeouts"] == {"mcp_tool": 1800}
    assert specialist.profile.mcpServers["cao-mcp-server"]["tool_timeout_sec"] == 1800.0

    with registry_db() as db:
        receipt = db.get(database.MigrationReceiptModel, registry_service.PROFILE_INVENTORY_RECEIPT)
        detail = json.loads(receipt.detail_json)
        assert detail == {
            "status": "seeded",
            "built_in_count": 6,
            "built_in_ids": sorted(EXPECTED_BUILTIN_PROFILE_IDS),
        }


def test_registry_and_spawn_profile_apis_share_the_exact_canonical_inventory(registry_db):
    registry_service.initialize_control_plane_registries(
        build_provider_adapter_registry(discover=False)
    )
    from cli_agent_orchestrator.api.main import (
        list_agent_profiles_endpoint,
        list_profile_settings_endpoint,
    )

    registry_records = asyncio.run(list_profile_settings_endpoint(include_disabled=True))
    spawn_records = asyncio.run(list_agent_profiles_endpoint())

    assert {record["profile_id"] for record in registry_records} == (EXPECTED_BUILTIN_PROFILE_IDS)
    assert {record["name"] for record in spawn_records} == EXPECTED_BUILTIN_PROFILE_IDS
    assert len(registry_records) == len(spawn_records) == 6
    assert all(record["built_in"] and record["enabled"] for record in spawn_records)
    specialist = next(record for record in spawn_records if record["name"] == "frontend")
    assert specialist["execution_mode"] == "executor"
    assert "UX/UI designer" in specialist["description"]
    assert "owner_authorization_required" not in specialist


def test_designer_upgrade_preserves_existing_sessions_and_custom_copies(registry_db, monkeypatch):
    registry = build_provider_adapter_registry(discover=False)
    registry_service.initialize_control_plane_registries(registry)
    designer = registry_service.get_profile("frontend")
    old_doc = {
        **designer["document"],
        "instructions": "Legacy frontend instructions.",
        "description": "Builds accessible interfaces and checks desktop and mobile layouts.",
    }
    registry_service.save_profile(old_doc, actor="packaged_builtin", built_in=True)
    old = registry_service.resolve_launch("frontend", fallback_provider="codex")
    registry_service.save_profile(
        {**old_doc, "profile_id": "my-frontend", "display_name": "My frontend"},
        actor="local_browser",
    )
    copy = registry_service.get_profile("my-frontend")

    monkeypatch.setattr(registry_service, "_registry_initialized", False)
    registry_service.initialize_control_plane_registries(registry)

    new = registry_service.resolve_launch("frontend", fallback_provider="codex")
    assert new.profile_revision_id == designer["revision_id"] != old.profile_revision_id
    assert new.profile.role == "developer"
    assert new.profile.codexConfig["sandbox_mode"] == "workspace-write"
    assert "UX/UI Designer" in new.profile.system_prompt
    restored = registry_service.restore_runtime_profile(
        old.profile_revision_id, "frontend", "codex"
    )
    assert restored.system_prompt == old_doc["instructions"]
    assert registry_service.get_profile("my-frontend") == copy


def test_packaged_inventory_upgrades_after_legacy_receipt_without_rescan(
    registry_db, tmp_path, monkeypatch
):
    with registry_db() as db:
        db.add(
            database.MigrationReceiptModel(
                name=registry_service.PROFILE_BOOTSTRAP_RECEIPT,
                schema_version=1,
                detail_json=json.dumps({"status": "seeded", "legacy_skipped": 12}),
            )
        )
        db.commit()
    legacy_dir = tmp_path / "legacy"
    legacy_dir.mkdir()
    (legacy_dir / "should-not-rescan.md").write_text(
        "---\nname: should-not-rescan\ndescription: not part of the package\n---\nNo rescan.\n",
        encoding="utf-8",
    )
    monkeypatch.setattr("cli_agent_orchestrator.constants.LOCAL_AGENT_STORE_DIR", legacy_dir)

    registry_service.initialize_control_plane_registries(
        build_provider_adapter_registry(discover=False)
    )

    assert {item["profile_id"] for item in registry_service.list_profiles()} == (
        EXPECTED_BUILTIN_PROFILE_IDS
    )
    with pytest.raises(registry_service.RegistryNotFoundError):
        registry_service.get_profile("should-not-rescan")


def test_untrusted_profile_import_rejects_executable_capability_and_wildcard(registry_db):
    registry_service.initialize_control_plane_registries(
        build_provider_adapter_registry(discover=False)
    )
    unsafe = _profile(
        allowed_tools=["*"],
        mcp_server_refs=["arbitrary-command-server"],
        authority={
            "approval_policy": "never",
            "sandbox_mode": "danger-full-access",
            "unrestricted_tools_authorized": True,
        },
    )

    with pytest.raises(registry_service.RegistryValidationError) as raised:
        registry_service.save_profile(unsafe, actor="import")

    pointers = {issue["pointer"] for issue in raised.value.issues}
    assert "/allowed_tools" in pointers
    assert "/mcp_server_refs" in pointers
    assert "/authority/unrestricted_tools_authorized" in pointers


@pytest.mark.parametrize(
    "overrides",
    [
        {"execution_mode": "owner_executor", "owner_authorization_required": True},
        {"reasoning_level": "xhigh", "owner_authorization_required": True},
        {
            "authority": {
                "approval_policy": "never",
                "sandbox_mode": "danger-full-access",
                "unrestricted_tools_authorized": False,
            },
            "owner_authorization_required": True,
        },
    ],
)
def test_untrusted_profile_import_rejects_every_privileged_semantic(registry_db, overrides):
    registry_service.initialize_control_plane_registries(
        build_provider_adapter_registry(discover=False)
    )

    with pytest.raises(registry_service.RegistryValidationError) as raised:
        registry_service.save_profile(_profile(**overrides), actor="legacy_file_migration")

    assert any(issue["code"] == "unsupported_authority" for issue in raised.value.issues)


@pytest.mark.parametrize(
    "overrides",
    [
        {"profile_id": "critical_sol_xhigh_owner"},
        {"owner_authorization_required": True},
        {"authority": {"unrestricted_tools_authorized": True}},
        {"execution_mode": "owner_executor"},
        {"authority": {"sandbox_mode": "danger-full-access"}},
    ],
)
def test_retired_capabilities_blocked_even_for_trusted_imports(registry_db, overrides):
    registry_service.initialize_control_plane_registries(
        build_provider_adapter_registry(discover=False)
    )
    with pytest.raises(registry_service.RegistryValidationError):
        registry_service.save_profile(_profile(**overrides), actor="operator")


def test_upgraded_privileged_revision_is_archived_and_cannot_relaunch(registry_db):
    registry_service.initialize_control_plane_registries(
        build_provider_adapter_registry(discover=False)
    )
    current = registry_service.save_profile(_profile(), actor="import")
    with registry_db() as db:
        revision = db.get(database.ProfileRevisionModel, current["revision_id"])
        revision.document_json = json.dumps(
            _profile(owner_authorization_required=True, execution_mode="owner_executor")
        )
        db.commit()
    assert "custom-reviewer" not in {
        p["name"] for p in registry_service.list_profiles(include_disabled=True)
    }
    assert registry_service.get_profile("custom-reviewer")["document"][
        "owner_authorization_required"
    ]
    with pytest.raises(registry_service.RegistryValidationError):
        registry_service.resolve_launch("custom-reviewer", "codex")
    with pytest.raises(registry_service.RegistryConflictError):
        registry_service.restore_runtime_profile(current["revision_id"], "custom-reviewer", "codex")


@pytest.mark.parametrize("name", sorted(EXPECTED_BUILTIN_PROFILE_IDS))
@pytest.mark.parametrize("provider", ["codex", "claude_code", "deepseek_harness", "deepseek_api"])
def test_portable_roles_preserve_permissions(registry_db, name, provider):
    from cli_agent_orchestrator.models.provider_selection import LaunchSelection

    registry_service.initialize_control_plane_registries(
        build_provider_adapter_registry(discover=False)
    )
    launch = registry_service.resolve_launch(
        name, provider, selection=LaunchSelection(provider_override=True)
    )
    assert launch.provider_adapter_id == provider
    assert launch.profile.codexConfig["sandbox_mode"] == (
        "read-only" if name in {"architect", "investigator", "reviewer"} else "workspace-write"
    )
    assert "owner_grant_required" not in launch.snapshot.get("launch_policy", {})


def test_public_provider_projection_redacts_secret_reference_values(registry_db):
    adapters = build_provider_adapter_registry(discover=False)
    registry_service.initialize_control_plane_registries(adapters)
    registry_service.save_provider_configuration(
        {
            "schema_version": 1,
            "config_id": "custom-codex",
            "adapter_id": "codex",
            "display_name": "Custom Codex",
            "enabled": True,
            "settings": {},
            "secret_refs": {"authentication": "secret-store/private-codex"},
        },
        actor="local_browser",
        registry=adapters,
    )

    raw = registry_service.list_provider_configurations()
    public = registry_service.list_provider_configurations(redact_secret_refs=True)

    assert next(item for item in raw if item["config_id"] == "custom-codex")["document"][
        "secret_refs"
    ] == {"authentication": "secret-store/private-codex"}
    assert next(item for item in public if item["config_id"] == "custom-codex")["document"][
        "secret_refs"
    ] == {"authentication": "configured"}


def test_legacy_import_is_receipt_gated_and_not_rescanned(registry_db, tmp_path, monkeypatch):
    legacy_dir = tmp_path / "legacy"
    legacy_dir.mkdir()
    monkeypatch.setattr("cli_agent_orchestrator.constants.LOCAL_AGENT_STORE_DIR", legacy_dir)
    adapters = build_provider_adapter_registry(discover=False)
    registry_service.initialize_control_plane_registries(adapters)

    (legacy_dir / "late-owner.md").write_text(
        "---\n"
        "name: late-owner\n"
        "description: unsafe late profile\n"
        "provider: codex\n"
        "role: supervisor\n"
        "execution_mode: owner_executor\n"
        "owner_authorization_required: true\n"
        "codexConfig:\n"
        "  model_reasoning_effort: xhigh\n"
        "  sandbox_mode: danger-full-access\n"
        "---\nLate profile.\n",
        encoding="utf-8",
    )
    monkeypatch.setattr(registry_service, "_registry_initialized", False)
    registry_service.initialize_control_plane_registries(adapters)

    with pytest.raises(registry_service.RegistryNotFoundError):
        registry_service.get_profile("late-owner")
    with registry_db() as db:
        receipt = db.get(database.MigrationReceiptModel, registry_service.PROFILE_BOOTSTRAP_RECEIPT)
        assert json.loads(receipt.detail_json)["status"] == "seeded"


def test_framer_preflight_launch_preserves_read_only_authority_and_low_effort(registry_db):
    resolution = registry_service.resolve_launch("framer_connect_luna_low", "codex")
    profile = resolution.profile
    assert profile.model == resolution.snapshot["model"] == "gpt-6-luna"
    assert profile.codexConfig["sandbox_mode"] == "read-only"
    assert profile.codexConfig["plan_mode_reasoning_effort"] == "low"
    assert profile.codexConfig["model_reasoning_effort"] == "low"


def test_builtins_are_immutable_and_duplicate_creates_custom_identity(registry_db):
    registry_service.initialize_control_plane_registries(
        build_provider_adapter_registry(discover=False)
    )
    built_in = registry_service.get_profile("supervisor_sol_medium")["document"]

    with pytest.raises(registry_service.RegistryConflictError):
        registry_service.save_profile(built_in, actor="operator")
    with pytest.raises(registry_service.RegistryConflictError):
        registry_service.set_profile_enabled("supervisor_sol_medium", False, actor="operator")

    duplicate = registry_service.save_profile(
        built_in,
        actor="operator",
        duplicate_builtin=True,
    )
    assert duplicate["document"]["profile_id"].startswith("supervisor_sol_medium-copy-")
    assert registry_service.get_profile(duplicate["document"]["profile_id"])["built_in"] is False


def test_concurrent_identical_imports_converge_on_one_revision(registry_db):
    adapters = build_provider_adapter_registry(discover=False)
    registry_service.save_provider_configuration(
        default_provider_configuration("codex", "Codex"),
        actor="packaged_builtin",
        registry=adapters,
        built_in=True,
    )
    barrier = threading.Barrier(2)
    outcomes = []

    def import_profile():
        barrier.wait()
        outcomes.append(
            registry_service.save_profile(_profile(), actor="concurrent-import")["revision_id"]
        )

    threads = [threading.Thread(target=import_profile) for _ in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(5)

    assert all(not thread.is_alive() for thread in threads)
    assert len(outcomes) == 2
    assert len(set(outcomes)) == 1
    with registry_db() as db:
        assert db.query(database.ProfileRevisionModel).count() == 1


@pytest.mark.parametrize("coordinator", ["supervisor", "code_supervisor"])
def test_mixed_launch_preserves_profile_and_session_authority(registry_db, coordinator):
    from cli_agent_orchestrator.models.provider_selection import LaunchSelection
    from cli_agent_orchestrator.providers.manager import ProviderManager

    registry_service.initialize_control_plane_registries(
        build_provider_adapter_registry(discover=False)
    )
    original = registry_service.resolve_launch(coordinator, "codex")
    selection = LaunchSelection.model_validate(
        {
            "provider_override": True,
            "model": "sonnet",
            "team": {
                "reviewer": {"provider": "deepseek_harness"},
                "developer": {"provider": "codex", "model": "local-choice"},
            },
        }
    )
    launch = registry_service.resolve_launch(coordinator, "claude_code", selection=selection)
    assert launch.provider_adapter_id == "claude_code"
    assert launch.profile.model == "sonnet"
    assert launch.snapshot["team"]["reviewer"]["model"] == "deepseek-flash"
    assert launch.snapshot["authority"] == original.snapshot["authority"]
    assert launch.profile_revision_id == original.profile_revision_id
    assert launch.provider_config_revision_id != original.provider_config_revision_id
    database.create_terminal(
        "new-mixed",
        "session",
        "w",
        "claude_code",
        coordinator,
        context_role="supervisor",
        profile_revision_id=launch.profile_revision_id,
        provider_config_revision_id=launch.provider_config_revision_id,
        launch_snapshot=launch.snapshot,
    )
    data = database.get_terminal_metadata("new-mixed")
    assert (
        registry_service.team_selection(data["session_id"], "reviewer").provider
        == "deepseek_harness"
    )
    assert registry_service.team_selection(data["session_id"], "developer").model == "local-choice"
    assert registry_service.team_selection(data["session_id"], "frontend").model == "local-choice"
    assert (
        registry_service.team_selection(data["session_id"], "investigator").provider
        == "deepseek_harness"
    )
    assert registry_service.team_selection("different", "reviewer") is None
    assert (
        registry_service.resolve_launch(coordinator, "claude_code").provider_adapter_id == "codex"
    )
    assert "sonnet" in ProviderManager().get_provider("new-mixed")._build_claude_argv()


@pytest.mark.parametrize(
    ("profile", "adapter", "model"),
    [
        ("critical_sol_xhigh_owner", "claude_code", "opus"),
        ("developer_sol_medium", "deepseek_api", None),
        ("reviewer", "deepseek_api", "gpt-unknown"),
        ("reviewer", "claude_code", "--forbidden"),
        ("developer", "unregistered", None),
    ],
)
def test_per_launch_selection_fails_closed(registry_db, profile, adapter, model):
    from cli_agent_orchestrator.models.provider_selection import (
        InvalidProviderSelection,
        LaunchSelection,
    )

    registry_service.initialize_control_plane_registries(
        build_provider_adapter_registry(discover=False)
    )
    with pytest.raises(InvalidProviderSelection):
        registry_service.resolve_launch(
            profile, adapter, selection=LaunchSelection(provider_override=True, model=model)
        )


def test_existing_custom_role_keeps_its_identity_on_upgrade(registry_db, monkeypatch):
    adapters = build_provider_adapter_registry(discover=False)
    registry_service.initialize_control_plane_registries(adapters)
    with registry_db() as db:
        record = db.get(database.ProfileRecordModel, "architect")
        record.built_in = False
        db.commit()
    custom = registry_service.save_profile(
        _profile(profile_id="architect", instructions="Existing user instructions"),
        actor="operator",
    )
    monkeypatch.setattr(registry_service, "_registry_initialized", False)
    registry_service.initialize_control_plane_registries(adapters)
    restored = registry_service.get_profile("architect")
    assert not restored["built_in"]
    assert restored["revision_id"] == custom["revision_id"]
    assert restored["document"]["instructions"] == "Existing user instructions"


def test_local_codex_model_for_portable_team(registry_db, tmp_path, monkeypatch):
    from cli_agent_orchestrator.models import provider_selection as selection

    monkeypatch.setattr(selection, "CAO_HOME_DIR", tmp_path)
    registry_service.initialize_control_plane_registries(
        build_provider_adapter_registry(discover=False)
    )
    file = tmp_path / "codex-model.txt"
    choice = selection.LaunchSelection(provider_override=True)
    assert choice.choice("codex").effective_model is None
    file.write_text("local-model\n", encoding="utf-8-sig")
    launch = registry_service.resolve_launch("supervisor", "codex", selection=choice)
    assert launch.profile.model == "local-model"
    implicit = registry_service.resolve_launch("supervisor", "codex")
    assert implicit.snapshot["model"] == "local-model"
    assert implicit.snapshot["provider_override"] is True
    assert launch.snapshot["team"]["reviewer"]["model"] == "local-model"
    assert choice.choice("claude_code").effective_model is None
    explicit = selection.LaunchSelection(provider_override=True, model="explicit")
    assert explicit.choice("codex").effective_model == "explicit"
    file.write_text("--bad option")
    assert choice.choice("codex").effective_model is None


@pytest.mark.parametrize(
    "adapter",
    ["antigravity", "gemini_cli", "copilot_cli", "kiro_cli", "opencode_cli", "q_cli", "kimi_cli"],
)
def test_portable_cli_selection_and_delegation(registry_db, adapter, monkeypatch):
    import sys

    from cli_agent_orchestrator.models.provider_selection import LaunchSelection

    if adapter == "kimi_cli" and sys.platform != "linux":
        pytest.skip("Kimi managed MCP needs a Linux descriptor")
    registry_service.initialize_control_plane_registries(
        build_provider_adapter_registry(discover=False)
    )
    choice = LaunchSelection.model_validate(
        {
            "provider_override": True,
            "model": "example/model",
            "team": {"reviewer": {"provider": "codex", "model": "other-model"}},
        }
    )
    launch = registry_service.resolve_launch("supervisor", adapter, selection=choice)
    assert launch.provider_adapter_id == adapter
    assert launch.profile.model == "example/model"
    assert launch.snapshot["team"]["developer"] == {"provider": adapter, "model": "example/model"}
    assert launch.snapshot["team"]["reviewer"]["provider"] == "codex"


def test_removed_model_prevents_start_of_mixed_team(registry_db, tmp_path, monkeypatch):
    from cli_agent_orchestrator.models.provider_selection import (
        InvalidProviderSelection,
        LaunchSelection,
    )
    from cli_agent_orchestrator.providers import connections, model_api

    monkeypatch.setattr(connections, "CAO_HOME_DIR", tmp_path)
    registry_service.initialize_control_plane_registries(
        build_provider_adapter_registry(discover=False)
    )
    model = model_api.save(
        model_api.ModelConnection(
            vendor="local", name="Team", model="test", endpoint="http://127.0.0.1:9222/v1"
        )
    )
    reviewer = {"provider": "model_api", "model": model["id"]}
    selection = LaunchSelection.model_validate(
        {"provider_override": True, "team": {"reviewer": reviewer}}
    )
    launch = registry_service.resolve_launch("supervisor", "codex", selection=selection)
    assert launch.snapshot["team"]["reviewer"] == reviewer
    model_api.remove(model["id"])
    with pytest.raises(InvalidProviderSelection):
        registry_service.resolve_launch("supervisor", "codex", selection=selection)


def test_profile_editor_prevents_lost_updates_and_keeps_running_revision(registry_db):
    from cli_agent_orchestrator.utils.agent_profiles import list_agent_profiles

    registry_service.initialize_control_plane_registries(
        build_provider_adapter_registry(discover=False)
    )
    doc = _profile(display_name="Проверка интерфейса")
    first = registry_service.save_profile(doc, actor="local_browser", expected_revision="new")
    with pytest.raises(registry_service.RegistryConflictError):
        registry_service.save_profile(doc, actor="local_browser", expected_revision="new")
    next_doc = dict(doc, instructions="Check focus order.")
    second = registry_service.save_profile(
        next_doc, actor="local_browser", expected_revision=first["revision_id"]
    )
    with pytest.raises(registry_service.RegistryConflictError):
        registry_service.save_profile(
            doc, actor="local_browser", expected_revision=first["revision_id"]
        )
    assert first["revision_id"] != second["revision_id"]
    assert (
        registry_service.resolve_launch(doc["profile_id"], "codex").profile.system_prompt
        == "Check focus order."
    )
    assert (
        registry_service.restore_runtime_profile(
            first["revision_id"], doc["profile_id"], "codex"
        ).system_prompt
        == doc["instructions"]
    )
    item = next(p for p in list_agent_profiles() if p["name"] == doc["profile_id"])
    assert item["display_name"] == doc["display_name"]
    registry_service.set_profile_enabled(doc["profile_id"], False, actor="local_browser")
    with pytest.raises(registry_service.RegistryConflictError):
        registry_service.save_profile(
            doc, actor="local_browser", expected_revision=second["revision_id"]
        )


def test_pinned_custom_profile_rejects_deleted_connection(registry_db, tmp_path, monkeypatch):
    from cli_agent_orchestrator.models.provider_selection import InvalidProviderSelection
    from cli_agent_orchestrator.providers import connections, model_api

    monkeypatch.setattr(connections, "CAO_HOME_DIR", tmp_path)
    registry_service.initialize_control_plane_registries(
        build_provider_adapter_registry(discover=False)
    )
    model = model_api.save(
        model_api.ModelConnection(
            name="Local", model="review:7b", vendor="ollama", endpoint="http://127.0.0.1:11434/v1"
        )
    )
    doc = _profile(provider_config_id="builtin-model_api", model=model["id"], reasoning_level=None)
    registry_service.save_profile(doc, actor="local_browser", expected_revision="new")
    launch = registry_service.resolve_launch(doc["profile_id"], "codex")
    assert launch.profile.model == model["id"] and launch.provider_adapter_id == "model_api"
    model_api.remove(model["id"])
    with pytest.raises(InvalidProviderSelection):
        registry_service.resolve_launch(doc["profile_id"], "codex")
    with pytest.raises(registry_service.RegistryValidationError):
        registry_service.save_profile(doc, actor="local_browser")


def test_reasoning_selection_round_trip(registry_db):
    from cli_agent_orchestrator.models.provider_selection import (
        InvalidProviderSelection,
        LaunchSelection,
    )
    from cli_agent_orchestrator.providers.claude_code import ClaudeCodeProvider

    registry_service.initialize_control_plane_registries(
        build_provider_adapter_registry(discover=False)
    )
    request = LaunchSelection.model_validate(
        {
            "provider_override": True,
            "model": "demo",
            "reasoning_level": "high",
            "team": {
                "reviewer": {
                    "provider": "claude_code",
                    "model": "sonnet",
                    "reasoning_level": "medium",
                }
            },
        }
    )
    launch = registry_service.resolve_launch("supervisor", "codex", selection=request)
    assert launch.snapshot["team"]["developer"]["reasoning_level"] == "high"
    assert launch.snapshot["team"]["reviewer"]["reasoning_level"] == "medium"
    restored = registry_service.restore_runtime_profile(
        launch.profile_revision_id, "supervisor", "codex", snapshot=launch.snapshot
    )
    assert restored.model == "demo"
    assert restored.codexConfig["model_reasoning_effort"] == "high"
    assert restored.codexConfig["plan_mode_reasoning_effort"] == "high"
    reviewer = registry_service.resolve_launch(
        "reviewer",
        "claude_code",
        selection=LaunchSelection(provider_override=True, model="sonnet", reasoning_level="medium"),
    )
    argv = ClaudeCodeProvider(
        "tid", "s", "w", resolved_profile=reviewer.profile
    )._build_claude_argv()
    assert argv[argv.index("--effort") + 1] == "medium"
    assert argv[argv.index("--model") + 1] == "sonnet"
    with pytest.raises(InvalidProviderSelection):
        registry_service.resolve_launch(
            "developer",
            "gemini_cli",
            selection=LaunchSelection(provider_override=True, reasoning_level="high"),
        )
    assert registry_service.resolve_launch("developer", "codex").snapshot["reasoning_level"] is None


def test_reasoning_catalog_controls_profiles_launch_and_delegation(registry_db, monkeypatch):
    from cli_agent_orchestrator.models.provider_selection import (
        InvalidProviderSelection,
        LaunchSelection,
    )
    from cli_agent_orchestrator.providers import codex_catalog
    from cli_agent_orchestrator.services.launch_authority import is_privileged_revision

    levels = ["low", "medium", "high", "xhigh", "max", "ultra", "persistent"]
    monkeypatch.setattr(
        codex_catalog,
        "_cli_models",
        lambda *_: [
            {"id": "long", "reasoning_levels": levels},
            {"id": "fast", "reasoning_levels": ["low", "high"]},
        ],
    )
    registry_service.initialize_control_plane_registries(
        build_provider_adapter_registry(discover=False)
    )
    for level in levels:
        saved = registry_service.save_profile(
            _profile(model="long", reasoning_level=level, profile_id="test-" + level),
            actor="operator",
        )
        launch = registry_service.resolve_launch(saved["document"]["profile_id"], "codex")
        assert launch.profile.codexConfig["model_reasoning_effort"] == level
        assert launch.profile.codexConfig["plan_mode_reasoning_effort"] == level
        assert launch.profile.codexConfig["sandbox_mode"] == "read-only"
        assert not is_privileged_revision(launch.profile)
        selection = LaunchSelection(provider_override=True, model="long", reasoning_level=level)
        team = registry_service.resolve_launch("supervisor", "codex", selection=selection)
        assert team.snapshot["team"]["developer"]["reasoning_level"] == level
        restored = registry_service.restore_runtime_profile(
            team.snapshot["profile_revision_id"], "supervisor", "codex", snapshot=team.snapshot
        )
        assert restored.codexConfig["model_reasoning_effort"] == level
    with pytest.raises(registry_service.RegistryValidationError):
        registry_service.save_profile(
            _profile(model="fast", reasoning_level="medium"), actor="operator"
        )
    with pytest.raises(InvalidProviderSelection):
        registry_service.resolve_launch(
            "supervisor",
            "codex",
            selection=LaunchSelection.model_validate(
                {
                    "provider_override": True,
                    "team": {
                        "reviewer": {"provider": "codex", "model": "fast", "reasoning_level": "max"}
                    },
                }
            ),
        )
    assert is_privileged_revision({"reasoning_level": "max", "execution_mode": "owner_executor"})
    assert is_privileged_revision(
        {"reasoning_level": "xhigh", "authority": {"sandbox_mode": "danger-full-access"}}
    )


@pytest.mark.parametrize(
    "model,level,allowed",
    [
        ("claude-opus-4-7", "xhigh", True),
        ("claude-opus-4-6", "xhigh", False),
        ("claude-sonnet-4-6", "max", True),
        ("claude-haiku-4-5", "high", False),
        ("claude-haiku-5-5", "xhigh", True),
        ("sonnet", "persistent", False),
    ],
)
def test_claude_model_effort(model, level, allowed):
    from cli_agent_orchestrator.models.provider_selection import AgentChoice

    choice = {"model": model, "provider": "claude_code", "reasoning_level": level}
    if allowed:
        assert AgentChoice.model_validate(choice).reasoning_level == level
    else:
        with pytest.raises(ValueError, match="Unsupported reasoning"):
            AgentChoice.model_validate(choice)
