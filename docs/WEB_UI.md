# Using the Web UI

Use **Home** to find work that needs attention, **Agents** to give instructions and **History** to check what happened. The screenshots use sample data.

The ring shows active agents as a share of all agents. Select any count to open the corresponding list. An active agent can also be waiting for a decision, so the counts overlap.

![Home with example sessions and activity filters](../web/public/media/screenshots/threadcells-home.webp)

On an empty Home page, follow **Your first task**. Connect a provider, pick a role and create a session. You can skip the project for a question that needs no files. Under **Agents**, expand the session, choose **Task → Use example → Send task** and read the reply in the terminal. History shows saved results.

## Find a session or start one

1. On **Home**, search for a session or choose **Create Session**. Select a project, agent profile, provider and model. With a supervisor you can set different providers for development and review. Check each connection in [Providers](PROVIDERS.md).
2. Select the session title, project, date or status summary to see the agents in creation order. For large teams, **First** and **Last** identify the agents added first and last. Use **Agents → Sessions → Add Agent** to open another terminal. Sessions with the same name have separate histories.
3. On the agent’s card, choose **Task**, enter a request and select **Send task**. Choose **Terminal → Workflow Composer** to give the agent a task. Select **Needs attention** on **Home** to find paused workflows. Read the reason on the agent’s card and choose **Continue workflow** to submit your decision.
4. Use **Agents → Statuses** to check provider activity and workflow state separately. A **Ready** agent can still have an open workflow. Use **Profiles** to find the agents with a particular role.

![An expanded sample session with three agents](../web/public/media/screenshots/threadcells-agents.webp)

**Created** is the start of a session. **Started** is the start of an agent. If that time is missing, **Last active** shows the latest recorded activity when available.

A session can use several workspaces. Check the path on the agent’s card before reviewing changes. Select the ID beside **Writer** to find the agent with write access or open its details. **Writer unverified** means the console could not confirm who can write.

## Send a message

Open **Inbox** on the recipient’s card. Check the terminal ID above the draft. **Enter** adds a line. Use **Send** or **Ctrl/Cmd+Enter** to submit. A message can stay **Pending** while the agent is busy. **Delivered** confirms delivery to the terminal. Check the task separately to see whether the agent finished.

Inbox shows the latest 50 messages matching the selected status, oldest first. If you scroll up to read, **Jump to latest** returns to new messages. Use **History** for older work.

## Find a task or result

Open **History** on a session for all its agents or on an agent for that terminal. **Current Queue** shows active work, pending delivery and reasons for waiting. Switch to **History** to see earlier events, newest first.

![A search for delegated tasks in a sample session](../web/public/media/screenshots/threadcells-history.webp)

- Enter up to 200 characters. Search ignores case and checks task previews (up to 1,200 characters), result summaries (up to 500), task types and terminal IDs. It skips full result bodies and terminal logs.
- Select **Delegated task** to trace an assignment. **Load more history** continues the same search. Refresh to include later changes. **Clear filters** restores the whole session or terminal view.
- Choose **Show details** to inspect the workflow, delivery attempts and saved result. **Copy result text** copies the report when available. In Inbox the copy action on a result copies structured JSON.

With **Assign**, the parent can keep working. With **Handoff**, it waits for the child’s result. **Acknowledged** means the parent confirmed it incorporated the result. Viewing or copying the report leaves that status unchanged. See [Workflows and results](WORKFLOWS_AND_RESULTS.md).

**Output** shows retained terminal text. An old log can be unavailable after cleanup even when the session is still listed. Before deleting a session, check its name, status, pending work and the confirmation details.

## Forward a saved text result

Open **History** on the source agent or session, switch to the **History** tab and choose **Show details**. If the result is complete and has saved text, select **Forward result**. Choose another running agent in the same session. Review the recipient and the editable **Inbox** draft, remove private data and press **Send**. For a terminal reply without a saved result, open the recipient’s **Inbox** and paste only what they need.

The recipient gets a message from you. No files, write rights or task ownership move with it. See [the two-agent review exercise](FIRST_AGENT.md).

## Other sections

- **Flows** schedules recurring tasks. Follow each run in **Agents**. [Statistics](STATISTICS.md) shows usage when the provider reports it.
- When creating a flow, select the project, model and reasoning level where supported. Git projects need a commit and a clean working tree. Recreate the flow if you move the project. In the Windows app you can browse for the project folder.
- **Docs** searches the guides packaged with this build. In **Settings → General**, choose the time zone for timestamps that include an offset. This preference applies to the current browser.
- Manage folders under Settings → Projects. [Local access](OPERATOR_AUTHORIZATION.md) · [Telegram](TELEGRAM_NOTIFICATIONS.md). Review the preview and confirm the exact plan before deleting files. A new plan requires a new confirmation.

## On a phone or keyboard

On narrow phones the six sections fit in two rows. Agent cards form one column. In the history panel use the arrow keys to switch tabs and **Esc** to close it. On desktop **Alt+1** through **Alt+6** follow the navigation order.

The installed web app also needs a connection to the server. The console has no general login screen. Keep the server on loopback and follow [Remote access](REMOTE_ACCESS.md) to connect from another device.
