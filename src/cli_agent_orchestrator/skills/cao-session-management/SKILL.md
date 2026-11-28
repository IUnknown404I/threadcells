---
name: cao-session-management
description: Interact with ThreadCells through compatible CAO commands — launch multi-agent sessions,
  check status, send follow-up instructions, unblock stuck terminals, or shut down
  sessions. Use when working with CAO sessions in any capacity.
---

# CAO Session Management

## Overview

CAO runs multi-agent workflows in named sessions. A conductor agent inside each
session orchestrates the work.

## Core Concepts

- **Session**: A group of agent terminals working together
- **Conductor**: The supervisor terminal — receives instructions, delegates to workers
- **Provider**: LLM backend. Default `kiro_cli`, override with `--provider`

## Launching a Session

Every `cao launch` MUST include:

- `--agents PROFILE` — for `kiro_cli` provider, run `kiro-cli agent list` to discover
  profiles; otherwise ask the user
- `--headless` — required from an LLM agent; without it cao tries to attach tmux
- `--session-name NAME` — cao adds `cao-` prefix automatically
- `--working-directory DIR` — a wrong path silently breaks the session with no
  recovery short of shutdown and relaunch. Ask the user if unclear. Always wrap
  in single quotes to pass the literal path to the server (prevents local shell
  expansion of `~` or variables before the value reaches cao).

```bash
cao launch --agents <profile> --headless --auto-approve \
  --session-name <name> --working-directory '<path>' "<task>"
```

`--auto-approve` confirms the launch with the selected profile’s tool permissions.

For SOP-driven workflows (Kiro provider): launch with `/prompts` to discover
available SOPs, then send the matched SOP name prefixed with `@` (e.g.,
`@my-sop-name`), then send the task — each as separate messages after
polling for `completed` status.

## Commands

| Command | Description |
|---------|-------------|
| `cao session list` | List active sessions |
| `cao session status SESSION` | Conductor status and last response |
| `cao session status SESSION --workers` | Include worker terminals |
| `cao session status SESSION --terminal ID` | Drill into a specific terminal |
| `cao session status SESSION --json` | Machine-readable output; use to extract terminal IDs |
| `cao session send SESSION "msg"` | Send and wait until completion (sync) |
| `cao session send SESSION "msg" --timeout N` | Send and wait up to N seconds |
| `cao session send SESSION "msg" --async` | Fire-and-forget without waiting |
| `cao session send SESSION "msg" --terminal ID` | Send to a specific terminal |
| `cao shutdown --session SESSION` | Shut down a session |
| `cao shutdown --all` | Shut down all sessions |

> `cao session send` waits for completion and returns output inline by default. With `--async`, it sends and returns immediately without waiting. With `--timeout N`, it waits up to N seconds — if the timeout expires, the agent is still running; check status later.
> Session names in commands use the `cao-` prefixed form (e.g. `--session-name mywork` → use `cao-mywork`).

## Worker Communication

Inside a session, the conductor talks to workers via two MCP tools:

**Prefer communicating through the conductor** (`cao session send SESSION "msg"`) rather
than directly to worker terminals. Bypassing the conductor leaves it without state on
what was asked or answered, which causes confusion. Two exceptions: unblocking a stuck
worker, and follow-up questions to a persistent async worker (see below).

**handoff** (blocking) — conductor sends task and waits for a validated worker
result. A `state: waiting` response means the live worker retained its durable
terminal ID. Retain its returned `next_wait_slice_id`, then resume that exact
child with
`await_handoff(terminal_id, timeout, wait_slice_id=next_wait_slice_id)`. Reusing
an old slice only reports its recorded outcome and does not wait again. Do not
resend its task or create a duplicate. A tmux pane can outlive the provider
process, so `lifecycle: exited` is not resumable even if the pane still exists.

**assign** returns after dispatch. The worker submits the deliverable with
`complete_workflow(logical_turn_id=..., reason=...)`. The conductor reads the
result by ID, incorporates it and calls `acknowledge_assigned_result`.

By default the conductor uses sync (handoff). You can override this by explicitly
asking it to use async or sync protocol when sending it a task.

Async workers (assign) stay alive after completing their task and can answer follow-up
questions — useful for ongoing investigation where you want to keep querying the same
worker. In this case, sending directly to the worker terminal is appropriate:
```bash
cao session send SESSION "<follow-up question>" --terminal <worker-terminal-id>
```

## Common Mistakes

**Wrong working directory** — agents won't find files, builds fail with confusing errors.

**Stuck conductor** — inspect the original worker and its durable result before retrying.
For an open assignment, continue the admitted turn. For a waiting handoff, resume
the returned wait slice. A delivered result can be read again by its result ID.
```bash
cao session status SESSION --workers
cao session status SESSION --terminal <worker-terminal-id>
```

## Workflow state

Session status is provider state, not semantic workflow completion. A completed
provider turn may receive one persisted continuation after a child result or
while the workflow remains OPEN; do not send a duplicate task to compensate.
Use normal session/terminal exit only to cancel intentionally. Final completion
requires the conductor's explicit `complete_workflow`; an owner blocker requires
`owner_gate_workflow`, which suppresses pending wakes.
