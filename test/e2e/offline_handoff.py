"""Check a two-terminal handoff with the sample adapter and a deterministic CLI.

From a disposable Linux clone as a regular user, run
    python3 scripts/quickstart.py --install-only
    python3 test/e2e/offline_handoff.py

The first step downloads build dependencies. The second uses the same uv
cache offline. It starts a private tmux server, SQLite database and loopback
API via Quick Setup, checks MCP tool calls and an Inbox delivery, then
confirms that the same result is searchable in History after a restart.
No provider sign-in or model turn is involved. Use a trusted checkout
because this test runs its adapter and helper programs on your machine.

Pass --serve for manual checks on the printed loopback URL. Create a session
using community.echo, offline-supervisor and the sample project. Send
"Review README.md" from Workflow Composer. Stop the server with Ctrl+C.
"""

import argparse
import hashlib
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import uuid
from contextlib import contextmanager
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import ProxyHandler, Request, build_opener

ROOT = Path(__file__).resolve().parents[2]
BIN = ROOT / ".threadcells/venv/bin"
API = build_opener(ProxyHandler({}))
README = b"# First project\n"
TASK = "Review README.md"
NOTE = "Received the local README review."


def check(condition, detail):
    if not condition:
        raise RuntimeError(detail)


def setup(home):
    check(
        (ROOT / ".threadcells/etc/candidate-manifest.json").is_file()
        and (BIN / "threadcells-server").is_file(),
        "Run quickstart.py --install-only first",
    )
    cli = home / "bin"
    cli.mkdir()
    executable = cli / "threadcells-echo-agent"
    shutil.copyfile(Path(__file__).parent / "fixtures/local_agent.py", executable)
    executable.chmod(0o700)
    # Keep the test PATH in the temporary tmux server. Login shell profiles
    # can reset it or inadvertently add globally installed provider CLIs.
    (home / ".tmux.conf").write_text('set -g default-command "exec /bin/bash --noprofile --norc"\n')
    packages = home / "adapter"
    subprocess.run(
        [
            "uv",
            "pip",
            "install",
            "--offline",
            "--no-deps",
            "--target",
            packages,
            "--python",
            BIN / "python",
            ROOT / "examples/provider-adapters/threadcells-echo",
        ],
        check=True,
    )
    env = {
        "PATH": f"{cli}:{BIN}:/usr/bin:/bin",
        "HOME": str(home),
        "SHELL": "/bin/bash",
        "CAO_HOME_DIR": str(home / "state"),
        "TMUX_TMPDIR": str(home),
        "PYTHONPATH": str(packages),
        "LANG": "C.UTF-8",
        "HISTFILE": os.devnull,
        "CAO_API_HOST": "127.0.0.1",
    }
    profiles = home / "state/agent-store"
    profiles.mkdir(parents=True)
    # The sample reads a file. Formal managed reviews require a separate
    # review revision, so use an ordinary worker with read-only instructions.
    for name, role in (("supervisor", "supervisor"), ("reviewer", "worker")):
        template = ROOT / "examples/threadcells-starter" / f"{name}.md"
        (profiles / f"offline-{name}.md").write_text(
            f"---\nprovider: community.echo\nrole: {role}\n"
            "allowedTools: ['fs_read', '@cao-mcp-server']\n---\n" + template.read_text()
        )
    project = home / "project"
    project.mkdir()
    (project / "README.md").write_bytes(README)
    for args in (
        ["init", "-q"],
        ["add", "README.md"],
        [
            "-c",
            "user.name=Demo",
            "-c",
            "user.email=demo@example.invalid",
            "commit",
            "-qm",
            "First project",
        ],
    ):
        subprocess.run(["git", *args], cwd=project, env=env, check=True)
    return env, project


def verify_inbox(request, agent, session):
    path = f"/terminals/{agent}/inbox/messages"
    note = {"sender_id": "owner", "message": NOTE, "expected_session_id": session}
    sent = request(path, note)
    check(sent["success"] and sent["receiver_id"] == agent, "Inbox did not accept the note")
    for _ in range(60):
        for row in request(path, recent="true"):
            if row["id"] != sent["message_id"]:
                continue
            check(row["message"] == NOTE, "Inbox content changed in transit")
            check(row["status"] != "failed", "Inbox marked the accepted note as failed")
            if row["status"] == "delivered":
                output = request(f"/terminals/{agent}/output", mode="last")
                if "Inbox message received locally." in output["output"]:
                    return
        time.sleep(0.3)
    raise TimeoutError("Missing delivery or reply to the Inbox note")


