"""Init command for ThreadCells."""

import hashlib
import os
import shutil
import sys
import tempfile
from importlib import resources
from pathlib import Path

import click

from cli_agent_orchestrator.clients.database import init_db
from cli_agent_orchestrator.constants import SKILLS_DIR

# LF-normalized bundled releases eligible for a full protocol refresh.
_RETIRED_SKILL_HASHES = {
    "cao-supervisor-protocols": {
        "6b505df7318486604b00d4184812d13b9007160f0629f47cb94111b6fb9f8db2"
    },
}

_BUILTIN_SKILL_TEXT_MIGRATIONS = {
    "cao-worker-protocols": (
        (
            "blocking work where the orchestrator captures your final output automatically",
            "blocking work that returns your validated result to the parent",
        ),
        (
            "Depending on provider and CAO behavior, a handoff may be made explicit in the task text. For example, Codex workers currently receive a `[CAO Handoff]` prefix for blocking handoffs. Other providers may rely on the task wording and orchestration context instead.",
            "The dispatch message identifies the handoff and any provider-specific final output format.",
        ),
        (
            "When the task is a blocking handoff, complete the work and present the result in your normal response. The orchestrator captures that response automatically.",
            "Complete a managed handoff by calling `submit_handoff_result_v1(logical_turn_id=..., document=...)` with the admitted turn and your V1 result. After acceptance, finish the provider turn using the output format in the dispatch message.",
        ),
        (
            "return the completed output directly and let the orchestrator handle delivery.",
            "submit the V1 result and finish the provider turn.",
        ),
        (
            "handoff, return the final report normally: CAO records it only after its stable\n"
            "final-output validation succeeds.",
            "managed handoff, an accepted V1 submission completes the child workflow and\n"
            "queues delivery to the eligible parent.",
        ),
        (
            "Reviewer, architect, and strategist reports should use this v1 JSON object when\n"
            "their provider can emit JSON directly: `summary`, `body_markdown`,\n"
            "`changed_files`, `checks` (objects with `command` and `outcome`), `risks`, and\n"
            "`blockers`. Omit unknown fields instead of inventing them. Ordinary prose remains\n"
            "compatible and is retained as `legacy_text`; CAO never attempts to infer a\n"
            "fictional structured report from it.",
            "The V1 document includes `format` (set to `v1`), `summary`, `body_markdown`,\n"
            "`changed_files`, `checks`, `risks` and `blockers`. Supply empty lists for\n"
            "empty collections. Each check includes its command and outcome.",
        ),
        (
            "When the task came through `assign`, the task message should include a callback terminal ID. After you finish the work:\n\n1. Extract the callback terminal ID from the task message.\n2. Format the result clearly and concisely.\n3. Call `complete_workflow(reason=...)` with the completed result. This explicit\n   terminal effect creates and delivers the assignment's canonical result.\n\nDo not stop after writing a normal response if the assignment explicitly requires a callback. The requesting terminal depends on the canonical assigned-result notice. `send_message` is only ordinary progress or coordination and never finalizes an assignment.\n\nAssigned tasks may include callback instructions directly in the main message or in an appended suffix such as `[Assigned by terminal ...]`. Treat that callback terminal ID as authoritative.\n\nYour own `CAO_TERMINAL_ID` identifies your terminal, not the callback target. Send results to the receiver specified in the task.",
            "Use the admitted logical turn to submit the deliverable with\n`complete_workflow(logical_turn_id=..., reason=...)`. ThreadCells binds delivery\nto the parent that assigned the work. Use `send_message` for progress updates.",
        ),
        (
            "- Parse the callback terminal ID before you start expensive work.",
            "- Check the task scope and its current logical turn.",
        ),
    ),
    "cao-supervisor-protocols": (
        (
            "Your own terminal ID is available in the `CAO_TERMINAL_ID` environment variable. Use it when you need workers to send results back to you.",
            "ThreadCells routes the result to the parent that dispatched the task.",
        ),
        (
            "Assigned workers usually return results through `send_message`. Those inbox messages are delivered to the supervisor automatically when the supervisor terminal becomes idle.",
            "Assigned workers submit their final result with `complete_workflow`. ThreadCells delivers the result notice when the supervisor can receive it.",
        ),
        (
            "When you use `assign`, include the callback terminal ID in the task message. Tell the worker exactly which terminal should receive the result and instruct the worker to use `send_message`.\n\nExample pattern:\n\n```text\nAnalyze dataset A. Send results back to terminal abc123 using send_message.\n```\n\nSome CAO deployments also append an automatic callback suffix to assigned messages. Treat that appended context as helpful reinforcement, but still write task messages that are explicit and self-contained.",
            "Give the worker a bounded task and expected deliverable. After delivery, read the immutable result, incorporate it, and call `acknowledge_assigned_result` from the parent turn.",
        ),
        (
            "A handoff wait is a bounded slice, not evidence that its worker stopped. If it\n"
            "returns `state: waiting`, retain the returned `terminal_id` and later call\n"
            "`await_handoff(terminal_id, timeout)` for that same child. Do not create a\n"
            "replacement worker or resend the task. Only `state: completed` is a successful\n"
            "handoff: CAO validates stable, non-progress final output before it sends `/exit`.\n"
            "An `exited` provider lifecycle is terminal even if the tmux shell remains.",
            "A handoff wait is a bounded slice, not evidence that its worker stopped. If it\n"
            "returns `state: waiting`, retain both the returned `terminal_id` and\n"
            "`next_wait_slice_id`. Later call\n"
            "`await_handoff(terminal_id, timeout, wait_slice_id=next_wait_slice_id)` for that\n"
            "same child. Replaying the old slice only reports its already-recorded outcome;\n"
            "it does not wait again. Do not create a replacement worker or resend the task.\n"
            "Only `state: completed` is a successful handoff: CAO validates stable,\n"
            "non-progress final output before it sends `/exit`. An `exited` provider\n"
            "lifecycle is terminal even if the tmux shell remains.",
        ),
    ),
    "cao-session-management": (
        (
            "--headless --yolo",
            "--headless --auto-approve",
        ),
        (
            "`--yolo` skips confirmation prompts. Required when launching from an agent — interactive\n"
            "prompts will stall the session.",
            "`--auto-approve` confirms the launch with the selected profile’s tool permissions.",
        ),
        (
            "**assign** (non-blocking) — conductor sends task and returns immediately. The worker\n"
            "is expected to call `send_message` back to the conductor's terminal ID when done.\n"
            "Each terminal only knows its own ID via `$CAO_TERMINAL_ID`.",
            "**assign** returns after dispatch. The worker submits the deliverable with\n"
            "`complete_workflow(logical_turn_id=..., reason=...)`. The conductor reads the\n"
            "result by ID, incorporates it and calls `acknowledge_assigned_result`.",
        ),
        (
            "**Stuck conductor** — conductor is waiting on a worker that stopped responding. Check\n"
            "the worker's status first, then decide: prompt it to continue and send results back,\n"
            "or ask it to resend if it already finished. Never re-delegate work that may still be\n"
            "running — it risks duplicate work.\n"
            "```bash\n"
            "cao session status SESSION --workers\n"
            "cao session status SESSION --terminal <worker-terminal-id>\n"
            'cao session send SESSION "continue your work, then send results to terminal <conductor-terminal-id>" --terminal <worker-terminal-id>\n'
            "```\n"
            "Get the conductor's terminal ID from `cao session status SESSION --json`.",
            "**Stuck conductor** — inspect the original worker and its durable result before retrying.\n"
            "For an open assignment, continue the admitted turn. For a waiting handoff, resume\n"
            "the returned wait slice. A delivered result can be read again by its result ID.\n"
            "```bash\n"
            "cao session status SESSION --workers\n"
            "cao session status SESSION --terminal <worker-terminal-id>\n"
            "```",
        ),
        (
            "**handoff** (blocking) — conductor sends task and waits for a validated worker\n"
            "result. A `state: waiting` response means the live worker retained its durable\n"
            "terminal ID; resume that exact child with `await_handoff(terminal_id, timeout)`.\n"
            "Do not resend its task or create a duplicate. A tmux pane can outlive the\n"
            "provider process, so `lifecycle: exited` is not resumable even if the pane still\n"
            "exists.",
            "**handoff** (blocking) — conductor sends task and waits for a validated worker\n"
            "result. A `state: waiting` response means the live worker retained its durable\n"
            "terminal ID. Retain its returned `next_wait_slice_id`, then resume that exact\n"
            "child with\n"
            "`await_handoff(terminal_id, timeout, wait_slice_id=next_wait_slice_id)`. Reusing\n"
            "an old slice only reports its recorded outcome and does not wait again. Do not\n"
            "resend its task or create a duplicate. A tmux pane can outlive the provider\n"
            "process, so `lifecycle: exited` is not resumable even if the pane still exists.",
        ),
    ),
}


