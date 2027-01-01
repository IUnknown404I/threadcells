from __future__ import annotations

from types import SimpleNamespace

from cli_agent_orchestrator.services import recovery_takeover_service as service


def _metadata(command: str = "bash"):
    return {
        "id": "a11ce001",
        "tmux_session": "cao-old",
        "tmux_window": "old-window",
        "runtime_pane_id": "%1",
        "runtime_pane_pid": 1234,
        "runtime_generation": "11111111-1111-4111-8111-111111111111",
        "runtime_generation_origin": "launch",
        "runtime_process_start_ticks": 5678,
        "runtime_process_group_id": 1234,
        "runtime_process_session_id": 1234,
        "_command": command,
    }


def _target(command: str):
    return SimpleNamespace(
        terminal_id="a11ce001",
        pane_id="%1",
        pane_pid=1234,
        runtime_generation="11111111-1111-4111-8111-111111111111",
        process_start_ticks=5678,
        process_group_id=1234,
        process_session_id=1234,
        generation_inherited=True,
        current_command=command,
    )


def test_ready_or_processing_runtime_is_never_retired(monkeypatch):
    monkeypatch.setattr(service.tmux_client, "window_exists", lambda *_args: True)
    monkeypatch.setattr(
        service.tmux_client, "exact_runtime_target", lambda *_args: _target("codex")
    )
    assert service._retire_recovery_runtime(_metadata("codex")) == (
        False,
        "RECOVERY_HEALTHY_RUNTIME_ACTIVE",
    )


def test_exact_idle_runtime_is_retired_with_exact_identity(monkeypatch):
    target = _target("bash")
    retired = []
    monkeypatch.setattr(service.tmux_client, "window_exists", lambda *_args: True)
    monkeypatch.setattr(service.tmux_client, "exact_runtime_target", lambda *_args: target)
    monkeypatch.setattr(
        service.tmux_client,
        "retire_runtime_pane",
        lambda observed: retired.append(observed) or True,
    )
    monkeypatch.setattr(
        service, "_runtime_process_tree_absent", lambda *_args, **_kwargs: (True, None)
    )
    assert service._retire_recovery_runtime(_metadata()) == (True, None)
    assert retired == [target]


def test_missing_tmux_window_does_not_override_live_process_tree(monkeypatch, tmp_path):
    child = tmp_path / "4321"
    child.mkdir()
    fields = ["S", "1", "1234", "1234", *(["0"] * 15), "8765"]
    (child / "stat").write_text(f"4321 (orphaned provider) {' '.join(fields)}\n", encoding="utf-8")
    monkeypatch.setattr(service.tmux_client, "window_exists", lambda *_args: False)

    assert service._retire_recovery_runtime(_metadata(), proc_root=tmp_path) == (
        False,
        "RECOVERY_RUNTIME_PROCESS_TREE_ACTIVE",
    )


def test_generation_mismatch_fails_closed(monkeypatch):
    wrong = _target("bash")
    wrong.runtime_generation = "22222222-2222-4222-8222-222222222222"
    monkeypatch.setattr(service.tmux_client, "window_exists", lambda *_args: True)
    monkeypatch.setattr(service.tmux_client, "exact_runtime_target", lambda *_args: wrong)
    assert service._retire_recovery_runtime(_metadata()) == (
        False,
        "RECOVERY_RUNTIME_AUTHORITY_AMBIGUOUS",
    )
