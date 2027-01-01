"""Windows and Linux mixed-provider smoke with a real Harness SDK and local model responses.

Run uv run --locked python test/e2e/mixed_providers.py --install to test
the locked npm install in a temporary ThreadCells home. Alternatively pass
--runtime with a managed provider-tools/dsh directory to copy it offline.
Pass --installer on Windows to run the server, both agents and MCP from a portable install.
No external model, operator credentials or existing workspace are used.
Endpoint substitution lives in these test processes, never in the installed product.
"""

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import uuid
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

WIN = sys.platform == "win32"
SCRIPT = Path(__file__).resolve()
KEY = "sk-local-mixed-fixture-only"
README = b"# First project\n"


def launch_fixture():
    from cli_agent_orchestrator.providers import deepseek_terminal as terminal

    mode, port, *args = sys.argv[1:]
    url = f"http://127.0.0.1:{int(port)}"
    if mode == "terminal":
        from cli_agent_orchestrator.providers import deepseek_api, deepseek_harness

        deepseek_api.API_URL = url
        os.environ["NO_PROXY"] = "127.0.0.1,localhost"
        original = deepseek_harness._environment
        deepseek_harness._environment = lambda home, ctx: dict(
            original(home, ctx), DEEPSEEK_BASE_URL=url
        )
        sys.argv = [str(SCRIPT), *args]
        raise SystemExit(terminal.main())
    from cli_agent_orchestrator.api.main import main

    argv = terminal.python_argv

    def test_argv(module, path):
        command = argv(module, path)
        return [*command[: command.index("-m")], str(SCRIPT), "terminal", port, str(path)]

    terminal.python_argv = test_argv
    sys.argv = [str(SCRIPT), *args]
    main()


class Model(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        print(self.path, flush=True)
        assert KEY not in str(body)
        messages = body["messages"]
        if self.path == "/v1/messages":
            from fixtures.deepseek_messages import reply

            assert self.headers.get("x-api-key") == KEY
            assert body["model"] == "deepseek-flash"
            names = [x["name"] for x in body["tools"]]
            prefix = "mcp__threadcells__"
            assert prefix + "read_file" in names and prefix + "write_file" not in names
            step = self.server.reviewer
            self.server.reviewer += 1
            turn = int(re.search(r"logical-turn=(\d+)", str(messages))[1])
            digest = "README.md SHA-256 " + hashlib.sha256(README).hexdigest()
            if step == 2:
                assert "First project" in str(messages)
            sequence = [
                ("claim_workflow_turn_receipt", {"logical_turn_id": turn}),
                ("read_file", {"path": "README.md"}),
                (
                    "submit_handoff_result_v1",
                    {
                        "logical_turn_id": turn,
                        "document": {
                            "format": "v1",
                            "summary": "README.md checked",
                            "body_markdown": digest,
                            "changed_files": [],
                            "checks": [{"command": "read_file README.md", "outcome": "passed"}],
                            "risks": [],
                            "blockers": [],
                        },
                    },
                ),
            ]
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.end_headers()
            if step < len(sequence):
                method, arguments = sequence[step]
                print("Harness", method, flush=True)
                reply(self.wfile, body, tool=prefix + method, arguments=arguments)
            else:
                reply(self.wfile, body, text="Review delivered")
            return
        if self.path == "/v1/chat/completions":
            assert not self.headers.get("Authorization") and "thinking" not in body
            assert body["model"] == "local-coordinator"
            if body["tools"][0]["function"]["name"] == "check_connection":
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(
                    json.dumps(
                        {
                            "choices": [
                                {
                                    "finish_reason": "tool_calls",
                                    "message": {
                                        "tool_calls": [
                                            {
                                                "id": "verify",
                                                "type": "function",
                                                "function": {
                                                    "name": "check_connection",
                                                    "arguments": "{}",
                                                },
                                            }
                                        ]
                                    },
                                }
                            ]
                        }
                    ).encode()
                )
                return
        else:
            assert self.headers.get("Authorization") == "Bearer " + KEY
            assert self.path == "/chat/completions" and body["model"] == "deepseek-v4-pro"
        latest = max(i for i, m in enumerate(messages) if m["role"] == "user")
        content = messages[latest]["content"]
        turn = int(re.search(r"logical-turn=(\d+)", content)[1])
        cb = re.search(r"child_terminal_id=([\w-]+); result_id=([\w-]+)", content)
        steps = [("claim_workflow_turn_receipt", {})]
        if cb:
            steps.extend(
                [
                    ("read_delegation_result", {"result_id": cb[2]}),
                    (
                        "acknowledge_assigned_result",
                        {"child_terminal_id": cb[1], "result_id": cb[2]},
                    ),
                    ("complete_workflow", {"reason": "Received README.md review"}),
                ]
            )
        else:
            steps.append(
                (
                    "handoff",
                    {"agent_profile": "reviewer", "message": "Check README.md", "timeout": 80},
                )
            )
        step = sum(m["role"] == "tool" for m in messages[latest:])
        if step < len(steps):
            method, payload = steps[step]
            print("API", method, flush=True)
            assert method in [t["function"]["name"] for t in body["tools"]]
            answer = {
                "role": "assistant",
                "content": None,
                "tool_calls": [
                    {
                        "id": "use_" + uuid.uuid4().hex,
                        "type": "function",
                        "function": {
                            "name": method,
                            "arguments": json.dumps(dict(payload, logical_turn_id=turn)),
                        },
                    }
                ],
            }
            reason = "tool_calls"
        else:
            answer = {"role": "assistant", "content": "Review submitted"}
            reason = "stop"
        raw = json.dumps(
            {
                "choices": [{"finish_reason": reason, "message": answer}],
                "usage": {"prompt_tokens": 42, "completion_tokens": 8},
            }
        ).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)


