---
slug: getting-started
source: QUICK_SETUP.md
source_sha256: sha256:4a381b72374cca0484f3b7cb30d0cf51e42d2d2d097957c28def95e406b343d5
---
# 快速启动 ThreadCells

[发行说明](https://github.com/IUnknown404I/threadcells/releases/tag/v1.2.3-beta) · 第一个任务 · [PDF English](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/threadcells-start-en.pdf) · [PDF Русский](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/threadcells-start-ru.pdf)

## Windows x64 预览版

**[下载 Windows 11 x64 安装程序](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/ThreadCells-1.2.3-beta-windows-x64-preview-setup.exe)** · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/ThreadCells-1.2.3-beta-windows-x64-preview-setup.exe.sha256)

此预览版未签名。运行安装程序前请核对校验和。 安装 Git for Windows，将安装程序和校验文件下载到同一文件夹。

用 `Get-FileHash` 计算 SHA-256，并与 `.sha256` 文件中的第一个值对比。不一致时请停止。

1. 验证通过后，用当前 Windows 账户运行安装程序，选择语言和本地磁盘上的空文件夹。从开始菜单启动 ThreadCells。安装包包含 Python 和 ConPTY，打开控制台无需 WSL、Docker 或 Node.js。
2. 打开**设置 → 常规 → 项目**，输入完整的本地路径（例如 `D:\Projects\Storefront`）注册可信仓库。
3. 在**设置 → 提供商**中[连接](providers.md) Codex、Claude Code、DeepSeek Harness 或 DeepSeek API。从此页面安装 Codex 或 Harness 需要 Node.js 和 npm。直接使用 API 只需要 DeepSeek 密钥，无需安装 CLI。
4. 如需委派任务，请创建协调者会话。在**委派任务的提供商**中，开发者和审查者可沿用协调者的提供商和模型，也可分别设置。
5. 启动智能体，在历史记录中查看任务和结果。

使用 Microsoft Edge WebView2 Runtime 在独立窗口中打开控制台。再次启动时，原来的窗口会回到前台。关闭窗口时，选择 **最小化到托盘** 可以让智能体继续运行，选择 **退出 ThreadCells** 则会停止服务器并关闭终端。你可以保存这一选择。

停止、重启或退出前请检查智能体和终端数量。如需等待任务完成，请取消操作。历史记录会保留，但未保存的更改可能丢失。中断的任务不会自动重试，可能需要恢复。

[Windows x64 预览版](installation.md)

## Linux 电脑或服务器

请在可信的 Ubuntu 或 Debian 服务器上使用普通用户账户。安装 Python 3.11 或更高版本、Git、tmux、[uv](https://docs.astral.sh/uv/getting-started/installation/) 和 [Node.js 24 及 npm](https://nodejs.org/en/download)。无需登录提供商账户即可先浏览控制台。

## 克隆仓库并启动

```bash
git clone --branch v1.2.3-beta https://github.com/IUnknown404I/threadcells.git &&
cd threadcells &&
python3 scripts/quickstart.py --check &&
python3 scripts/quickstart.py
```

检查命令会报告缺少的工具和端口占用情况，不会安装任何内容。最后一条命令下载依赖，从当前提交构建界面和 Python 包，校验文件后安装到 `.threadcells`，并在前台启动服务器。系统服务和防火墙规则保持不变。

启动前请停止使用同一数据目录的其他 ThreadCells 服务器。 只安装而不启动时，请加上 `--install-only`。要更换本地端口，请加上 `--port 19889`。手动构建步骤和常见问题见[安装指南](installation.md)。

## 打开控制台

在服务器上访问 `http://127.0.0.1:9889`。如果使用笔记本电脑，请将 `user@server` 换成你的 SSH 目标地址，建立以下隧道，在浏览器中打开相同的网址。使用期间请保持隧道连接。

```bash
ssh -o ExitOnForwardFailure=yes -N -L 127.0.0.1:9889:127.0.0.1:9889 user@server
```

在另一个终端检查服务器。健康检查应返回 HTTP 200。

```bash
curl -fsS http://127.0.0.1:9889/health
```

控制台没有统一的登录页面。请仅监听本机回环地址。其他方案见[远程访问](remote-access.md)。

## 启动智能体并恢复工作

在设置 → 项目中管理文件夹。 设置无需单独密码。Windows 提示时，请在系统对话框中确认敏感操作。

在**设置 → 提供商**中[连接](providers.md) Codex、Claude Code 等 CLI。要直接使用云端或本地模型，请选择 Model API。混合团队的每个角色都可以有自己的提供商。按照[第一个项目和智能体](first-agent.md)的步骤让智能体修改一个示例 README，再把差异发给另一个智能体审核。[委派示例](../../examples/threadcells-starter/README.md)演示了由主管智能体分配任务的另一种做法。

按 `Ctrl-C` 停止服务器。再次运行 `python3 scripts/quickstart.py` 即可复用已安装的版本。在“智能体”中检查仍在 tmux 内运行的终端。数据库和历史记录默认保存在仓库之外。[升级](upgrading.md)前请先备份。
