"""Check a two-terminal handoff with the sample adapter and a deterministic CLI.

From a disposable Linux clone as a regular user, run
    python3 scripts/quickstart.py --install-only
    python3 test/e2e/offline_handoff.py

The first step downloads build dependencies. The second uses the same uv
cache offline. It starts a private tmux server, SQLite database and loopback
API via Quick Setup, checks MCP tool calls and an Inbox delivery, then
confirms that the same result is searchable in History after a restart.
On Windows run `uv run --locked python test/e2e/offline_handoff.py` after
`uv sync --locked --dev`. Pass `--installer path-to-setup.exe` to use a fresh
portable installation for both the server and its MCP sidecar.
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
WIN = sys.platform == "win32"
BIN = Path(sys.executable).parent if WIN else ROOT / ".threadcells/venv/bin"
API = build_opener(ProxyHandler({}))
README = b"# First project\n"
TASK = "Review README.md"
NOTE = "Received the local README review."


def check(condition, detail):
    if not condition:
        raise RuntimeError(detail)


def windows_setup(home, installer=None):
    """Build the example into an isolated target, using a native CLI stub."""
    check((BIN / "threadcells-server.exe").is_file(), "Run with the project venv")
    package = home / "example"
    shutil.copytree(ROOT / "examples/provider-adapters/threadcells-echo", package)
    shutil.copyfile(
        Path(__file__).parent / "fixtures/local_agent.py",
        package / "threadcells_echo_adapter/local_agent.py",
    )
    with (package / "pyproject.toml").open("a", encoding="utf-8") as project:
        project.write(
            '\n[project.scripts]\nthreadcells-echo-agent = "threadcells_echo_adapter.local_agent:main"\n'
        )
    packages = home / "adapter"
    subprocess.run(
        [
            "uv",
            "pip",
            "install",
            "--offline",
            "--no-build-isolation",
            "--no-deps",
            "--target",
            packages,
            "--python",
            sys.executable,
            package,
        ],
        check=True,
    )
    env = {
        k: os.environ[k]
        for k in ("SYSTEMROOT", "WINDIR", "COMSPEC", "PATHEXT", "TEMP", "TMP", "SYSTEMDRIVE")
        if k in os.environ
    }
    git = shutil.which("git")
    check(git, "Install Git for Windows")
    env.update(
        PATH=os.pathsep.join(
            map(
                str,
                (
                    packages / "Scripts",
                    packages / "bin",
                    BIN,
                    Path(git).parent,
                    Path(env["SYSTEMROOT"]) / "System32",
                ),
            )
        ),
        HOME=str(home),
        USERPROFILE=str(home),
        APPDATA=str(home / "roaming"),
        LOCALAPPDATA=str(home / "local"),
        CAO_HOME_DIR=str(home / "state"),
        CAO_API_HOST="127.0.0.1",
        PYTHONPATH=str(packages),
        PYTHONUTF8="1",
        GIT_CONFIG_NOSYSTEM="1",
        GIT_CONFIG_GLOBAL=os.devnull,
        THREADCELLS_MCP_SERVER_COMMAND=str(BIN / "threadcells-mcp-server.exe"),
    )
    if installer:
        target = home / "Windows Приложение"
        setup_exe = installer.resolve(strict=True)
        with setup_exe.open("rb") as handle:
            check(
                hashlib.file_digest(handle, "sha256").hexdigest()
                == setup_exe.with_suffix(".exe.sha256").read_text("ascii").split()[0],
                "Unexpected installer checksum",
            )
        subprocess.run(
            subprocess.list2cmdline([str(setup_exe), "/S", "/PORTABLE"]) + " /D=" + str(target),
            check=True,
            timeout=120,
        )
        app = target / "app"
        # The embedded interpreter ignores PYTHONPATH. Install the external
        # test adapter only into this disposable app, never a real install.
        site = app / "runtime/Lib/site-packages"
        check(
            site.is_dir() and (target / "portable.ini").exists(),
            "Expected an isolated Windows install",
        )
        for item in packages.glob("threadcells_echo_adapter*"):
            shutil.copytree(item, site / item.name)
        env.update(
            PATH=str(app / "bin") + ";" + env["PATH"],
            THREADCELLS_MCP_SERVER_COMMAND=str(app / "bin/threadcells-mcp-server.exe"),
        )
    return env


def setup(home, installer=None):
    if WIN:
        env = windows_setup(home, installer)
    else:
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
        (home / ".tmux.conf").write_text(
            'set -g default-command "exec /bin/bash --noprofile --norc"\n'
        )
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
    # Exercise the actual read-only worktree and its Git revision checks.
    for name, role in (("supervisor", "supervisor"), ("reviewer", "reviewer")):
        template = ROOT / "examples/threadcells-starter" / f"{name}.md"
        (profiles / f"offline-{name}.md").write_text(
            f"---\nprovider: community.echo\nrole: {role}\n"
            "allowedTools: ['fs_read', '@cao-mcp-server']\n---\n"
            + template.read_text(encoding="utf-8"),
            encoding="utf-8",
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


def windows_hosts(server):
    """Only inspect hosts descended from this disposable test server."""
    import psutil

    hosts = []
    for child in psutil.Process(server.pid).children(recursive=True):
        try:
            if "cli_agent_orchestrator.clients.windows_host" in child.cmdline():
                hosts.append(child)
        except psutil.NoSuchProcess:
            continue
    return hosts


def verify_exit(request, agent_id, worker, sock, env, server):
    inventory = ["tmux", "-S", sock, "list-panes", "-a", "-F", "#{pane_id}"]
    # Acknowledgement unlocks retirement by the workflow daemon. One tick
    # and the provider's exit confirmation can both outlive the Inbox reply.
    deadline = time.monotonic() + 10
    while True:
        state = request(f"/terminals/{worker}")
        panes = [] if WIN else subprocess.check_output(inventory, env=env, timeout=3).splitlines()
        if state["lifecycle"] == "exited" and (WIN or len(panes) == 1):
            break
        if time.monotonic() >= deadline:
            raise TimeoutError(
                f"Reviewer did not retire (lifecycle={state['lifecycle']}, "
                f"status={state['status']}, tmux panes={len(panes)})"
            )
        time.sleep(0.25)
    if WIN:
        hosts = windows_hosts(server)
        check(hosts, "Missing live Windows supervisor before exit")
    # Inbox can render a reply before the transport releases its lease.
    # Only the explicit pre-dispatch busy rejection permits another exit.
    deadline = time.monotonic() + 5
    while True:
        try:
            outcome = request(f"/terminals/{agent_id}/exit", {})
            break
        except RuntimeError as error:
            cause = error.__cause__
            if not isinstance(cause, HTTPError) or cause.code != 503:
                raise
            detail = json.load(cause).get("detail")
            if (
                not isinstance(detail, dict)
                or detail.get("reason_code") != "EXIT_RUNTIME_OPERATION_BUSY"
                or time.monotonic() >= deadline
            ):
                raise
            time.sleep(0.25)
    check(outcome["success"] and outcome["command_delivered"], "Exit command was not delivered")
    check(outcome["lifecycle"] == "exited", "Provider did not exit")
    check(request(f"/terminals/{agent_id}")["lifecycle"] == "exited", "Exit was not persisted")
    if WIN:
        import psutil

        _, remaining_hosts = psutil.wait_procs(hosts, timeout=6)
        check(not remaining_hosts and not windows_hosts(server), "A ConPTY host survived exit")
        return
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
            (
                [
                    str(
                        Path(env["THREADCELLS_MCP_SERVER_COMMAND"]).with_name(
                            "threadcells-server.exe"
                        )
                    ),
                    "--port",
                    str(port),
                ]
                if WIN
                else [sys.executable, ROOT / "scripts/quickstart.py", "--port", str(port)]
            ),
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
                except (URLError, ConnectionError):
                    time.sleep(0.3)
            else:
                raise TimeoutError("ThreadCells did not start")
            yield server
        finally:
            if WIN:
                # The venv console launcher on Windows is a redirector. Stop
                # the actual ASGI process before reusing its port and state.
                import psutil

                if server.poll() is None:
                    children = psutil.Process(server.pid).children(recursive=True)
                    for child in children:
                        try:
                            child.terminate()
                        except psutil.NoSuchProcess:
                            pass
                    psutil.wait_procs(children, timeout=5)
            server.terminate()
            try:
                server.wait(timeout=10)
            except subprocess.TimeoutExpired:
                server.kill()
                server.wait()


def verify_history(request, session, agent_id, revision):
    # A child can retire while a history snapshot is being read. Refresh
    # the snapshot in that case, never accepting duplicate results.
    deadline = time.monotonic() + 5
    while True:
        items = request(
            "/ui/interactions/search",
            {"session_id": session, "interaction_type": "delegation", "query": "README.md"},
        )["items"]
        if items or time.monotonic() >= deadline:
            break
        time.sleep(0.25)
    check(len(items) == 1, "Expected a single handoff in History")
    item = items[0]
    check(item["delivery"]["acknowledged"], "Result not acknowledged")
    check(item["source"]["terminal_id"] == agent_id, "Wrong supervisor")
    worker = item["source"]["target_terminal_id"]
    check(worker and worker != agent_id, "Worker was not created")
    check(item["task_type"] == "handoff", "Unexpected delegation type")
    record = request("/delegation-results/" + item["result"]["id"])
    check(record["status"] == "complete", "Result incomplete")
    check((record.get("review") or {}).get("revision") == revision, "Wrong Git review revision")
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


def exercise(home, serve, port, installer=None, flow=None):
    env, project = setup(home, installer)
    revision = subprocess.check_output(
        ["git", "-C", project, "rev-parse", "HEAD"], env=env, text=True
    ).strip()
    sock = None if WIN else home / f"tmux-{os.getuid()}/default"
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
            if flow:
                (project / "unsaved.txt").write_bytes(b"local edits\n")
                before_status = subprocess.check_output(
                    ["git", "status", "--porcelain"], cwd=project, env=env
                )
                request(
                    "/flows",
                    {
                        "name": "offline-review",
                        "schedule": "* * * * *" if flow == "scheduled" else "0 0 1 1 *",
                        "agent_profile": "offline-supervisor",
                        "provider": "community.echo",
                        "prompt_template": TASK,
                        "projectId": registered["projectId"],
                    },
                )
                try:
                    request("/flows/offline-review/run", {})
                except RuntimeError as exc:
                    cause = exc.__cause__
                    check(
                        isinstance(cause, HTTPError) and cause.code == 409,
                        "Unexpected Git check failure",
                    )
                    check(
                        json.load(cause)["detail"]["reason_code"] == "FLOW_PROJECT_NOT_READY",
                        "Wrong blocker",
                    )
                else:
                    raise AssertionError("Flow launched from an uncommitted source")
                check(not request("/sessions"), "Rejected flow created a session")
                check(
                    not request("/flows/offline-review")["last_run"],
                    "Rejected flow marked as launched",
                )
                check(
                    (project / "unsaved.txt").read_bytes() == b"local edits\n", "Local file changed"
                )
                check(
                    subprocess.check_output(["git", "status", "--porcelain"], cwd=project, env=env)
                    == before_status,
                    "Local changes lost",
                )
                (project / "unsaved.txt").rename(home / "saved-test-file.txt")
                if flow == "scheduled":
                    for _ in range(145):
                        if request("/flows/offline-review")["last_run"]:
                            break
                        time.sleep(1)
                    else:
                        raise TimeoutError("Scheduler did not run the flow")
                    request("/flows/offline-review/disable", {})
                else:
                    check(request("/flows/offline-review/run", {})["executed"], "Flow skipped")
                sessions = request("/sessions")
                check(len(sessions) == 1, "Flow should launch one session")
                agents = request("/sessions/" + sessions[0]["id"] + "/terminals")
                terminal = next(
                    request("/terminals/" + t["id"])
                    for t in agents
                    if t["agent_profile"] == "offline-supervisor"
                )
                agent_id = terminal["id"]
            else:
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
            result_id, worker = verify_history(request, session, agent_id, revision)
            verify_inbox(request, agent_id, session)
            verify_exit(request, agent_id, worker, sock, env, server)
        # Restart with the same SQLite state and require the same evidence.
        with run_server(home, env, port, request):
            check(
                verify_history(request, session, agent_id, revision) == (result_id, worker),
                "History changed on restart",
            )
        if flow:
            check((project / "README.md").read_bytes() == README, "Flow changed source content")
            check(
                not subprocess.check_output(["git", "status", "--porcelain"], cwd=project, env=env),
                "Flow changed project files",
            )
            check(
                subprocess.check_output(
                    ["git", "rev-parse", "HEAD"], cwd=project, env=env, text=True
                ).strip()
                == revision,
                "Flow moved source HEAD",
            )
        verify_logs(home)
        print("Verified MCP handoff, acknowledgement, Inbox, exit, History after restart and logs")
    finally:
        if not WIN:
            subprocess.run(["tmux", "-S", sock, "kill-server"], env=env, capture_output=True)
            for _ in range(40):
                if not sock.exists():
                    break
                time.sleep(0.05)


if __name__ == "__main__":
    if not WIN and Path(sys.executable).parent != BIN and (BIN / "python").is_file():
        os.execv(BIN / "python", [str(BIN / "python"), *sys.argv])
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--serve", action="store_true")
    parser.add_argument(
        "--flow", choices=("manual", "scheduled"), help="Start the task from a registered flow"
    )
    parser.add_argument("--port", type=int, default=0)
    parser.add_argument("--installer", type=Path)
    args = parser.parse_args()
    if args.installer and not WIN:
        parser.error("--installer requires Windows")
    try:
        with tempfile.TemporaryDirectory(prefix="offline-") as work:
            exercise(Path(work), args.serve, args.port, args.installer, args.flow)
    except KeyboardInterrupt:
        pass
