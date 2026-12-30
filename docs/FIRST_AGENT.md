# Your first project and agent

Ask one agent to edit a sample README, then check the change yourself. Leave the server running after [Quick setup](../QUICK_SETUP.md). Install a [provider CLI](PROVIDERS.md) and sign in as the same user that runs ThreadCells.

## 1. Create a practice repository

In another shell on the server, run the following commands. Save the absolute path printed on the last line. The author name and email apply only to this sample commit.

```bash
(
  set -e
  project=$(mktemp -d "$HOME/threadcells-first.XXXXXXXX")
  git init -q "$project"
  printf '# First project\n' > "$project/README.md"
  git -C "$project" add README.md
  git -C "$project" -c user.name=Demo -c user.email=demo@example.invalid commit -qm 'First project'
  printf '%s\n' "$project"
)
```

## 2. Register the project and start a session

Open `http://127.0.0.1:9889`. For a remote server, connect through the [SSH tunnel](REMOTE_ACCESS.md) first.

1. Under **Settings → General → Projects**, select **Register New Project**. Enter a name, paste the path from step 1 and leave directory creation unchecked. Select **Register project**, check the path and confirm.
2. Choose **Home → Create Session**. Pick an available provider and a compatible [profile](PROFILES.md). For example, use `developer_terra_medium` if your Codex account supports its model.
3. Select the sample under **Project** and check the path. Choose **Create Session** once. This starts the terminal. You will send the task in the next step.

## 3. Send the task

In **Agents → Sessions**, expand the new session. Find **Isolated managed workspace** on the agent card. Keep this path for the review. Select **Open Workflow Composer**, paste the request below and choose **Send task**.

```text
Add a two-line Usage section to README.md. Change only that file.
Leave the change uncommitted. Do not push or deploy.
Run git diff --check and report the working directory and result.
```

Watch the terminal for the answer. If the agent cannot start, check **Settings → Providers** and available [capacity](RESOURCE_MODEL.md). See [Troubleshooting](TROUBLESHOOTING.md) if the task stays queued.

## 4. Check the result

Open **History** on the agent card and switch to the **History** tab. Choose **Show details** to check the task and any saved result. Before deleting the session, compare the report with the actual files.

Replace the example path below with the agent’s worktree path from step 3. Run these commands on the server. The original repository from step 1 can still be clean.

```bash
workspace="/replace/with/the/agent/worktree"
git -C "$workspace" status --short
git -C "$workspace" diff HEAD -- README.md
```

Expect only `README.md` to be modified. Review the diff before keeping any changes. For a second exercise, try [delegating a task](WORKFLOWS_AND_RESULTS.md) and compare the [managed worktrees](PROJECTS_AND_WORKTREES.md).
