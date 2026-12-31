---
slug: overview
source: docs/OVERVIEW.md
source_sha256: sha256:0b0a6b697f31dcdb99ca1f1d23a15e9753c320e08a31f870beac7af0f6117e0b
---
# 从这里开始：ThreadCells 是什么？

在 Windows 电脑（x64 预览版）、Linux 电脑或 Linux 服务器上运行编程智能体。每个会话集中展示项目、智能体终端、任务和结果。ThreadCells 管理 Git 工作树，并在模型多次回复之间跟踪任务。你可以设置资源上限和写入权限，批准受保护的更改并审核最终结果。

如果你会用 Git、SSH 和命令行编码智能体，就已经具备开始所需的背景知识。在启动有用的工作前，无需了解 ThreadCells 的内部架构。

## 为什么要使用它？

单个编码智能体终端很容易理解。多个终端则更难：两个智能体可能编辑同一分支，构建可能耗尽内存，主管智能体可能在收集审查前消失，而一个已完成的终端也不一定意味着请求的任务已经完成。

ThreadCells 明确呈现这些关系，并维护自己的运行环境。它在以下场景尤其有用：

- 让长时间运行的智能体保持可见且可重新连接；
- 为并行工作者提供独立管理的 worktree；
- 让主管智能体委派实现和审查；
- 让结果和 Inbox 消息无需在终端之间手动复制即可返回；
- 在提供商轮次和正常重启之间延续一个逻辑任务；
- 分别限制模型轮次、活跃工作和繁重主机任务；
- 即使终端退出后仍保留结果；
- 监测主机压力，并安全清理可处置的 ThreadCells 运行时、日志、缓存、构建和发布残留；
- 在敏感或含糊的步骤前要求所有者作出决定。

ThreadCells 面向一位受信任的操作员，或一支在自己控制的主机上工作的受信任小团队。它不是对抗性多租户沙箱。

## 基本循环

```text
Create a session and choose a project and agent
        ↓
Give the agent or supervisor the job
        ↓
Watch the coordinated workflow and host state
        ↓
ThreadCells continues eligible work across model turns
        ↓
Step in only for an explicit owner decision or final review
```

智能体仍通过其原生提供商 CLI 运行。ThreadCells 协调周边工作；它并不替代提供商。Housekeeping 在仅回收能够证明所有权和资格的候选项时，会保护活跃工作、持久化状态、备份以及当前/恢复发布版本。这减少了手动看管 ThreadCells 残留物的需要，但并不保证物理主机永远不会故障。

## 第一次会话

1. 按照[快速启动](getting-started.md)的说明检查主机环境、构建应用并启动服务器。
2. 如果检查失败或想手动安装，请参阅[安装指南](installation.md)。
3. 从其他设备连接时，请在打开控制台前设置[远程访问](remote-access.md)。
4. 在[第一个项目和智能体](first-agent.md)练习中，让一个智能体做一处小修改，再把差异发给另一个智能体审核。
5. 阅读[基本概念](concepts.md)，了解项目、会话和工作流之间的关系。

之后，[提供商](providers.md)、[配置文件](profiles.md)和[工作流与持久化结果](workflows-and-results.md)会说明主要运行模型。[运维](operations.md)涵盖保持安装健康的日常检查。

## ThreadCells 不做什么

ThreadCells worktree 组织写入；它们不会将智能体与主机隔离。ThreadCells 也不会为 Web UI 增加通用登录保护。请保持服务器仅监听 loopback，并通过 SSH 转发或经过身份验证的反向代理进行远程访问。

当前版本是技术预览。在将有价值的仓库交由智能体控制前，请阅读[安全模型](security-model.md)和[限制](limitations.md)。

## 创建者与维护者

ThreadCells 由 [Subaev Ruslan](https://github.com/IUnknown404I) 创建并维护，ThreadCells 社区也参与贡献。它源于一项实际需求：以更强的运行控制、持久化结果和资源安全，运行多个原生 CLI 编码智能体。
