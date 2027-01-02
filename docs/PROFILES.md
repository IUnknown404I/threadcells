# Profiles

When you create a session, ThreadCells selects `supervisor` by default. Describe the result you want and how to check it. The supervisor plans the work, delegates tasks and reviews the results.

## Choose a role

The table shows each role’s tools. The Codex sandbox for `supervisor` allows workspace writes, but the role’s tools and instructions limit it to reading files and coordinating work. The supervisor delegates all edits to `developer` or `frontend`.

| Profile | Example task | Access |
| --- | --- | --- |
| `supervisor` | Coordinate a fix and get an independent review | Read and coordinate |
| `developer` | Fix a defect and add a regression test | Workspace write |
| `reviewer` | Check a diff for regressions and missing tests | Read only |
| `architect` | Compare migration options and design a rollout | Read only |
| UX/UI designer (`frontend`) | Design a mobile checkout flow and, if requested, implement it and check keyboard navigation | Workspace write |
| `investigator` | Trace a failure and explain how to reproduce it | Read only |

You can choose a provider and model for each of the six built-in profiles when creating a session or adding an agent. Use a model available to your account. Provider tools determine which actions the agent can perform.

Sign in before starting an agent. You can save a profile before connecting a CLI.

## Customize a profile

Open **Settings → Profiles → Create profile**, or choose **Use as template** on a role. Enter a name and choose a role. Check its permissions and expand the role instructions to see what the agent already knows. Add your own instructions and choose a provider and model. Save the profile, then select it under **Custom profiles** when creating a session.

The editor supports Codex, Claude Code, Gemini CLI, Kimi CLI (Linux), DeepSeek API, DeepSeek Harness and saved Model API connections. Other CLIs need a native agent definition. For mixed teams use the built-in supervisor. Editing a profile leaves running agents on the original revision.

## Import and export

Check the schema and validate your file before importing. Keep provider credentials out of profiles.

```bash
threadcells profiles schema
threadcells profiles example
threadcells profiles export
threadcells profiles validate /path/to/profile.json
threadcells profiles import /path/to/profile.json
```

[Capacity limits](RESOURCE_MODEL.md) · [Workflows and results](WORKFLOWS_AND_RESULTS.md)