@contextmanager
def run(home, env, api_port, local_port, python):
    from urllib.error import HTTPError, URLError
    from urllib.parse import urlencode
    from urllib.request import Request

    from offline_handoff import API

    def request(path, data=None, **params):
        req = Request(
            f"http://127.0.0.1:{api_port}{path}" + ("?" + urlencode(params) if params else ""),
            data=None if data is None else json.dumps(data).encode(),
            headers={"Content-Type": "application/json", "X-ThreadCells-Client": "cli"},
        )
        try:
            with API.open(req, timeout=105) as response:
                return json.load(response)
        except HTTPError as error:
            # verify_exit retries only a proven pre-dispatch busy rejection.
            raise RuntimeError(f"{path} returned HTTP {error.code}") from error

    with (home / "server.log").open("a") as log:
        proc = subprocess.Popen(
            [python, "-I", SCRIPT, "server", str(local_port), "--port", str(api_port)],
            cwd=home,
            env=env,
            stdout=log,
            stderr=log,
        )
        try:
            for _ in range(130):
                assert proc.poll() is None, "server terminated"
                try:
                    if request("/health")["status"] == "ok":
                        break
                except (URLError, ConnectionError):
                    time.sleep(0.2)
            else:
                raise TimeoutError("Local service did not become ready")
            yield request, proc
        finally:
            if proc.poll() is None:
                if WIN:
                    import psutil

                    children = psutil.Process(proc.pid).children(recursive=True)
                    for child in children:
                        try:
                            child.terminate()
                        except psutil.NoSuchProcess:
                            pass
                    psutil.wait_procs(children, timeout=4)
                proc.terminate()
            proc.wait(timeout=15)


def linux_setup(home):
    """Use an isolated tmux socket, private state and the current project venv."""
    binary = Path(sys.executable).parent
    env = {
        "PATH": f"{binary}:/usr/bin:/bin",
        "HOME": str(home),
        "SHELL": "/bin/bash",
        "CAO_HOME_DIR": str(home / "state"),
        "CAO_API_HOST": "127.0.0.1",
        "TMUX_TMPDIR": str(home),
        "THREADCELLS_MCP_SERVER_COMMAND": str(binary / "threadcells-mcp-server"),
        "LANG": "C.UTF-8",
        "HISTFILE": os.devnull,
        "TERM": "xterm-256color",
    }
    (home / ".tmux.conf").write_text('set -g default-command "exec /bin/bash --noprofile --norc"\n')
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


def prepare_runtime(home, runtime, python):
    """Exercise production discovery, even when reusing a downloaded SDK."""
    state = home / "state"
    target = state / "provider-tools/dsh"
    node = "node.exe" if WIN else "node"
    if runtime is None:
        env = {
            k: v
            for k, v in os.environ.items()
            if k.upper()
            in {
                "PATH",
                "SYSTEMROOT",
                "WINDIR",
                "COMSPEC",
                "PATHEXT",
                "TEMP",
                "TMP",
                "TMPDIR",
                "NODE_EXTRA_CA_CERTS",
                "HTTP_PROXY",
                "HTTPS_PROXY",
                "NO_PROXY",
                "LANG",
            }
        }
        env.update(
            HOME=str(home),
            USERPROFILE=str(home),
            CAO_HOME_DIR=str(state),
            APPDATA=str(home / "roaming"),
            LOCALAPPDATA=str(home / "local"),
        )
        subprocess.run(
            [
                python,
                "-I",
                "-B",
                "-c",
                "from cli_agent_orchestrator.providers.installation import install; install('dsh')",
            ],
            env=env,
            cwd=home,
            check=True,
            timeout=540,
        )
    else:
        source = runtime.resolve(strict=True)
        if (
            not (source / node).is_file()
            or not (source / "node_modules/@deepseek-ai/dsh/lib/bin.js").is_file()
        ):
            raise ValueError("Expected a managed DeepSeek Harness directory")
        target.mkdir(parents=True)
        shutil.copy2(source / node, target / node)
        shutil.copytree(source / "node_modules", target / "node_modules")
    assert (target / node).is_file()
    assert (target / "node_modules/@deepseek-ai/dsh/lib/bin.js").is_file()


