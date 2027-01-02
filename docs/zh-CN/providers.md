---
slug: providers
source: docs/PROVIDERS.md
source_sha256: sha256:5c5c0fc6dfd230243fc54ca7eca6fa66238d6dcb6a21df3a7d2f9ac18e427f0f
---
# 提供商

打开 **Settings → Providers**，选择一个连接。Codex、Claude Code 和 DeepSeek Harness 在运行 ThreadCells 的计算机上启动 CLI。内置的 [DeepSeek API](https://api-docs.deepseek.com/) 客户端直接连接 DeepSeek，无需安装 CLI。

[本地访问](operator-authorization.md) · 设置无需单独密码。Windows 提示时，请在系统对话框中确认敏感操作。

支持订阅时通过官方 CLI 登录。不使用 CLI 时，选择 Model API，输入云服务的模型 ID 和单独计费的 API 密钥，或连接 Ollama、LM Studio 和支持工具调用的本地 Chat Completions 服务。填写基础地址，例如 `http://127.0.0.1:11434/v1`。检查时不发送项目文件。启动时按角色选择保存的模型。

可按产品或公司名称搜索。例如，输入 ChatGPT 可找到 Codex，输入 Google 可找到 Gemini CLI。已验证的连接排在前面。如果 CLI 无法显示登录状态，请在终端中确认账号。使用 OpenRouter 或 Ollama 时，请选择 OpenCode 并输入 `opencode models` 列出的完整模型 ID。托管的 Kimi CLI 会话需要 Linux。全新安装 Amazon Q 时请选择 Kiro CLI。

![ThreadCells 提供商设置](../assets/provider-connections.png)

## Antigravity CLI (Preview)

在 ThreadCells 主机上安装 [Google Antigravity CLI](https://antigravity.google/docs/cli/) 并运行 `agy login`。在提供商设置中检查连接。临时 [ACP](https://antigravity.google/docs/ide/extensions/acp/) 会话会获取模型和推理级别，不会发送任务。请在 15 分钟后或切换账号后刷新列表。发送第一个任务前会再次验证选择。

建议先使用测试项目。适配器会请求沙盒，并为只读角色请求 Plan 模式。实际限制取决于系统和 CLI 设置。需要手动批准的操作会被拒绝，中断的会话不会自动恢复。

## 安装 CLI 并登录

在受支持的系统中，选择 **Install from official source** 即可将固定版本下载到 ThreadCells 专用目录。用这种方式安装 Codex 或 Harness 需要 Node.js 和 npm。如果已有 CLI 位于 `PATH` 中，请使用运行 ThreadCells 的系统账号。

对于 [Codex](https://developers.openai.com/codex/cli/) 或 [Claude Code](https://code.claude.com/docs/en/setup)，可以点击按钮打开登录窗口。如果没有该按钮，请在 ThreadCells 所在的计算机上运行界面显示的命令，通常是 `codex login`（[登录指南](https://developers.openai.com/codex/auth/)）或 `claude auth login`。登录后点击 **Check connection**。Claude Code 在执行需要批准的操作前会请求确认。

## DeepSeek 连接与权限

[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（`deepseek_harness`）为预览版，需要 `@deepseek-ai/dsh` 的 `0.4.0-rc.2` 版本。内置适配器 `deepseek_api` 可独立运行，无需 Harness。

两种连接共用一个 [DeepSeek API 密钥](https://platform.deepseek.com/api_keys)。保存密钥或点击 **Check key and balance** 时，ThreadCells 会向 DeepSeek 查询可用模型和服务端提供的余额，不会发送聊天请求。密钥保存后不会再次显示。替换或删除密钥会在下次启动时影响两种连接。

ThreadCells 会将 DeepSeek 验证成功的结果保留五分钟。如果状态重新变为 **Not checked**，请再次检查连接以更新模型列表。

Windows 使用 DPAPI 保护本地密钥。Linux 将密钥保存在权限为 `0600` 的文件中。通过 `THREADCELLS_DEEPSEEK_API_KEY` 或 `DEEPSEEK_API_KEY` 指定的密钥优先，必须在服务器环境中修改。

两种 DeepSeek 连接均不提供命令行 shell。只有拥有工作树写入权限且能使用 `fs_write` 的 `developer` 或 `worker` 角色可以修改文件，范围仅限于自己的工作树。

## 按角色选择提供商和模型

创建会话或添加智能体时，可以为六个内置配置文件中的任意一个选择提供商和模型。请选择账户可用的模型。智能体能执行的操作取决于提供商的工具。

新建主管会话时，展开 **Providers for delegated tasks**。例如，用 Codex 协调任务，用 DeepSeek API 开发，用 Claude Code 审查。未单独设置的角色继承主管的提供商和模型。委派任务时才会启动相应的智能体。

使用 Codex 和 Claude Code 时，可以输入账号有权使用的模型 ID，也可以采用 CLI 默认值。使用 DeepSeek 时请从列表中选择模型。变更后，请检查连接并刷新启动表单中的列表。连接就绪并不表示账号有权使用所有模型。 模型和推理强度仅应用于新启动的智能体。如需更改，请启动另一个智能体。常用设置可保存在 Settings → Profiles 中。ThreadCells 向 Codex CLI 查询模型及推理级别。如果查询失败，界面会标明数据来自本地缓存。兼容的 Claude Code 和 DeepSeek 模型也可选择推理强度。提高强度可能会增加时间和费用。

模型列表来自本地 CLI 设置、缓存和支持的别名。实际权限取决于套餐。如果列表为空，请沿用 CLI 默认值或输入 CLI 显示的完整标识符。使用 Model API 时请选择已保存的连接。删除连接后，请在再次启动前为所有相关配置选择新连接。

## 内置提供商

打开 **Other providers and adapter settings** 查看完整列表。下表列出外部 CLI 的命令。后文的终端检查适用于 `PATH` 中的 CLI。

| 提供商 | CLI 或内置客户端 |
| --- | --- |
| Amazon Q Developer | `q` |
| Claude Code | `claude` |
| Codex | `codex` |
| DeepSeek API | 内置 HTTP 客户端 |
| Model API | 内置 HTTP 客户端 |
| DeepSeek Harness | `dsh` |
| Antigravity CLI | `agy` |
| Gemini CLI | `gemini` |
| GitHub Copilot CLI | `copilot` |
| Kimi CLI | `kimi` |
| Kiro CLI | `kiro-cli` |
| OpenCode CLI | `opencode` |

## 兼容性矩阵

此矩阵描述本版本中的适配器契约，并不承诺每个外部 CLI 版本或账户都可在某台特定主机上就绪。**支持** 表示适配器直接实现该能力，**有条件支持** 表示行为取决于提供商 CLI 或会话模式，**未报告** 表示 ThreadCells 不会虚构数据。

| 提供商 | 启动/取消 | 恢复与持久化 | 结构化完成 | 用量遥测 | 模型/推理控制 | 就绪探测 |
| --- | --- | --- | --- | --- | --- | --- |
| Codex | 支持 | 有条件恢复；支持持久化 | 有条件支持 | 支持提供商原生 token 字段 | 支持 | 命令、版本和认证 |
| Claude Code | 支持 | 有条件支持 | 有条件支持 | 有条件的提供商原生字段 | 模型及支持的推理级别 | 命令、版本和认证 |
| DeepSeek API | 支持 | 不支持 | 有条件支持 | 有条件支持 | 模型及支持的推理级别 | 检查密钥 |
| Model API | 支持 | 不支持 | 有条件支持 | 有条件支持 | 已保存的连接 | 保存时测试工具调用 |
| DeepSeek Harness | 支持 | 不支持 | 有条件支持 | 有条件支持 | 模型及支持的推理级别 | 检查 DSH 版本和密钥 |
| Amazon Q Developer | 支持 | 有条件支持 | 有条件支持 | 未报告 | 有条件支持 | 命令和版本；认证未经验证 |
| Antigravity CLI | 有条件支持 | 不支持 | 有条件支持 | 未报告 | 模型和推理级别 | 版本和模型访问权限 |
| Gemini CLI | 支持 | 有条件支持 | 有条件支持 | 未报告 | 有条件支持 | 命令和版本；认证未经验证 |
| GitHub Copilot CLI | 支持 | 有条件支持 | 有条件支持 | 未报告 | 有条件支持 | 命令和版本；认证未经验证 |
| Kimi CLI | 支持 | 有条件支持 | 有条件支持 | 未报告 | 有条件支持 | 命令和版本；认证未经验证 |
| Kiro CLI | 支持 | 有条件支持 | 有条件支持 | 未报告 | 有条件支持 | 命令和版本；认证未经验证 |
| OpenCode CLI | 支持 | 有条件支持 | 有条件支持 | 未报告 | 有条件支持 | 命令和版本；认证未经验证 |

Codex 是参考和发布验收提供商。其他内置适配器在其公开预检可启动时仍可使用，但提供商原生行为和认证可能不同。已安装构建的实时 Settings 能力视图具有权威性。

测试通过模拟模型响应来检查角色分配，不消耗账号余额。测试无法确认真实账号的模型访问权限或余额是否充足。

## 可用性标签

ThreadCells 将预检规范化为五种面向操作员的状态：

- **就绪** (`INSTALLED_AND_READY`)：已安装、兼容，并且在可检查认证时已认证。
- **需要认证** (`INSTALLED_NOT_AUTHENTICATED`)：命令存在，但提供商报告需要登录。
- **已安装但不健康** (`INSTALLED_BUT_UNHEALTHY`)：已安装，但不兼容或未通过其健康/版本检查。
- **CLI 未安装** (`NOT_INSTALLED`)：未找到 ThreadCells 运行时用户所用的规范可执行文件。
- **就绪状态未经验证** (`UNKNOWN`)：已安装且未被证明不可用，但提供商无法以非交互方式安全验证认证或就绪状态。

若提供商的命令已安装、兼容，且唯一未知项是认证状态，则即使未验证也可保持可启动。启动仍可能因提供商原生的登录提示而失败；请检查其终端并在 ThreadCells 外完成提供商认证。

## 检查运行时用户看到的环境

### Windows (PowerShell)

用运行 ThreadCells 的同一 Windows 账户打开 PowerShell。检查提供商 CLI 的路径、版本和登录状态。以 Codex 为例，执行以下命令。

```powershell
& {
  $codex = Get-Command codex -CommandType Application -ErrorAction Stop
  $codex.Source
  & $codex.Source --version
  & $codex.Source login status
}
```

ThreadCells 直接启动原生可执行文件。如果通过 npm 安装了 Codex，ThreadCells 会在 `codex.cmd` 旁的包中查找该文件。仅设置命令别名无法启动。Kimi 的托管 MCP 需要 Linux。

### Linux (Bash)

可用的提供商取决于运行 ThreadCells 的账户。快速启动后，保持服务运行。用同一账户打开另一个终端，进入克隆的仓库，用已安装的 CLI 检查提供商和本地工具。

```bash
"$PWD/.threadcells/venv/bin/threadcells" providers list
"$PWD/.threadcells/venv/bin/threadcells" doctor
```

然后以运行时用户身份验证预期的二进制文件和版本。以 Codex 为例：

```bash
command -v codex
bash -lc 'command -v codex'
codex --version
codex login status
```

如果两个路径不同，或第二次检查找不到命令，请确保 tmux 使用的 Bash 登录 shell 可以找到该 CLI。启动智能体前，打开新终端并重新执行两次检查。

在提供商有自身状态命令时请使用它。不要将个人提供商凭据目录复制到服务账户。请使用提供商支持的流程认证该账户。

## 能力因提供商而异

适配器会声明是否支持恢复、结构化完成、模型选择、推理控制、会话持久化和用量，或者这些能力是有条件支持或不支持。ThreadCells 不会模拟不受支持的功能。

Codex 是参考适配器，并为受支持的 token 字段提供精确的累计用量遥测。Claude Code 有条件地支持部分用量和完成能力。其他适配器可能不报告用量；其 Statistics 字段将保持不可用，而不会被估算。

## 配置和密钥

提供商配置是声明式的。它可以选择已安装的适配器及适配器自有设置，但不能导入二进制路径、shell 命令、参数、环境变量、密码、token 或原始凭据。

不透明的 `secret_refs` 可以命名由受信任适配器代码解析的密钥。公开的列表和导出响应会省略或脱敏其值。提供商适配器包是可执行的受信任代码，必须由主机操作员安装和审查。

## 故障排除

### 提供商显示 CLI 未安装

在 Windows 的 PowerShell 中使用 `Get-Command`，在 Linux 的 Bash 中使用 `command -v`。检查运行 ThreadCells 的账户的 `PATH`，更改后重新启动 ThreadCells。

### 已安装但需要认证

以运行时用户身份运行提供商官方登录流程。ThreadCells 预检绝不会代你认证，也绝不会启用绕过权限的设置。

### 就绪状态未经验证

命令存在，但没有安全的非交互式就绪探测。请检查版本并执行一次小型提供商原生测试。一次 ThreadCells 启动可能是首次确定性的就绪检查。

### 已安装但不健康

阅读安全的预检原因。常见原因包括版本命令失败、已知不兼容的版本，或异常退出的可执行文件。请升级或修复外部 CLI；不要编辑适配器注册表来将其标为就绪。

### 显示就绪但启动失败

打开终端输出。凭据可能在预检后过期，所选模型可能不可用，或者提供商服务健康状况已改变。

高级集成详情请参阅[提供商适配器编写](provider-adapters.md)。有关启动配置文件控制的内容，请参阅[配置文件](profiles.md)。
