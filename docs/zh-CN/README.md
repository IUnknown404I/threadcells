[English](../../README.md) · [Русский](../ru/README.md) · **简体中文** · [Español](../es/README.md) · [Português (Brasil)](../pt-BR/README.md) · [Deutsch](../de/README.md) · [日本語](../ja/README.md)

# ThreadCells

![ThreadCells](../assets/threadcells-logo-horizontal.png)

**把编程智能体作为一个系统运行，而不是堆放一组终端**

在 Windows 电脑（x64 预览版）、Linux 电脑或 Linux 服务器上运行编程智能体。每个项目的终端、任务和审查结果都集中在会话中。智能体需要你做决定时，打开会话即可查看问题并回复。

**[网站](https://iunknown404i.github.io/threadcells/zh-CN/)** ·
**[文档](https://iunknown404i.github.io/threadcells/zh-CN/docs/)** ·
**[GitHub](https://github.com/IUnknown404I/threadcells)** ·
**[快速设置](getting-started.md)**

**v1.2.3-beta** · **[下载 Windows 11 x64 安装程序](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/ThreadCells-1.2.3-beta-windows-x64-preview-setup.exe)** · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/ThreadCells-1.2.3-beta-windows-x64-preview-setup.exe.sha256) · [Linux 压缩包](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/threadcells-1.2.3b0-local.tar.gz) · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/threadcells-1.2.3b0-local.tar.gz.sha256)

[发行说明](https://github.com/IUnknown404I/threadcells/releases/tag/v1.2.3-beta) · 第一个任务 · [PDF English](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/threadcells-start-en.pdf) · [PDF Русский](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/threadcells-start-ru.pdf)

此预览版未签名。运行安装程序前请核对校验和。 供安装智能体和脚本使用 · [downloads.json](../../downloads.json)

![会话和待决事项](../../launch-media/output/screenshots/threadcells-home.png)

视频使用真实界面和示例数据。 [从历史记录转发审查结果](../../launch-media/output/demo/threadcells-demo.mp4) · [用手机给智能体发消息](../../launch-media/output/demo/threadcells-inbox.mp4)

## 启动控制台

**[在 Windows 上安装 ThreadCells](installation.md)**

安装 Git for Windows，将安装程序和校验文件下载到同一文件夹。 用 `Get-FileHash` 计算 SHA-256，并与 `.sha256` 文件中的第一个值对比。不一致时请停止。

验证通过后，用当前 Windows 账户运行安装程序，选择语言和本地磁盘上的空文件夹。从开始菜单启动 ThreadCells。安装包包含 Python 和 ConPTY，打开控制台无需 WSL、Docker 或 Node.js。

![在 Windows 上安装 ThreadCells](../assets/windows-installer.png)

从开始菜单打开 ThreadCells。再次启动会回到原来的窗口。应用使用 WebView2 和原生终端。 最小化到系统托盘后，任务会继续运行。通过托盘图标可以重启服务器或退出应用。 在“设置 → 关于”中查看当前版本。有更新时，这里会显示 GitHub 链接。安装时间由你决定。

智能体可在仓库根目录运行 `python scripts/download_release.py windows` 或 `python3 scripts/download_release.py linux`。脚本验证 SHA-256，保存文件并以 JSON 输出路径，不会自动运行安装程序。

**Settings → [提供商](providers.md)**. 支持订阅时通过官方 CLI 登录。不使用 CLI 时，选择 Model API，输入云服务的模型 ID 和单独计费的 API 密钥，或连接 Ollama、LM Studio 和支持工具调用的本地 Chat Completions 服务。填写基础地址，例如 `http://127.0.0.1:11434/v1`。检查时不发送项目文件。启动时按角色选择保存的模型。

如需委派任务，请创建协调者会话。在**委派任务的提供商**中，开发者和审查者可沿用协调者的提供商和模型，也可分别设置。

![连接提供商](../assets/provider-connections.png)

**Linux · Ubuntu / Debian**

在 Ubuntu 或 Debian 上安装 Git、Python 3.11+、uv、Node.js 24（含 npm）和 tmux。以普通用户身份进入存放项目的目录，执行以下命令。

```bash
git clone --branch v1.2.3-beta https://github.com/IUnknown404I/threadcells.git &&
cd threadcells &&
python3 scripts/quickstart.py --check &&
python3 scripts/quickstart.py
```

保持终端打开，访问 `http://127.0.0.1:9889`。使用远程服务器时，先按照[快速启动](getting-started.md)中的步骤配置 SSH 隧道。然后[让一个智能体执行任务，把差异发给另一个智能体审核](first-agent.md)。

<details>
<summary>从历史记录转发审查结果 · 用手机给智能体发消息</summary>

![从历史记录转发审查结果](../../launch-media/output/demo/threadcells-history.gif)

![用手机给智能体发消息](../../launch-media/output/demo/threadcells-inbox.gif)

</details>

## 为什么选择 ThreadCells

- 把任务交给协调智能体。它可以拆分任务，分配给执行者，并请审查者检查变更。
- 在 tmux 终端中查看进度。在 Inbox 中确认消息是否送达，在 History 中按任务或终端 ID 查找保存的审查结果。
- 分别设置提供商运行、工作上下文和高负载任务的并发上限。清理前，在 Housekeeping 中预览待删除的文件。
- 开启 Telegram 通知，在主任务完成、失败或需要你做决定时接收消息。

| 任务和审查结果 | 清理预览 |
| --- | --- |
| ![协调者、开发者和审查者检查示例结账表单](../../launch-media/output/screenshots/threadcells-session-workflow.png) | ![示例工作区的清理设置和受保护文件](../../launch-media/output/screenshots/threadcells-housekeeping.png) |

[尚未设置机器人或接收方的 Telegram 页面](../../launch-media/output/screenshots/threadcells-telegram.png)

请从[什么是 ThreadCells？](overview.md)、[快速设置](getting-started.md)和[您的第一个项目与智能体](first-agent.md)开始。完整公开指南涵盖[安装](installation.md)、[核心概念](concepts.md)、[Telegram 通知](telegram-notifications.md)、[远程访问](remote-access.md)、[安全](../../SECURITY.md)和[运维](operations.md)。在控制台的 **Docs**（`/docs`）中可以阅读当前安装版本的指南。

[公开网站源码](../../website/README.md)可构建为 GitHub Pages 或其他静态托管服务使用的静态文件。提供商和配置文件位于 `/settings/providers` 与 `/settings/profiles`；清理规划位于 `/settings/housekeeping`。

若要进行一个刻意保持简短的首次运行，请使用[安全入门示例](../../examples/threadcells-starter/README.md)。它为协调者、开发者和审查者提供一项范围受限的文档任务，不会要求智能体处理凭据、执行发布或更改服务。

```mermaid
flowchart LR
  B[Browser] --> T[ThreadCells server]
  T --> M[ConPTY on Windows or tmux on Linux]
  M --> A[CLI and API agents]
  A --> W[Managed worktrees]
  T --> S[SQLite state]
  T --> R[Provider / Work / Heavy admission]
  A --> D[Durable results and owner gates]
```

## 安全与预览版本状态

控制台仅应监听回环地址。智能体可以使用你的账户权限执行命令。Git 工作树无法隔离操作系统。启动前请查看[使用限制](limitations.md)。

公开 OCI 包 `ghcr.io/iunknown404i/threadcells-release-bundle` 携带经过验证的发布归档和证据。它是分发制品，不是 Docker 镜像，也不是受支持的容器部署方式；请参阅[发布流程](release-process.md)。

## 常见问题

**安装时会对外开放服务吗？** 不会。首次运行时，脚本会下载依赖项，构建并验证当前版本，然后启动仅监听 `127.0.0.1` 的服务器。

**如何检查环境？** 在 Windows 上，打开**设置 → 提供商**并检查要使用的连接。在 Linux 上，完成快速设置后，在项目目录中运行 `.threadcells/venv/bin/threadcells doctor` 来检查 Python 和本地命令。

**我能远程访问 UI 吗？** 可以，同时仍让 ThreadCells 仅监听 loopback。偶尔访问时使用 SSH 隧道；在主机所有者明确批准访问边界后，也可以使用带身份验证的 Caddy/Authelia HTTPS 反向代理。切勿把原始 ThreadCells 端口暴露到公共互联网；请参阅[远程访问](remote-access.md)。

**我能把 Web UI 安装成应用吗？** 可以。生产 UI 包含基础 PWA manifest 和保守的 service worker。它仍然依赖网络，绝不会缓存运维 API、授权、终端、工作流或 Statistics。

**分发前应检查什么？** 应把候选版本的 manifest、校验和、SBOM、依赖审查、品牌来源、安全策略和发布证据作为审查输入，而不是发布许可。

## Issue 与贡献

请通过 [GitHub Discussions](https://github.com/IUnknown404I/threadcells/discussions)提出问题、早期想法并分享社区配置。已确认、可执行的公开项目工作应进入经过筛选的 [GitHub Issues](https://github.com/IUnknown404I/threadcells/issues) backlog。请阅读 [贡献指南](contributing.md) 了解快速参与方式，阅读[规范 Issue 策略](issues.md)了解准入与分流规则，并通过 [SECURITY.md](../../SECURITY.md) 私下报告漏洞。

## 维护者

由 [Subaev Ruslan](https://github.com/IUnknown404I) 创建并维护，ThreadCells 社区亦有贡献。

## 来源

ThreadCells 是 AWS Labs CLI Agent Orchestrator 的独立、非官方下游项目。Amazon Web Services 不赞助也不认可本项目。原始上游项目采用 Apache License 2.0；请参阅 [NOTICE](../../NOTICE)、[项目来源](provenance.md)和[相较上游的变更](../CHANGES_FROM_UPSTREAM.md)。
