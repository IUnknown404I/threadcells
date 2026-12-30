# Your first project and agent

Ask one agent to edit a sample README, then check the change yourself. Leave the server running after [Quick setup](../QUICK_SETUP.md). Install a [provider CLI](PROVIDERS.md) and sign in as the same user that runs ThreadCells.

## Create a practice repository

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

## Register the project and start a session

Open `http://127.0.0.1:9889`. For a remote server, connect through the [SSH tunnel](REMOTE_ACCESS.md) first.

1. Under **Settings → General → Projects**, select **Register New Project**. Enter a name, paste the path and leave directory creation unchecked. Select **Register project**, check the path and confirm.
2. Choose **Home → Create Session**. Pick an available provider and a compatible [profile](PROFILES.md). For example, use `developer_terra_medium` if your Codex account supports its model.
3. Select the sample under **Project** and check the path. Choose **Create Session** once. This starts the terminal. You will send the task in the next step.

## Send the task

In **Agents → Sessions**, expand the new session if it is still closed. On the agent’s card, select **Open Workflow Composer**, paste the request below and choose **Send task**.

```text
Add a two-line Usage section to README.md. Change only that file.
Leave the change uncommitted. Do not push or deploy.
Run git diff --check and report the working directory and result.
```

Watch the terminal for the answer. If the agent cannot start, check **Settings → Providers** and available [capacity](RESOURCE_MODEL.md). See [Troubleshooting](TROUBLESHOOTING.md) if the task stays queued.

## Check the result

Open **History** on the agent card and switch to the **History** tab. Choose **Show details** to check the task and any saved result. Before deleting the session, compare the report with the actual files.

Back on the agent’s card, choose **Copy workspace path** beside **Isolated managed workspace**. Replace the example path below and run the commands on the server. The original repository can still be clean.

```bash
workspace="/replace/with/the/agent/worktree"
git -C "$workspace" status --short
git -C "$workspace" diff HEAD -- README.md
```

Only `README.md` should have changed. Before keeping any edits, confirm you are looking at the right [managed worktree](PROJECTS_AND_WORKTREES.md).

## Send the diff to another agent for review

1. In the same active session, select **Add Agent**. Choose the practice project, an available provider and a compatible profile. Select **Add** and wait for the second terminal to be ready.
2. Open **Inbox** on the second agent’s card. Check the terminal ID. Paste the request below and append the diff you just inspected. The other agent may have a different worktree.
3. Remove any private data, then choose **Send** once. **Delivered** means the text reached the terminal. Read the review in that terminal and compare it with the diff.

```text
Review only the README.md diff pasted below. Check that it adds a two-line
Usage section. Report any issue in the terminal. Do not edit files,
run commands or delegate work.
```

A normal terminal reply may have no saved result. For a complete result with saved text, open **History** on the agent or session. On the **History** tab, select **Show details → Forward result**. Choose another running agent in the same session. Check the recipient and edit the draft in **Inbox** before pressing **Send**. Only the text in the draft is sent.

This is a message from you. It leaves write access unchanged and creates no child assignment. For a tracked task with a parent and a child, compare [Assign and Handoff](WORKFLOWS_AND_RESULTS.md).