def exercise(home, runtime, installer, local_model=False):
    import socket

    from offline_handoff import setup, verify_exit, verify_history, verify_logs

    env, project = setup(home, installer) if WIN else linux_setup(home)
    python = Path(sys.executable)
    if installer:
        app = Path(env["THREADCELLS_MCP_SERVER_COMMAND"]).parent.parent
        assert app.is_relative_to(home) and (app.parent / "portable.ini").is_file()
        python = (app / "runtime/python.exe").resolve(strict=True)
    prepare_runtime(home, runtime, python)
    sock = None if WIN else home / f"tmux-{os.getuid()}/default"
    env["NO_PROXY"] = "127.0.0.1,localhost"
    env["THREADCELLS_DEEPSEEK_API_KEY"] = KEY
    head = subprocess.check_output(
        ["git", "-C", project, "rev-parse", "HEAD"], env=env, text=True
    ).strip()
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    env["CAO_API_PORT"] = str(port)
    with ThreadingHTTPServer(("127.0.0.1", 0), Model) as llm:
        llm.reviewer = 0
        threading.Thread(target=llm.serve_forever, daemon=True).start()
        args = home, env, port, llm.server_port, python
        with run(*args) as (request, proc):
            project_id = request(
                "/projects", {"path": str(project), "name": "Mixed team", "isDefault": True}
            )["projectId"]
            coordinator = "model_api" if local_model else "deepseek_api"
            model = "deepseek-v4-pro"
            if local_model:
                model = request(
                    "/api/v1/provider-connections/models",
                    {
                        "vendor": "local",
                        "endpoint": f"http://127.0.0.1:{llm.server_port}/v1",
                        "name": "Offline coordinator",
                        "model": "local-coordinator",
                    },
                )["id"]
            choice = {
                "provider_override": True,
                "model": model,
                "team": {"reviewer": {"provider": "deepseek_harness", "model": "deepseek-flash"}},
            }
            root = request(
                "/sessions",
                choice,
                provider=coordinator,
                agent_profile="supervisor",
                projectId=project_id,
            )
            assert root["provider"] == coordinator and root["model"] == choice["model"]
            agent, session = root["id"], root["session_id"]
            accepted = request(
                f"/terminals/{agent}/workflow-input",
                {"message": "Review README.md", "request_id": str(uuid.uuid4())},
            )
            assert accepted["accepted"]
            last = None
            for _ in range(120):
                state = request(f"/terminals/{agent}")
                observed = state["status"], state.get("workflow_status")
                if last != observed:
                    print("Supervisor", *observed, flush=True)
                    last = observed
                if observed == ("completed", "terminal"):
                    break
                if observed[0] == "error" or observed[1] in ("owner_gate", "cancelled"):
                    for path in (home / "state/logs").rglob("*.log"):
                        for row in path.read_text(errors="replace").splitlines():
                            if "DeepSeek stopped" in row:
                                print(row)
                    raise RuntimeError("Workflow stopped")
                time.sleep(1)
            else:
                raise TimeoutError("Mixed workflow did not complete")
            proof = verify_history(request, session, agent, head)
            worker = request("/terminals/" + proof[1])
            assert worker["provider"] == "deepseek_harness" and worker["model"] == "deepseek-flash"
            verify_exit(request, agent, worker["id"], sock, env, proc)
        with run(*args) as (request, proc):
            assert verify_history(request, session, agent, head) == proof
            items = request("/ui/agents", limit=100)["items"]
            assert {item["provider"]: item["model"] for item in items} == {
                coordinator: model,
                "deepseek_harness": "deepseek-flash",
            }
        llm.shutdown()
    verify_logs(home)
    for log in [home / "server.log", *(home / "state/logs").rglob("*.log")]:
        assert KEY not in log.read_text(errors="replace")
    for extension in ("*.ticket", "*.claimed"):
        assert not list((home / "state/connections").glob(extension))
    print("Mixed handoff, read-only review, acknowledgement, retirement and history verified")


if __name__ == "__main__":
    if sys.argv[1:2] in (["server"], ["terminal"]):
        launch_fixture()
    else:
        parser = argparse.ArgumentParser(description=__doc__)
        source = parser.add_mutually_exclusive_group(required=True)
        source.add_argument("--runtime", type=Path)
        source.add_argument("--install", action="store_true")
        parser.add_argument("--installer", type=Path)
        parser.add_argument("--local-model", action="store_true")
        options = parser.parse_args()
        if options.installer and not WIN:
            parser.error("The desktop installer requires Windows")
        if sys.platform not in {"linux", "win32"}:
            parser.error("Run in the Windows or Linux project environment")
        with tempfile.TemporaryDirectory(prefix="tc-mixed-") as tmp:
            home = Path(tmp)
            try:
                exercise(home, options.runtime, options.installer, options.local_model)
            finally:
                if not WIN:
                    sock = home / f"tmux-{os.getuid()}/default"
                    if sock.is_socket():
                        subprocess.run(
                            ["tmux", "-S", sock, "kill-server"],
                            check=False,
                            timeout=4,
                            capture_output=True,
                        )
