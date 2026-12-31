#!/usr/bin/env python3
"""A deterministic terminal program for the Community Echo integration test only."""

import asyncio
import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path

TASK = "Review README.md"
CHILD = "Check the sample README.md and report its digest."


def message(text):
    print(text, flush=True)


def review():
    """Run a real check, restricted to the scratch project used by the exercise."""
    readme = Path("README.md")
    if readme.is_symlink() or not readme.is_file() or readme.stat().st_size > 1024:
        raise ValueError("expected the sample project")
    data = readme.read_bytes()
    if data != b"# First project\n":
        raise ValueError("unexpected sample content")
    subprocess.run(["git", "--no-pager", "diff", "--check", "--", "README.md"], check=True)
    return "README.md SHA-256 " + hashlib.sha256(data).hexdigest()


async def handle(session, turn, text):
    async def tool(name, **kwargs):
        message("Calling " + name)
        call = await asyncio.wait_for(
            session.call_tool(name, {"logical_turn_id": turn, **kwargs}),
            85 if name == "handoff" else 9,
        )
        if call.isError:
            raise RuntimeError(f"MCP failed: {name}")
        result = call.structuredContent or json.loads(call.content[0].text)
        if name == "claim_workflow_turn_receipt":
            return result
        if not (result.get("success") or result.get("accepted")):
            message(f"{name} refused: {result.get('reason_code') or result.get('state')}")
            raise RuntimeError("MCP operation refused")
        return result

    receipt = await tool("claim_workflow_turn_receipt")
    if not receipt.get("accepted"):
        message("Not admitted: " + str(receipt.get("reason")))
        return None
    turn = receipt["logical_turn_id"]
    if "[CAO Handoff]" in text and CHILD in text:
        digest = review()
        await tool(
            "submit_handoff_result_v1",
            document={
                "format": "v1",
                "summary": "README.md checked by the offline reviewer",
                "body_markdown": digest,
                "changed_files": [],
                "checks": [{"command": "git diff --check -- README.md", "outcome": "passed"}],
                "risks": [],
                "blockers": [],
            },
        )
        return digest
    callback = re.search(
        r"\[CAO assigned-result callback: child_terminal_id=([\w-]+); result_id=([\w-]+)", text
    )
    if callback:
        # Acknowledgement is legal only after the server records delivery.
        for _ in range(30):
            record = await tool("read_delegation_result", result_id=callback[2])
            if record["result"].get("delivery_status") not in {
                "result_queued",
                "handoff_result_queued",
            }:
                break
            await asyncio.sleep(0.1)
        digest = review()
        if record["result"]["document"]["body_markdown"] != digest:
            raise ValueError("review did not match the checkout")
        summary = "Reviewer result confirmed. " + digest
        await tool(
            "acknowledge_assigned_result", result_id=callback[2], child_terminal_id=callback[1]
        )
        await tool("complete_workflow", reason=summary)
        return summary
    if not text.endswith("\n\n" + TASK):
        # Forwarded results and ordinary messages are new Inbox turns. Never
        # delegate work based on fragments embedded in someone else's note.
        summary = "Inbox message received locally."
        await tool("complete_workflow", reason=summary)
        return summary
    result = await tool("handoff", agent_profile="offline-reviewer", message=CHILD, timeout=75)
    return "Review delegated. Result " + result["result_id"]


def main():
    if sys.argv[1:] != ["--model", "echo-v1"] or not os.environ.get("CAO_TERMINAL_ID"):
        raise SystemExit("Run through the offline handoff test")
    if sys.platform == "win32":
        import win32console

        console = win32console.GetStdHandle(win32console.STD_INPUT_HANDLE)
        original = console.GetConsoleMode()
        # Virtual terminal input, no line buffering or local echo.
        console.SetConsoleMode((original & ~7) | 0x0200)
    else:
        import termios
        import tty

        original = termios.tcgetattr(sys.stdin)
        tty.setcbreak(sys.stdin, termios.TCSANOW)
    try:
        message("\033[?2004hConnecting to ThreadCells MCP")
        asyncio.run(process())
    except Exception as error:
        while hasattr(error, "exceptions"):
            error = error.exceptions[0]
        message("Offline check failed: " + type(error).__name__)
        raise SystemExit(1) from None
    finally:
        if sys.platform == "win32":
            console.SetConsoleMode(original)
        else:
            termios.tcsetattr(sys.stdin, termios.TCSADRAIN, original)


def frames():
    """Mark the TUI busy during paste, but submit only after tmux sends Enter."""
    buf = b""
    submitting = False
    while chunk := os.read(0, 8192):
        buf += chunk
        while b"\x1b[200~" in buf:
            if not submitting:
                # tmux moves the old prompt into scrollback on 2J. Clear
                # scrollback *afterwards* so the adapter no longer sees READY.
                message("\033[2J\033[3J\033[HProcessing offline task")
                submitting = True
            end = re.search(rb"\x1b\[201~[\r\n]+", buf)
            if end is None:
                break
            data = buf[: end.start()]
            text = data.rsplit(b"\x1b[200~", 1)[-1].decode("utf-8", errors="replace")
            buf = buf[end.end() :]
            submitting = False
            yield text.replace("\r\n", "\n").replace("\r", "\n").strip()


async def process():
    from mcp import ClientSession, StdioServerParameters
    from mcp.client.stdio import stdio_client

    sidecar = Path(os.environ["THREADCELLS_MCP_SERVER_COMMAND"])
    if not sidecar.is_absolute() or sidecar.name not in (
        "threadcells-mcp-server",
        "threadcells-mcp-server.exe",
    ):
        raise ValueError("Quick Setup must supply the installed MCP command")
    command = StdioServerParameters(command=str(sidecar), env=dict(os.environ))
    with open(os.devnull, "w") as stderr:
        async with stdio_client(command, errlog=stderr) as (read, write):
            async with ClientSession(read, write) as session:
                await session.initialize()
                message("Offline fixture. Send: " + TASK + "\nTHREADCELLS_ECHO_READY")
                seen = set()
                inputs = frames()
                while text := await asyncio.to_thread(next, inputs, None):
                    if text == "/exit":
                        return
                    match = re.search(r"\[CAO workflow input: logical-turn=(\d+)\]", text)
                    if not match:
                        message("THREADCELLS_ECHO_RESULT: Inbox message received locally.")
                        message("THREADCELLS_ECHO_COMPLETE")
                        continue
                    if match[1] in seen:
                        message("THREADCELLS_ECHO_COMPLETE")
                        continue
                    result = await handle(session, int(match[1]), text)
                    if result:
                        seen.add(match[1])
                        message(f"THREADCELLS_ECHO_RESULT: {result}")
                    message("THREADCELLS_ECHO_COMPLETE")


if __name__ == "__main__":
    main()
