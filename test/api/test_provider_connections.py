"""Connection changes require an operator or a confirmed desktop action."""

import json
import os
import sys
from unittest.mock import Mock

import httpx
import pytest
from fastapi.testclient import TestClient

from cli_agent_orchestrator.api import main
from cli_agent_orchestrator.providers import connections, installation
from cli_agent_orchestrator.providers.builtin_adapters import probe_environment
from cli_agent_orchestrator.services import provider_connections as service

KEY = "sk-synthetic-not-a-real-key"
PATH = "/api/v1/provider-connections"
ENDPOINT = PATH + "/deepseek_api/key"


@pytest.fixture(autouse=True)
def clean(tmp_path, monkeypatch):
    monkeypatch.setattr(connections, "CAO_HOME_DIR", tmp_path)
    monkeypatch.setattr(installation, "CAO_HOME_DIR", tmp_path)
    monkeypatch.setattr(service, "_checked", None)
    for key in (
        "DEEPSEEK_API_KEY",
        "THREADCELLS_DEEPSEEK_API_KEY",
        "THREADCELLS_DESKTOP_PID",
        "THREADCELLS_OPERATOR_VERIFIER_FILE",
        "THREADMESH_OPERATOR_VERIFIER_FILE",
    ):
        monkeypatch.delenv(key, raising=False)


def test_no_key_echo_even_on_invalid_requests(client, monkeypatch):
    verify = Mock()
    monkeypatch.setattr(service, "_verify", verify)
    for body in [{"api_key": [KEY]}, {"api_key": KEY, "extra": KEY}]:
        response = client.put(ENDPOINT, json=body)
        assert response.status_code == 422 and KEY not in response.text
    response = client.put(ENDPOINT, json={"api_key": KEY})
    assert response.status_code == 403 and KEY not in response.text
    assert client.delete(ENDPOINT).status_code == 403
    verify.assert_not_called()


def test_desktop_actions_confirm_and_require_exact_origin(monkeypatch):
    mocked = Mock(return_value=False)
    monkeypatch.setattr(service, "desktop_confirmation", lambda: True)
    monkeypatch.setattr(service, "confirm_desktop_action", mocked)
    monkeypatch.setenv("CAO_API_PORT", "9889")
    root = "http://127.0.0.1:9889"
    c = TestClient(main.app, base_url=root, client=("127.0.0.1", 56789))
    for origin in ("", "http://127.0.0.1:9000", "https://untrusted.invalid"):
        assert c.delete(ENDPOINT, headers={"origin": origin}).status_code == 403
    mocked.assert_not_called()
    resp = c.delete(ENDPOINT, headers={"origin": root})
    assert (
        resp.status_code == 400
        and resp.json()["detail"]["reason_code"] == "PROVIDER_ACTION_DECLINED"
    )
    mocked.assert_called_once_with("deepseek_api", "remove")
    mocked.return_value = True
    assert c.delete(ENDPOINT, headers={"origin": root}).status_code == 200


def test_key_verification_replacement_removal_and_redaction(client, monkeypatch, tmp_path):
    monkeypatch.setattr(main, "_require_operator", lambda *a: "operator")
    monkeypatch.setattr(
        service,
        "_verify",
        lambda key: (("deepseek-flash",), {"currency": "USD", "balance": "2.30"}),
    )
    response = client.put(ENDPOINT, json={"api_key": KEY})
    assert response.status_code == 200 and KEY not in response.text
    assert response.headers["cache-control"] == "no-store"
    assert response.json()["limits"]["balance"] == "2.30"
    assert connections.deepseek_key() == KEY
    assert service.describe("deepseek_harness")["api_key_configured"]
    assert "limits" not in service.describe("deepseek_api")
    path = tmp_path / "connections/deepseek.key"
    if sys.platform == "win32":
        assert KEY.encode() not in path.read_bytes()
    else:
        assert not path.stat().st_mode & 0o077
    monkeypatch.setattr(
        service, "_verify", Mock(side_effect=connections.ConnectionFailure("DEEPSEEK_KEY_INVALID"))
    )
    assert client.put(ENDPOINT, json={"api_key": KEY + "B"}).status_code == 400
    assert connections.deepseek_key() == KEY
    result = client.delete(ENDPOINT)
    assert result.status_code == 200 and result.json()["key_source"] == "none"
    assert not path.exists()


