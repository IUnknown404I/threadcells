[English](../../README.md) · [Русский](../ru/README.md) · **简体中文** · [Español](../es/README.md) · [Português (Brasil)](../pt-BR/README.md) · [Deutsch](../de/README.md) · [日本語](../ja/README.md)

# ThreadCells

![ThreadCells](../assets/threadcells-logo-horizontal.png)

**把编程智能体作为一个系统运行，而不是堆放一组终端。**

在一台 Linux 主机上运行编程智能体。每个项目的终端、任务和审查结果都集中在会话中。智能体需要你做决定时，打开会话即可查看问题并回复。

**[网站](https://iunknown404i.github.io/threadcells/zh-CN/)** ·
**[文档](https://iunknown404i.github.io/threadcells/zh-CN/docs/)** ·
**[GitHub](https://github.com/IUnknown404I/threadcells)** ·
**[快速设置](getting-started.md)**

![会话和待决事项](../../launch-media/output/screenshots/threadcells-home.png)

视频使用真实界面和示例数据。 [查找历史审查结果](../../launch-media/output/demo/threadcells-demo.mp4) · [用手机给智能体发消息](../../launch-media/output/demo/threadcells-inbox.mp4)

## 启动控制台

在 Ubuntu 或 Debian 上安装 Git、Python 3.11+、uv、Node.js 24（含 npm）和 tmux。用普通用户在新克隆的仓库中执行以下命令。

```bash
python3 scripts/quickstart.py --check
python3 scripts/quickstart.py
```

打开 `http://127.0.0.1:9889`。远程连接请参阅 SSH 说明 [快速设置](getting-started.md).

<details>
<summary>查找历史审查结果 · 用手机给智能体发消息</summary>

![查找历史审查结果](../../launch-media/output/demo/threadcells-history.gif)

![用手机给智能体发消息](../../launch-media/output/demo/threadcells-inbox.gif)

</details>

## 为什么选择 ThreadCells

- 智能体在持久化的协调者工作流中协作，无需依赖手工复制粘贴。
- 原生 CLI 智能体保留在可检查的 tmux 终端中，并使用托管 worktree 和明确的写入权限。
- 主机压力和彼此独立的容量限制始终可见；理解受保护集合的 Housekeeping 只会清理符合条件的日志、缓存、发布版本和已关闭的运行时残留。
- 活跃工作、实时状态、恢复版本、备份，以及持久化的会话、工作流、Inbox 和结果历史，都不会被常规清理误删。
- 持久化结果和明确的 owner gate 可在重启及终端退役后继续保留真实的运维状态。
- 可选的全局 Telegram 通知无需项目级接线，即可报告顶层完成、失败和需要所有者关注的情况。

ThreadCells 会主动维护自身智能体环境的健康状态，但无法保证物理主机、提供商或网络永不故障。遇到未知或含糊状态时，系统会予以保护，而不会猜测其可安全删除。

| 持久化的多智能体工作流 | 受保护的 Housekeeping |
| --- | --- |
| ![协调者、开发者和审查者检查示例结账表单](../../launch-media/output/screenshots/threadcells-session-workflow.png) | ![示例工作区的清理设置和受保护文件](../../launch-media/output/screenshots/threadcells-housekeeping.png) |

[尚未设置机器人或接收方的 Telegram 页面](../../launch-media/output/screenshots/threadcells-telegram.png)

请从[什么是 ThreadCells？](overview.md)、[快速设置](getting-started.md)和[您的第一个项目与智能体](first-agent.md)开始。完整公开指南涵盖[安装](installation.md)、[核心概念](concepts.md)、[Telegram 通知](telegram-notifications.md)、[远程访问](remote-access.md)、[安全](../../SECURITY.md)和[运维](operations.md)。产品内的 `/docs` 阅读器提供同一套经过 allowlist 筛选并打包的文档语料。

[公开网站源码](../../website/README.md)可构建为 GitHub Pages 或其他静态托管服务使用的静态文件。提供商和配置文件位于 `/settings/providers` 与 `/settings/profiles`；清理规划位于 `/settings/housekeeping`。

若要进行一个刻意保持简短的首次运行，请使用[安全入门示例](../../examples/threadcells-starter/README.md)。它为协调者、开发者和审查者提供一项范围受限的文档任务，不会要求智能体处理凭据、执行发布或更改服务。

```mermaid
flowchart LR
  B[Browser] --> T[ThreadCells server]
  T --> M[tmux]
  M --> A[Native CLI agents]
  A --> W[Managed worktrees]
  T --> S[SQLite state]
  T --> R[Provider / Work / Heavy admission]
  A --> D[Durable results and owner gates]
```

## 安全与预览版本状态

`0.7.0-alpha` 技术预览版支持单台 Ubuntu/Debian Linux 主机，默认采用 loopback 访问，并以 Codex 为首要配置。原生智能体可以执行高权限命令；worktree 不是安全沙箱。评估前请阅读[当前限制](limitations.md)。

公开 OCI 包 `ghcr.io/iunknown404i/threadcells-release-bundle` 携带经过验证的发布归档和证据。它是分发制品，不是 Docker 镜像，也不是受支持的容器部署方式；请参阅[发布流程](release-process.md)。

## 常见问题

**安装时会对外开放服务吗？** 不会。首次运行时，脚本会下载依赖项，构建并验证当前版本，然后启动仅监听 `127.0.0.1` 的服务器。

**`threadcells doctor` 会修改我的机器吗？** 不会。它只会报告本地环境是否具备受支持的先决条件。

**我能远程访问 UI 吗？** 可以，同时仍让 ThreadCells 仅监听 loopback。偶尔访问时使用 SSH 隧道；在主机所有者明确批准访问边界后，也可以使用带身份验证的 Caddy/Authelia HTTPS 反向代理。切勿把原始 ThreadCells 端口暴露到公共互联网；请参阅[远程访问](remote-access.md)。

**我能把 Web UI 安装成应用吗？** 可以。生产 UI 包含基础 PWA manifest 和保守的 service worker。它仍然依赖网络，绝不会缓存运维 API、授权、终端、工作流或 Statistics。

**分发前应检查什么？** 应把候选版本的 manifest、校验和、SBOM、依赖审查、品牌来源、安全策略和发布证据作为审查输入，而不是发布许可。

## Issue 与贡献

请通过 [GitHub Discussions](https://github.com/IUnknown404I/threadcells/discussions)提出问题、早期想法并分享社区配置。已确认、可执行的公开项目工作应进入经过筛选的 [GitHub Issues](https://github.com/IUnknown404I/threadcells/issues) backlog。请阅读 [CONTRIBUTING.md](../../CONTRIBUTING.md) 了解快速参与方式，阅读[规范 Issue 策略](issues.md)了解准入与分流规则，并通过 [SECURITY.md](../../SECURITY.md) 私下报告漏洞。

## 维护者

由 [Subaev Ruslan](https://github.com/IUnknown404I) 创建并维护，ThreadCells 社区亦有贡献。

## 来源

ThreadCells 是 AWS Labs CLI Agent Orchestrator 的独立、非官方下游项目。Amazon Web Services 不赞助也不认可本项目。原始上游项目采用 Apache License 2.0；请参阅 [NOTICE](../../NOTICE)、[项目来源](provenance.md)和[相较上游的变更](../CHANGES_FROM_UPSTREAM.md)。