def verify_logs(home):
    # The terminal transcript intentionally contains the task. General logs
    # should contain neither task text nor a workflow binding.
    logs = [home / "server.log", *(home / "state/logs").glob("cao_*.log")]
    for log in logs:
        text = log.read_text(errors="replace")
        for marker in (
            "?message=",
            "&message=",
            "binding=",
            '"binding":',
            TASK,
            NOTE,
            "Check the sample README.md",
        ):
            check(marker not in text, f"Unexpected payload in {log.name}")


def verify_exit(request, agent_id, worker, sock, env):
    inventory = ["tmux", "-S", sock, "list-panes", "-a", "-F", "#{pane_id}"]
    # Acknowledgement unlocks retirement by the workflow daemon. One tick
    # and the provider's exit confirmation can both outlive the Inbox reply.
    deadline = time.monotonic() + 10
    while True:
        state = request(f"/terminals/{worker}")
        panes = subprocess.check_output(inventory, env=env, timeout=3).splitlines()
        if state["lifecycle"] == "exited" and len(panes) == 1:
            break
        if time.monotonic() >= deadline:
            raise TimeoutError(
                f"Reviewer did not retire (lifecycle={state['lifecycle']}, "
                f"status={state['status']}, tmux panes={len(panes)})"
            )
        time.sleep(0.25)
    outcome = request(f"/terminals/{agent_id}/exit", {})
    check(outcome["success"] and outcome["command_delivered"], "Exit command was not delivered")
    check(outcome["lifecycle"] == "exited", "Provider did not exit")
    check(request(f"/terminals/{agent_id}")["lifecycle"] == "exited", "Exit was not persisted")
    # The isolated tmux server belongs to this exercise alone. Once the
    # reviewer and supervisor retire, no interactive shell should remain.
    remaining = subprocess.run(inventory, capture_output=True, env=env, timeout=3)
    check(not remaining.stdout.strip(), "A tmux pane was left behind after exit")


def verify_terminal(port, agent):
    from websockets.sync.client import connect

    # The launcher deliberately has no TERM, like a headless system service.
    with connect(
        f"ws://127.0.0.1:{port}/terminals/{agent}/ws", open_timeout=5, close_timeout=2, proxy=None
    ) as stream:
        screen = b""
        for _ in range(10):
            screen += stream.recv(timeout=5)
            check(b"open terminal failed" not in screen, "Unable to attach tmux to the WebSocket")
            if b"THREADCELLS_ECHO_READY" in screen:
                return
        raise RuntimeError("No terminal prompt over WebSocket")


@contextmanager
def run_server(home, env, port, request):
    with (home / "server.log").open("a") as log:
        server = subprocess.Popen(
            [sys.executable, ROOT / "scripts/quickstart.py", "--port", str(port)],
            env=env,
            cwd=home,
            stdout=log,
            stderr=log,
        )
        try:
            for _ in range(100):
                check(server.poll() is None, "ThreadCells stopped before it was ready")
                try:
                    if request("/health")["status"] == "ok":
                        break
                except URLError:
                    time.sleep(0.3)
            else:
                raise TimeoutError("ThreadCells did not start")
            yield server
        finally:
            server.terminate()
            try:
                server.wait(timeout=10)
            except subprocess.TimeoutExpired:
                server.kill()
                server.wait()


def verify_history(request, session, agent_id):
    items = request(
        "/ui/interactions/search",
        {"session_id": session, "interaction_type": "delegation", "query": "README.md"},
    )["items"]
    check(len(items) == 1, "Expected a single handoff in History")
    item = items[0]
    check(item["delivery"]["acknowledged"], "Result not acknowledged")
    check(item["source"]["terminal_id"] == agent_id, "Wrong supervisor")
    worker = item["source"]["target_terminal_id"]
    check(worker and worker != agent_id, "Worker was not created")
    check(item["task_type"] == "handoff", "Unexpected delegation type")
    record = request("/delegation-results/" + item["result"]["id"])
    check(record["status"] == "complete", "Result incomplete")
    check(
        record["parent_terminal_id"] == agent_id and record["child_terminal_id"] == worker,
        "Result delivered to the wrong terminal",
    )
    check(record["document"]["checks"][0]["outcome"] == "passed", "Git check missing")
    check(
        hashlib.sha256(README).hexdigest() in record["document"]["body_markdown"],
        "Result mismatch",
    )
    return item["result"]["id"], worker