def test_environment_and_ticket_are_scoped(monkeypatch):
    monkeypatch.setenv("DEEPSEEK_API_KEY", KEY)
    monkeypatch.setenv("THREADCELLS_OPERATOR_SECRET_FILE", "placeholder")
    for adapter in ("claude_code", "codex", ""):
        assert "THREADCELLS_OPERATOR_SECRET_FILE" not in probe_environment(adapter)
        assert "DEEPSEEK_API_KEY" not in probe_environment(adapter)
    with pytest.raises(connections.ConnectionFailure, match="KEY_MANAGED"):
        service.perform("deepseek_api", "remove")
    for terminal in ["different", "a"]:
        ticket = connections.make_deepseek_ticket("a")
        assert KEY not in ticket
        if terminal == "a":
            assert connections.consume_deepseek_ticket(terminal, ticket) == KEY
        else:
            with pytest.raises(connections.ConnectionFailure):
                connections.consume_deepseek_ticket(terminal, ticket)
        with pytest.raises(connections.ConnectionFailure):
            connections.consume_deepseek_ticket("a", ticket)
        connections.cleanup_deepseek_ticket(ticket)


def test_install_allowlist_and_pinned_packages():
    for tool in ("dsh", "codex"):
        lock = json.loads((installation._PACKAGES / tool / "package-lock.json").read_bytes())
        assert all(
            k == ""
            or (
                v["integrity"].startswith("sha512-")
                and v["resolved"].startswith("https://registry.npmjs.org/")
            )
            for k, v in lock["packages"].items()
        )
    with pytest.raises(connections.ConnectionFailure):
        installation.install("../other")
    assert connections.managed_program("../other") is None


def test_key_check_only_requests_official_metadata(monkeypatch):
    calls = []

    def route(req):
        assert req.url.host == "api.deepseek.com" and req.method == "GET"
        calls.append(req.url.path)
        if req.url.path == "/models":
            return httpx.Response(
                200, json={"data": [{"id": "deepseek-v4-pro"}, {"id": "unexpected"}]}
            )
        return httpx.Response(
            200, json={"balance_infos": [{"currency": "USD", "total_balance": "4.00"}]}
        )

    real = httpx.Client
    monkeypatch.setattr(
        httpx, "Client", lambda **kw: real(transport=httpx.MockTransport(route), **kw)
    )
    assert service._verify(KEY) == (("deepseek-v4-pro",), {"currency": "USD", "balance": "4.00"})
    assert calls == ["/models", "/user/balance"]


def test_failed_storage_cannot_hide_other_providers(monkeypatch):
    monkeypatch.setattr(connections, "_directory", Mock(side_effect=PermissionError))
    data = service.describe("deepseek_api")
    assert data["runtime"]["availability"] == "INSTALLED_BUT_UNHEALTHY"
    assert not data["runtime"]["available"]


def test_local_codex_preference_is_visible(tmp_path, monkeypatch):
    from cli_agent_orchestrator.models import provider_selection

    monkeypatch.setattr(provider_selection, "CAO_HOME_DIR", tmp_path)
    (tmp_path / "codex-model.txt").write_text("local-model")
    assert service.describe("codex")["default_model"] == "local-model"


@pytest.mark.parametrize(
    "vendor",
    [
        "openai",
        "gemini",
        "anthropic",
        "groq",
        "mistral",
        "moonshot",
        "openrouter",
        "xai",
        "local",
        "ollama",
        "lmstudio",
    ],
)
def test_saved_model_roundtrip_and_ticket_binding(monkeypatch, vendor):
    from cli_agent_orchestrator.providers import model_api

    local = vendor in model_api.LOCAL
    body = {"name": "Review", "model": "org/my-model:7b", "vendor": vendor}
    if local:
        body["endpoint"] = "http://127.0.0.1:9123/v1/"
    else:
        body["api_key"] = KEY
    base = "http://127.0.0.1:9889"
    c = TestClient(main.app, base_url=base, client=("127.0.0.1", 2222), headers={"Origin": base})

    def respond(req):
        assert (
            str(req.url)
            == model_api.CLOUD.get(vendor, "http://127.0.0.1:9123/v1") + "/chat/completions"
        )
        assert req.headers.get("authorization") == (None if local else "Bearer " + KEY)
        payload = json.loads(req.content)
        assert payload["model"] == body["model"]
        assert "thinking" not in payload
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "finish_reason": "tool_calls",
                        "message": {
                            "tool_calls": [
                                {
                                    "type": "function",
                                    "function": {"name": "check_connection", "arguments": "{}"},
                                    "id": "check",
                                }
                            ]
                        },
                    }
                ]
            },
        )

    real = httpx.AsyncClient
    monkeypatch.setattr(
        httpx, "AsyncClient", lambda **kw: real(**kw, transport=httpx.MockTransport(respond))
    )
    url = PATH + "/models"
    result = c.post(url, json=body)
    assert result.status_code == 200 and KEY not in result.text
    identity = result.json()["id"]
    assert model_api.entries() == [result.json()]
    assert model_api.load(identity).api_key.get_secret_value() == body.get("api_key", "")
    ticket = connections.make_deepseek_ticket("deadbeef", connection_id=identity)
    with pytest.raises(connections.ConnectionFailure):
        connections.consume_deepseek_ticket("deadbeef", ticket, connection_id="model-" + "0" * 24)
    with pytest.raises(connections.ConnectionFailure):
        connections.consume_deepseek_ticket("deadbeef", ticket, connection_id=identity)
    assert c.delete(url + "/" + identity).status_code == 200
    with pytest.raises(connections.ConnectionFailure):
        model_api.load(identity)


