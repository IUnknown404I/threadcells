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
| `frontend` | Implement an accessible form for desktop and mobile | Workspace write |
| `investigator` | Trace a failure and explain how to reproduce it | Read only |

You can choose a provider and model for each of the six built-in profiles when creating a session or adding an agent. Use a model available to your account. Provider tools determine which actions the agent can perform.

ThreadCells launches agents without an operator password. Sign in to your provider before the first launch. Protected changes in Settings still require authorization.

## Customize a profile

In **Settings → Profiles**, duplicate a built-in profile. Name the copy, edit its instructions and check the preview for tools and permissions before launching a small test task.

Each launch records the profile revision. Existing sessions keep their original settings. Older nonprivileged profile IDs remain compatible with earlier configurations.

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
