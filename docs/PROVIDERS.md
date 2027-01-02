# Providers

Open **Settings → Providers** and choose one connection. Codex, Claude Code and DeepSeek Harness run a CLI on the ThreadCells host. The built-in [DeepSeek API](https://api-docs.deepseek.com/) client calls DeepSeek directly and needs no CLI.

[Local access](OPERATOR_AUTHORIZATION.md) · Settings take effect without a separate password. Confirm sensitive actions in the Windows dialog when prompted.

Use an eligible subscription through the provider’s official CLI sign-in. For a connection without a CLI, select Model API. Choose a cloud service, enter the exact model ID and an API key billed separately, or use Ollama, LM Studio or a local Chat Completions server with tool support. Enter its base URL, for example `http://127.0.0.1:11434/v1`. The check sends a short tool request without project files. Select the saved model per role at launch.

Search by product or company name. For example, ChatGPT finds Codex and Google finds Gemini CLI and Antigravity CLI. Verified connections appear first. If the CLI cannot report sign-in, check your account in its terminal. Use OpenCode for OpenRouter or Ollama and enter the full model ID from `opencode models`. Managed Kimi CLI sessions require Linux. For new Amazon Q installations, choose Kiro CLI.

![Provider setup in ThreadCells](assets/provider-connections.png)

## Antigravity CLI (preview)

1. Install [Google Antigravity CLI](https://antigravity.google/docs/cli/) on the computer running ThreadCells. Run `agy login` under the same operating system account.
2. Open **Settings → Providers → Antigravity CLI** and choose **Check connection**. ThreadCells opens a temporary [ACP session](https://antigravity.google/docs/ide/extensions/acp/) to read model and thinking options without submitting a task. Refresh after changing accounts or when the 15-minute cache expires.
3. Choose a model when starting an agent. Available reasoning levels depend on that model. ThreadCells checks the selection again before sending the first task.

Start with a disposable project. The adapter asks for sandboxing and uses Plan mode for read-only roles. Actual isolation depends on the host and Google CLI settings. Actions that require interactive approval are declined, so tasks requiring those actions can stop. An interrupted conversation does not resume automatically.

## Install a CLI and sign in

**Install from official source** downloads a pinned release into private ThreadCells storage on supported hosts. Installing Codex or Harness this way requires Node.js and npm. For an existing CLI on `PATH`, use the same operating system account as ThreadCells.

For [Codex](https://developers.openai.com/codex/cli/) or [Claude Code](https://code.claude.com/docs/en/setup), open the sign-in window if offered. Otherwise run the command shown on the host, typically `codex login` ([sign-in guide](https://developers.openai.com/codex/auth/)) or `claude auth login`. Finish signing in, then select **Check connection**. Claude Code prompts for actions that require approval.

## DeepSeek connections and permissions

[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (`deepseek_harness`) is a preview. It requires `@deepseek-ai/dsh` version `0.4.0-rc.2`. The embedded adapter (`deepseek_api`) runs independently of Harness.

Both use one [DeepSeek API key](https://platform.deepseek.com/api_keys). Saving a key or choosing **Check key and balance** queries DeepSeek for available models and, when provided, the balance. This does not send a chat request. The key is never shown again. Replacing or removing it affects both connections for future launches.

ThreadCells remembers a successful DeepSeek check for five minutes. If the status returns to **Not checked**, check again to refresh the list of models.

ThreadCells protects the local key with DPAPI on Windows. On Linux it stores the key in a file with mode `0600`. A key supplied by `THREADCELLS_DEEPSEEK_API_KEY` or `DEEPSEEK_API_KEY` takes precedence and must be changed in the host environment.

Neither DeepSeek connection exposes a shell. Only `developer` and `worker` roles with workspace write access and permission to use `fs_write` can edit files, within their worktree.

## Choose a provider and model by role

You can choose a provider and model for each of the six built-in profiles when creating a session or adding an agent. Use a model available to your account. Provider tools determine which actions the agent can perform.

For a new supervisor session, open **Providers for delegated tasks**. For example, keep the supervisor on Codex, choose DeepSeek API for development and Claude Code for review. Unchanged roles inherit both supervisor choices. Agents start when work is delegated.

Codex and Claude Code accept a model ID from your account or the CLI default. For DeepSeek choose a listed model. Check the connection and refresh the launch list after a change. A ready connection does not guarantee access to every model. The model and reasoning level apply to the new agent. To change them, launch another agent. Save recurring choices in Settings → Profiles. ThreadCells asks Codex CLI for the models and reasoning levels it offers. If the CLI cannot list them, ThreadCells labels the local cache as a fallback. If your configured model is missing, select one from the list. A higher reasoning level does not grant file or command permissions. Reasoning controls also appear for supported Claude Code and DeepSeek models. Higher levels can take longer and cost more.

The model picker uses local CLI settings, cached choices and supported aliases. A listed model may still require a different plan. If the list is empty, keep the CLI default or enter the exact ID shown by that CLI. For Model API, choose a saved connection. If you delete it, select a replacement in each affected profile before launching again.

## Built-in providers

Expand **Other providers and adapter settings** to inspect the full list. Commands below identify the external CLI, if any. The shell checks later in this guide apply to installations on `PATH`.

| Provider | CLI or built-in client |
| --- | --- |
| Amazon Q Developer | `q` |
| Claude Code | `claude` |
| Codex | `codex` |
| DeepSeek API | Built-in HTTP client |
| Model API | Built-in HTTP client |
| DeepSeek Harness | `dsh` |
| Antigravity CLI | `agy` |
| Gemini CLI | `gemini` |
| GitHub Copilot CLI | `copilot` |
| Kimi CLI | `kimi` |
| Kiro CLI | `kiro-cli` |
| OpenCode CLI | `opencode` |

## Compatibility matrix

This matrix describes the adapter contract in this release, not a promise that every external CLI version or account is ready on a particular host. **Supported** means the adapter implements the capability directly, **Conditional** means behavior depends on the provider CLI or session mode, and **Not reported** means ThreadCells does not invent the data.

| Provider | Start/cancel | Resume and persistence | Structured completion | Usage telemetry | Model/reasoning controls | Readiness probe |
| --- | --- | --- | --- | --- | --- | --- |
| Codex | Supported | Conditional resume; supported persistence | Conditional | Supported provider-native token fields | Supported | Command, version, and authentication |
| Claude Code | Supported | Conditional | Conditional | Conditional provider-native fields | Model and supported reasoning levels | Command, version, and authentication |
| DeepSeek API | Supported | Unsupported | Conditional | Conditional | Model and supported reasoning levels | Key check |
| Model API | Supported | Unsupported | Conditional | Conditional | Saved connection | Tool call when saving |
| DeepSeek Harness | Supported | Unsupported | Conditional | Conditional | Model and supported reasoning levels | DSH version and key check |
| Amazon Q Developer | Supported | Conditional | Conditional | Not reported | Conditional | Command and version; authentication unverified |
| Antigravity CLI (preview) | Conditional | Unsupported | Conditional | Not reported | Account models and per-model thinking levels | Command, version and model access |
| Gemini CLI | Supported | Conditional | Conditional | Not reported | Conditional | Command and version; authentication unverified |
| GitHub Copilot CLI | Supported | Conditional | Conditional | Not reported | Conditional | Command and version; authentication unverified |
| Kimi CLI | Supported | Conditional | Conditional | Not reported | Conditional | Command and version; authentication unverified |
| Kiro CLI | Supported | Conditional | Conditional | Not reported | Conditional | Command and version; authentication unverified |
| OpenCode CLI | Supported | Conditional | Conditional | Not reported | Conditional | Command and version; authentication unverified |

Codex is the reference and release-acceptance provider. Other built-in adapters remain usable when their public preflight is launchable, but provider-native behavior and authentication can vary. The live Settings capability view is authoritative for an installed build.

Tests use synthetic model responses to check routing without spending account credit. They cannot confirm that a live account has a particular model or sufficient balance.

## Availability labels

ThreadCells normalizes preflight into five operator-facing states:

- **Ready** (`INSTALLED_AND_READY`): installed, compatible, and authenticated when authentication can be checked.
- **Authentication required** (`INSTALLED_NOT_AUTHENTICATED`): command exists, but the provider reports that login is required.
- **Installed but unhealthy** (`INSTALLED_BUT_UNHEALTHY`): installed, but incompatible or failing its health/version check.
- **CLI not installed** (`NOT_INSTALLED`): the canonical executable is not found for the ThreadCells runtime user.
- **Readiness unverified** (`UNKNOWN`): installed and not proven unavailable, but the provider cannot safely verify authentication or readiness non-interactively.

An unverified provider can remain launchable when its command is installed, compatible, and the only unknown is authentication state. A launch can still fail with a provider-native login prompt; inspect its terminal and complete provider authentication outside ThreadCells.

## Check the runtime user's view

### Windows (PowerShell)

Use the same Windows account as ThreadCells. In PowerShell, check the path, version and sign-in status of your provider. For Codex, run the following commands.

```powershell
& {
  $codex = Get-Command codex -CommandType Application -ErrorAction Stop
  $codex.Source
  & $codex.Source --version
  & $codex.Source login status
}
```

ThreadCells starts the native executable directly. For an npm installation of Codex, it locates the bundled executable next to the `codex.cmd` launcher. Shell aliases alone do not work. Managed MCP for Kimi requires Linux.

### Linux (Bash)

Provider availability depends on the account that runs ThreadCells. After Quick Setup, keep the server running and open a second shell in the cloned repository under that account. Check the providers and local tools with the installed CLI.

```bash
"$PWD/.threadcells/venv/bin/threadcells" providers list
"$PWD/.threadcells/venv/bin/threadcells" doctor
```

Then, as the runtime user, verify the expected binary and its version. For Codex:

```bash
command -v codex
bash -lc 'command -v codex'
codex --version
codex login status
```

If the two paths differ or the second check fails, make the CLI available in the Bash login shell used by tmux. Open a new terminal and repeat both checks before launching an agent.

Use the provider's own status command where one exists. Do not copy personal provider credential directories into the service account. Authenticate that account using the provider's supported workflow.

## Capabilities are provider-specific

Adapters declare whether resume, structured completion, model selection, reasoning control, session persistence, and usage are supported, conditional, or unsupported. ThreadCells does not simulate an unsupported feature.

Codex is the reference adapter and supplies exact cumulative usage telemetry for supported token fields. Claude Code supports some usage and completion capabilities conditionally. Other adapters may report no usage; their Statistics fields remain unavailable instead of being estimated.

## Configuration and secrets

Provider configuration is declarative. It can select an installed adapter and adapter-owned settings, but it cannot import a binary path, shell command, arguments, environment variables, passwords, tokens, or raw credentials.

Opaque `secret_refs` can name a secret resolved by trusted adapter code. Public list and export responses omit or redact their values. Provider adapter packages are executable trusted code and must be installed and reviewed by the host operator.

## Troubleshooting

### Provider shows CLI not installed

On Windows use `Get-Command` in PowerShell. On Linux use `command -v` in Bash. Check the `PATH` of the account running ThreadCells. Restart ThreadCells after changing the search path.

### Installed but authentication required

Run the provider's official login flow as the runtime user. ThreadCells preflight never authenticates on your behalf and never enables permission-bypass settings.

### Readiness unverified

The command exists but lacks a safe non-interactive readiness probe. Check the version and perform a small provider-native test. A ThreadCells launch may be the first definitive readiness check.

### Installed but unhealthy

Read the safe preflight reason. Common causes are a version command failure, a known-incompatible version, or an executable that exits unexpectedly. Upgrade or repair the external CLI; do not edit the adapter registry to mark it ready.

### Launch fails despite Ready

Open the terminal output. Credentials may have expired after preflight, a selected model may be unavailable, or provider service health may have changed.

For advanced integration details, see [Provider adapter authoring](PROVIDER_ADAPTERS.md). For what a launch profile controls, see [Profiles](PROFILES.md).