def test_model_targets_redaction_and_support_check(monkeypatch):
    base = "http://127.0.0.1:9889"
    c = TestClient(main.app, base_url=base, client=("127.0.0.1", 2222), headers={"Origin": base})
    body = {"name": "Trial", "model": "model", "vendor": "local", "api_key": KEY}
    url = PATH + "/models"
    for endpoint in (
        "http://example.org:80",
        "http://localhost:123@elsewhere",
        "http://localhost:65536",
        "http://127.0.0.1:123/../x",
        "http://localhost:10/?test",
    ):
        result = c.post(url, json={**body, "endpoint": endpoint})
        assert result.status_code == 422 and KEY not in result.text
    body.update(vendor="openai")
    assert c.post(url, json={**body, "endpoint": "http://127.0.0.1:9123/v1"}).status_code == 422
    assert c.post(url, json=body, headers={"Origin": "https://example.com"}).status_code == 403
    real = httpx.AsyncClient

    def respond(req):
        return httpx.Response(
            code, json={"choices": [{"message": {"content": KEY}, "finish_reason": "stop"}]}
        )

    monkeypatch.setattr(
        httpx, "AsyncClient", lambda **kw: real(**kw, transport=httpx.MockTransport(respond))
    )
    for code, reason in [
        (401, "MODEL_KEY_INVALID"),
        (429, "MODEL_QUOTA"),
        (200, "MODEL_TOOLS_REQUIRED"),
        (307, "MODEL_CHECK_FAILED"),
    ]:
        result = c.post(url, json=body)
        assert result.status_code == 400 and KEY not in result.text
        assert result.json()["detail"]["reason_code"] == reason


def test_codex_picker_limited_to_displayable_local_fields(tmp_path, monkeypatch):
    from cli_agent_orchestrator.models import provider_selection
    from cli_agent_orchestrator.providers.codex_catalog import catalog

    monkeypatch.setattr(provider_selection, "CAO_HOME_DIR", tmp_path)
    monkeypatch.setenv("CODEX_HOME", str(tmp_path))
    (tmp_path / "config.toml").write_text(
        'model = "sample"\nmodel_reasoning_effort = "high"\nother = "private"'
    )
    cache = tmp_path / "models_cache.json"
    cache.write_text(
        '{"models":[{"slug":"sample","visibility":"list","supported_reasoning_levels":[{"effort":"medium"},{"effort":"xhigh"}],"other":"private"},{"visibility":"hide","slug":"excluded"}]}'
    )
    assert catalog() == {
        "configured_model": "sample",
        "configured_effort": "high",
        "models": [{"id": "sample", "reasoning_levels": ["medium", "xhigh"]}],
    }
    cache.write_text("{")
    assert catalog()["models"] == []


def test_codex_cli_catalog_precedes_shared_cache_and_falls_back(tmp_path, monkeypatch):
    import subprocess

    from cli_agent_orchestrator.models import provider_selection
    from cli_agent_orchestrator.providers import codex_catalog, connections

    monkeypatch.setattr(provider_selection, "CAO_HOME_DIR", tmp_path)
    monkeypatch.setenv("CODEX_HOME", str(tmp_path))
    monkeypatch.setattr(codex_catalog, "_recent", None)
    monkeypatch.setattr(connections, "resolve_cli", lambda name: ["codex"])
    (tmp_path / "models_cache.json").write_text(
        '{"models":[{"slug":"cached","visibility":"list"}]}'
    )
    calls = []

    def probe(args, **kw):
        calls.append(args)
        if len(calls) > 1:
            raise subprocess.TimeoutExpired(args, 5)
        return subprocess.CompletedProcess(
            args,
            0,
            stdout=b'{"models":[{"slug":"live","visibility":"list","supported_reasoning_levels":[{"effort":"max"},{"effort":"invalid"},{"effort":"high"}],"private":"hidden"}]}',
        )

    monkeypatch.setattr(subprocess, "run", probe)
    for _ in range(2):
        assert codex_catalog.catalog(probe=True) == {
            "catalog_source": "cli",
            "models": [{"id": "live", "reasoning_levels": ["high", "max"]}],
        }
    (tmp_path / "config.toml").write_text('model = "live"\nmodel_reasoning_effort = "ultra"')
    assert not codex_catalog.compatible(None, None)
    assert codex_catalog.compatible("live", "max")
    assert calls == [["codex", "debug", "models"]]
    assert codex_catalog.catalog(probe=True, refresh=True) == {
        "configured_model": "live",
        "configured_effort": "ultra",
        "catalog_source": "cache",
        "models": [{"id": "cached"}],
    }