def _file_identity(path: Path) -> tuple[int, int, int, int]:
    stat = path.stat()
    return (stat.st_dev, stat.st_ino, stat.st_size, stat.st_mtime_ns)


def _replace_text_atomically(
    path: Path, content: str, expected_identity: tuple[int, int, int, int]
) -> bool:
    """Replace one regular file only if it has not changed since it was read."""
    mode = path.stat().st_mode & 0o777
    descriptor, temporary_name = tempfile.mkstemp(prefix=f".{path.name}.", dir=path.parent)
    temporary = Path(temporary_name)
    try:
        try:
            if sys.platform != "win32":
                os.fchmod(descriptor, mode)
        except BaseException:
            os.close(descriptor)
            raise
        with os.fdopen(descriptor, "w", encoding="utf-8") as handle:
            handle.write(content)
            handle.flush()
            os.fsync(handle.fileno())
        if _file_identity(path) != expected_identity:
            return False
        os.replace(temporary, path)
        if sys.platform == "win32":
            return True
        directory_descriptor = os.open(path.parent, os.O_RDONLY)
        try:
            os.fsync(directory_descriptor)
        finally:
            os.close(directory_descriptor)
        return True
    finally:
        temporary.unlink(missing_ok=True)


def _upgrade_builtin_skill_guidance(skill_name: str, destination_dir: Path) -> bool:
    """Apply exact retired built-in fragments without replacing operator edits."""
    migrations = _BUILTIN_SKILL_TEXT_MIGRATIONS.get(skill_name, ())
    skill_file = destination_dir / "SKILL.md"
    if (
        not migrations
        or destination_dir.is_symlink()
        or skill_file.is_symlink()
        or not skill_file.is_file()
    ):
        return False
    identity = _file_identity(skill_file)
    original = skill_file.read_text(encoding="utf-8")
    if hashlib.sha256(original.encode()).hexdigest() in _RETIRED_SKILL_HASHES.get(
        skill_name, set()
    ):
        bundled = resources.files("cli_agent_orchestrator.skills") / skill_name / "SKILL.md"
        return _replace_text_atomically(skill_file, bundled.read_text(encoding="utf-8"), identity)
    updated = original
    for retired, replacement in migrations:
        updated = updated.replace(retired, replacement)
    if updated == original:
        return False
    return _replace_text_atomically(skill_file, updated, identity)


def seed_default_skills() -> int:
    """Seed built-ins and migrate only exact obsolete built-in guidance."""
    SKILLS_DIR.mkdir(parents=True, exist_ok=True)
    bundled_skills = resources.files("cli_agent_orchestrator.skills")
    seeded_count = 0

    for skill_dir in bundled_skills.iterdir():
        if not skill_dir.is_dir() or not (skill_dir / "SKILL.md").is_file():
            continue

        destination_dir = SKILLS_DIR / skill_dir.name
        if destination_dir.exists():
            if _upgrade_builtin_skill_guidance(skill_dir.name, destination_dir):
                seeded_count += 1
            continue

        with resources.as_file(skill_dir) as source_dir:
            shutil.copytree(Path(source_dir), destination_dir)
        seeded_count += 1

    return seeded_count


@click.command()
def init():
    """Initialize the ThreadCells database."""
    try:
        init_db()
        seeded_count = seed_default_skills()
        click.echo(
            f"ThreadCells initialized successfully. " f"Seeded {seeded_count} builtin skills."
        )
    except Exception as e:
        raise click.ClickException(str(e))
