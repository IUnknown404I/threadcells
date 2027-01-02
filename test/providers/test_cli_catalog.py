"""Exercise the picker with disposable CLI homes, without starting vendor programs."""

import json
from pathlib import Path

import pytest

from cli_agent_orchestrator.providers.cli_catalog import catalog
from cli_agent_orchestrator.providers.contracts import (
    AuthenticationState,
    ProviderPreflight,
    ProviderState,
)
from cli_agent_orchestrator.services import provider_connections


@pytest.fixture(autouse=True)
def local_home(tmp_path, monkeypatch):
    monkeypatch.setattr(Path, "home", lambda: tmp_path)
    for name in (
        "GEMINI_CLI_HOME",
        "GEMINI_MODEL",
        "COPILOT_HOME",
        "KIMI_SHARE_DIR",
        "XDG_CONFIG_HOME",
        "XDG_STATE_HOME",
        "XDG_DATA_HOME",
    ):
        monkeypatch.delenv(name, raising=False)


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8-sig")


@pytest.mark.parametrize(
    "adapter,filename,contents,expected",
    [
        (
            "gemini_cli",
            ".gemini/settings.json",
            '{"model":{"name":"flash"}}',
            ["flash", "auto", "pro", "flash-lite"],
        ),
        (
            "copilot_cli",
            ".copilot/settings.json",
            '{"model":"saved-model"}',
            ["saved-model", "auto"],
        ),
        (
            "kimi_cli",
            ".kimi/config.toml",
            'default_model="fast"\n[models.fast]\nmodel="internal"\n[models.expert]\nmodel="other"\n[providers.hidden]\napi_key="private"',
            ["fast", "expert"],
        ),
        (
            "kiro_cli",
            ".kiro/settings/cli.json",
            '{"chat.defaultModel":"selected"}',
            ["selected", "auto"],
        ),
        (
            "q_cli",
            ".local/share/amazon-q/settings.json",
            '{"chat.defaultModel":"saved-model"}',
            ["saved-model"],
        ),
        (
            "opencode_cli",
            ".config/opencode/opencode.jsonc",
            '{"model":"local/fast", // pin\n "provider":{"local":{"options":{"baseURL":"http://localhost:80"},'
            '"models":{"fast":{}, /* custom */ "other:latest":{},},},},}',
            ["local/fast", "local/other:latest"],
        ),
    ],
)
def test_catalog_in_connection_response(
    tmp_path, monkeypatch, adapter, filename, contents, expected
):
    write(tmp_path / filename, contents)
    monkeypatch.setattr(
        provider_connections.provider_manager.adapter_registry,
        "preflight",
        lambda _: ProviderPreflight(
            message="Fixture",
            installed=True,
            state=ProviderState.CONNECTED,
            authentication=AuthenticationState.AUTHENTICATED,
        ),
    )
    monkeypatch.setattr(provider_connections, "managed_program", lambda _: None)
    record = provider_connections.describe(adapter)
    assert record["configured_model"] == expected[0]
    assert record["models"] == [{"id": item} for item in expected]
    assert "default_model" not in record


def test_history_is_not_a_default(tmp_path):
    write(
        tmp_path / ".local/state/opencode/model.json",
        json.dumps(
            {
                "favorite": [{"providerID": "vendor", "modelID": "preferred"}],
                "recent": [
                    None,
                    {"providerID": "vendor", "modelID": "preferred"},
                    {"providerID": "local", "modelID": "other:latest"},
                ],
            }
        ),
    )
    assert catalog("opencode_cli") == {
        "models": [{"id": "vendor/preferred"}, {"id": "local/other:latest"}]
    }


def test_config_home_and_never_project_settings(tmp_path, monkeypatch):
    monkeypatch.setenv("COPILOT_HOME", str(tmp_path / "custom"))
    write(tmp_path / ".copilot/settings.json", '{"model":"stale"}')
    write(tmp_path / "custom/settings.json", '{"model":"correct","token":"private"}')
    assert catalog("copilot_cli") == {
        "configured_model": "correct",
        "models": [{"id": "correct"}, {"id": "auto"}],
    }


@pytest.mark.parametrize(
    "data",
    [
        "[]",
        "{",
        '{"model":[]}',
        '{"model":"sk-secret"}',
        '{"model":"https://host/secret"}',
        '{"model":"--flag"}',
        '{"model":"bad id"}',
        pytest.param('{"model":"large"}' + " " * 1_048_576, id="oversized"),
    ],
)
def test_ignore_invalid_or_oversized_data(tmp_path, data):
    write(tmp_path / ".copilot/settings.json", data)
    assert catalog("copilot_cli") == {"models": [{"id": "auto"}]}
