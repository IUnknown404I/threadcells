"""Best-effort usage for one locally launched Claude Code session.

Only inspect the exact UUID supplied at launch. Claude's project naming is
documented at https://code.claude.com/docs/en/sessions. Custom layouts, long
hashed paths and missing transcripts intentionally yield no observation.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import uuid
from pathlib import Path
from typing import Any

from cli_agent_orchestrator.models.usage import UsageObservation
from cli_agent_orchestrator.utils.platform_files import open_regular, read_at

_MAX_TAIL = 2 * 1024 * 1024


def _count(value: object) -> int:
    if type(value) is not int or not 0 <= value <= 2**31 - 1:
        raise ValueError("Invalid token count")
    return value


def _completed_turn(data: bytes, session_id: str, directory: Path) -> UsageObservation | None:
    """Read back to the user request, including tool iterations exactly once."""
    if not data.endswith(b"\n"):
        return None
    messages: dict[str, dict[str, Any]] = {}
    for line in reversed(data.splitlines()):
        row = json.loads(line)
        if not isinstance(row, dict):
            return None
        if row.get("type") not in {"user", "assistant"} or row.get("isSidechain") is True:
            continue
        if row.get("sessionId") != session_id or Path(row.get("cwd", "")) != directory:
            return None
        message = row.get("message")
        if not isinstance(message, dict) or message.get("role") != row["type"]:
            return None
        if row["type"] == "user":
            content = message.get("content")
            if row.get("isMeta") or (
                isinstance(content, list)
                and any(isinstance(c, dict) and c.get("type") == "tool_result" for c in content)
            ):
                continue
            break
        if (
            row.get("isApiErrorMessage")
            or not messages
            and message.get("stop_reason")
            not in {
                "end_turn",
                "stop_sequence",
            }
        ):
            return None
        message_id = message.get("id")
        if not isinstance(message_id, str) or not 1 <= len(message_id) <= 256:
            return None
        # Streaming content blocks can repeat a message ID. The last block
        # contains the final token counters, not a delta.
        messages.setdefault(message_id, message)
    else:
        return None  # Truncated turn. Never attribute a partial request.
    if not messages:
        return None
    last_id = next(iter(messages))
    model = messages[last_id].get("model")
    if not isinstance(model, str) or not re.fullmatch(r"[\w./:+\[\]-]{1,256}", model):
        return None
    uncached = cached = written = output = 0
    for message in messages.values():
        usage = message.get("usage")
        if not isinstance(usage, dict):
            return None
        uncached += _count(usage.get("input_tokens"))
        cached += _count(usage.get("cache_read_input_tokens", 0))
        written += _count(usage.get("cache_creation_input_tokens", 0))
        output += _count(usage.get("output_tokens"))
    # Claude's input_tokens excludes cached reads and writes. ThreadCells
    # reports inclusive input with cache counts as separate breakdowns.
    inputs = uncached + cached + written
    identity = hashlib.sha256(f"{session_id}:{last_id}".encode()).hexdigest()
    return UsageObservation(
        source_run_identity=f"claude:{identity}",
        extractor="claude_code_jsonl_v1",
        model=model,
        input_tokens=inputs,
        cached_input_tokens=cached,
        cache_write_input_tokens=written,
        output_tokens=output,
        total_tokens=inputs + output,
    )


def read_completed_usage(session_id: str, directory: Path) -> UsageObservation | None:
    try:
        if str(uuid.UUID(session_id)) != session_id or not directory.is_absolute():
            return None
        config = Path(os.environ.get("CLAUDE_CONFIG_DIR") or Path.home() / ".claude")
        project = re.sub(r"[^a-zA-Z0-9]", "-", str(directory))
        if not config.is_absolute() or len(project) > 200:
            return None
        path = config / "projects" / project / f"{session_id}.jsonl"
        if path.resolve(strict=True) != path:
            return None
        with os.fdopen(open_regular(path, owned=True), "rb") as transcript:
            info = os.fstat(transcript.fileno())
            if info.st_nlink != 1:
                return None
            start = max(0, info.st_size - _MAX_TAIL)
            tail = read_at(transcript.fileno(), info.st_size - start, start)
            return _completed_turn(tail, session_id, directory)
    except (OSError, TypeError, ValueError, RecursionError, RuntimeError):
        # Do not log transcript contents or let telemetry affect a turn.
        return None