def exercise(home, serve, port):
    env, project = setup(home)
    sock = home / f"tmux-{os.getuid()}/default"
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", port))
        port = probe.getsockname()[1]
    env["CAO_API_PORT"] = str(port)
    url = f"http://127.0.0.1:{port}"

    def request(path, data=None, **params):
        req = Request(
            url + path + ("?" + urlencode(params) if params else ""),
            data=None if data is None else json.dumps(data).encode(),
            headers={"Content-Type": "application/json"},
        )
        try:
            with API.open(req, timeout=30) as reply:
                return json.load(reply)
        except HTTPError as error:
            raise RuntimeError(f"{path} returned HTTP {error.code}") from error

    try:
        with run_server(home, env, port, request) as server:
            providers = subprocess.check_output(
                ["threadcells", "providers", "list"], env=env, cwd=home
            )
            check(b"community.echo" in providers, "Example adapter not installed")
            profiles = request("/agents/profiles")
            check(
                {"offline-supervisor", "offline-reviewer"} <= {p["name"] for p in profiles},
                "Test profiles unavailable",
            )
            registered = request(
                "/projects", {"path": str(project), "name": "First project", "isDefault": True}
            )
            print(f"Ready at {url} with community.echo and offline-supervisor", flush=True)
            if serve:
                server.wait()
                return
            terminal = request(
                "/sessions",
                {},
                provider="community.echo",
                agent_profile="offline-supervisor",
                projectId=registered["projectId"],
            )
            check(terminal["provider"] == "community.echo", "Unexpected provider")
            agent_id = terminal["id"]
            for _ in range(80):
                if request(f"/terminals/{agent_id}")["status"] == "idle":
                    break
                time.sleep(0.3)
            else:
                raise TimeoutError("Agent not ready")
            verify_terminal(port, agent_id)
            outcome = request(
                f"/terminals/{agent_id}/workflow-input",
                {"message": TASK, "request_id": str(uuid.uuid4())},
            )
            check(outcome["accepted"] and not outcome["duplicate"], "Task not admitted")
            session = terminal["session_id"]
            observed_processing = False
            for _ in range(100):
                current = request(f"/terminals/{agent_id}")
                observed_processing |= current["status"] == "processing"
                if current["workflow_status"] == "terminal":
                    break
                check(current.get("lifecycle") != "exited", "Supervisor exited early")
                check(current.get("workflow_status") != "owner_gate", "Workflow needs an owner")
                time.sleep(1)
            else:
                raise TimeoutError("Workflow did not complete")
            check(observed_processing, "Supervisor never reported Processing during handoff")
            result_id, worker = verify_history(request, session, agent_id)
            verify_inbox(request, agent_id, session)
            verify_exit(request, agent_id, worker, sock, env)
        # Restart with the same SQLite state and require the same evidence.
        with run_server(home, env, port, request):
            check(
                verify_history(request, session, agent_id) == (result_id, worker),
                "History changed on restart",
            )
        verify_logs(home)
        print("Verified MCP handoff, acknowledgement, Inbox, exit, History after restart and logs")
    finally:
        subprocess.run(["tmux", "-S", sock, "kill-server"], env=env, capture_output=True)
        for _ in range(40):
            if not sock.exists():
                break
            time.sleep(0.05)


if __name__ == "__main__":
    if Path(sys.executable).parent != BIN and (BIN / "python").is_file():
        os.execv(BIN / "python", [str(BIN / "python"), *sys.argv])
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--serve", action="store_true")
    parser.add_argument("--port", type=int, default=0)
    args = parser.parse_args()
    try:
        with tempfile.TemporaryDirectory(prefix="offline-") as work:
            exercise(Path(work), args.serve, args.port)
    except KeyboardInterrupt:
        pass
