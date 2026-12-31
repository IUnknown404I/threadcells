"""Review evidence must not depend on EOF from an MCP worker's stdio."""

import subprocess
import sys

from cli_agent_orchestrator.clients import database


def test_review_source_tracks_exact_commit_and_dirty_worktree(tmp_path, monkeypatch):
    root = tmp_path / "Проверка проекта"
    root.mkdir()

    def git(*args):
        return subprocess.check_output(["git", "-C", root, *args]).decode().strip()

    git("init", "-q")
    assert database._git_review_snapshot(str(root)) is None
    git(
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.invalid",
        "commit",
        "--allow-empty",
        "-qm",
        "init",
    )
    head = git("rev-parse", "HEAD")
    other = tmp_path / "other"
    subprocess.run(["git", "init", "-q", str(other)], check=True)
    monkeypatch.setenv("GIT_DIR", str(other / ".git"))
    monkeypatch.setenv("GIT_WORK_TREE", str(other))
    monkeypatch.setenv("GIT_INDEX_FILE", str(other / ".git/index"))
    assert database._git_review_snapshot(str(root)) == (head, True)
    assert database._git_review_revision_available(str(root), head)
    assert not database._git_review_revision_available(str(root), "0" * 40)
    (root / "new file").write_text("change")
    assert database._git_review_snapshot(str(root)) == (head, False)


def test_review_git_timeout_does_not_wait_for_inherited_output(tmp_path, monkeypatch):
    """An orphan reader holding the handles must not delay transaction rollback."""
    run = subprocess.run
    script = tmp_path / "hold.py"
    script.write_text(
        "import sys, time, pathlib\n"
        "for _ in range(200):\n"
        "    if pathlib.Path(sys.argv[1]).exists(): break\n"
        "    time.sleep(0.05)\n"
    )
    release = tmp_path / "stop"
    keeper = None

    def wrapped_git(argv, **options):
        nonlocal keeper
        assert options["stdin"] == options["stderr"] == subprocess.DEVNULL
        assert options["stdout"].seekable()
        assert options["timeout"] == 5
        keeper = subprocess.Popen(
            [sys.executable, "-I", script, release],
            stdin=subprocess.DEVNULL,
            stdout=options["stdout"],
            stderr=subprocess.DEVNULL,
        )
        options["timeout"] = 0.15
        return run([sys.executable, "-I", script, release], **options)

    monkeypatch.setattr(database.subprocess, "run", wrapped_git)
    try:
        assert database._git_review_snapshot(str(tmp_path)) is None
        assert keeper is not None and keeper.poll() is None
    finally:
        release.touch()
        if keeper is not None:
            keeper.wait(timeout=12)
