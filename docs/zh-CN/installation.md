---
slug: installation
source: docs/INSTALLATION.md
source_sha256: sha256:7de7b2084c2032ab480d63d69d0b47f620235ccbe860997f4000d7b9a883921b
---
# 安装

本指南说明受支持的本地安装路径，以及 ThreadCells 为何从经过验证的候选版本安装。若只需要命令，请使用[快速设置](getting-started.md)。

## Windows x64 预览版

**[下载 Windows 11 x64 安装程序](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/ThreadCells-1.2.3-beta-windows-x64-preview-setup.exe)** · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/ThreadCells-1.2.3-beta-windows-x64-preview-setup.exe.sha256)

此预览版未签名。运行安装程序前请核对校验和。 安装 Git for Windows，将安装程序和校验文件下载到同一文件夹。

在该文件夹中打开 PowerShell，运行下方命令。如有任何错误，请停止安装。校验和一致只能确认文件与发布时提供的校验和相符，不能验证发布者身份。请遵守设备的安全策略。

```powershell
& {
  $file = "ThreadCells-1.2.3-beta-windows-x64-preview-setup.exe"
  $expected = ((Get-Content -LiteralPath "$file.sha256" -Raw -ErrorAction Stop).Trim() -split '\s+')[0]
  $actual = (Get-FileHash -LiteralPath $file -Algorithm SHA256 -ErrorAction Stop).Hash
  if ($expected -notmatch '^[a-f0-9]{64}$' -or $actual -ne $expected) { throw "SHA-256 mismatch" }
  "SHA-256 OK"
}
```

![在 Windows 上安装 ThreadCells](../assets/windows-installer.png)

1. 验证通过后，用当前 Windows 账户运行安装程序，选择语言和本地磁盘上的空文件夹。从开始菜单启动 ThreadCells。安装包包含 Python 和 ConPTY，打开控制台无需 WSL、Docker 或 Node.js。
2. 打开**设置 → 常规 → 项目**，输入完整的本地路径（例如 `D:\Projects\Storefront`）注册可信仓库。
3. 在**设置 → 提供商**中[连接](providers.md) Codex、Claude Code、DeepSeek Harness 或 DeepSeek API。从此页面安装 Codex 或 Harness 需要 Node.js 和 npm。直接使用 API 只需要 DeepSeek 密钥，无需安装 CLI。
4. 如需委派任务，请创建协调者会话。在**委派任务的提供商**中，开发者和审查者可沿用协调者的提供商和模型，也可分别设置。
5. 启动智能体，在历史记录中查看任务和结果。

使用 Microsoft Edge WebView2 Runtime 在独立窗口中打开控制台。再次启动时，原来的窗口会回到前台。关闭窗口时，选择 **最小化到托盘** 可以让智能体继续运行，选择 **退出 ThreadCells** 则会停止服务器并关闭终端。你可以保存这一选择。

点击齿轮图标或右键单击托盘图标，即可启动、停止或重启服务器，也可以在浏览器中打开控制台。在应用设置中可以调整关闭行为、语言、通知和启动选项。如果控制台无法打开，请检查 WebView2 Runtime，并从设置中打开日志。

### 数据和更新

- 数据目录 `%LOCALAPPDATA%\ThreadCells\State`
- 更新前请完成任务，按上述说明退出 ThreadCells，并备份数据和项目。将更新安装到原文件夹。
- 使用 `/PORTABLE` 时，数据保存在 `app` 旁的 `ThreadCellsData` 中。安装程序不会创建快捷方式。用 `app\ThreadCells.exe` 启动，用 `app\ThreadCells.exe --stop` 停止。工作树仍使用绝对路径。
- 在“设置 → 关于”中查看当前版本。有更新时，这里会显示 GitHub 链接。安装时间由你决定。
- 运行安装文件夹中的 **Uninstall.exe**。默认保留数据。勾选并确认删除后，历史记录、设置和托管工作目录（包括未保存的更改）都会被删除。外部项目和单独的备份会保留。 静默卸载保留数据 (`/S`)
- 请分别检查各服务商的 VPN 连接，仅允许本机访问控制台
- 请选择本机磁盘上的文件夹，先用示例仓库测试

## Linux 电脑或服务器

请在本地电脑或服务器上使用 Ubuntu 或 Debian 和普通用户账户

## 前置条件

安装或确认以下内容：

- Python 3.11 或更高版本 和 `venv` 支持；
- Git；
- tmux；
- [Node.js 24 和 npm](https://nodejs.org/en/download)，以及支持 `uv venv --relocatable` 的 [uv](https://docs.astral.sh/uv/getting-started/installation/)。
- 发布和服务脚本使用的常见 POSIX 工具；
- 启动智能体前，请先连接至少一个提供商。内置的 DeepSeek API 客户端只需密钥，无需安装 CLI。

检查重要命令：

```bash
python3 --version
git --version
tmux -V
uv --version
node --version
npm --version
```

ThreadCells 可以注册其 CLI 缺失的适配器。这不是安装失败；只有打算启动的提供商必须就绪。请参阅[提供商](providers.md)。

## 状态存放位置

默认情况下，运行状态位于：

```text
~/.aws/cli-agent-orchestrator/
```

保留这个历史目录名是为了兼容性。它可包含 SQLite 数据库、日志、管理的 worktree、智能体上下文、附件、提供商产物及其他运行时状态。在首次启动前设置 `CAO_HOME_DIR`，可选择其他绝对位置。

已安装的应用与其运行时状态不同：

- **candidate/install** 包含有版本的代码和静态 Web 资源；
- **state root** 包含数据库、可变的操作员数据，以及可选的由 ThreadCells 管理且访问受限的秘密文件，例如 Telegram bot token；
- 提供商 CLI 可能在其他位置保留各自的凭据和发布历史。

在替换安装前备份可变状态。切勿提交运行时状态或提供商凭据。

## 为什么要使用本地候选版本？

候选版本是从一个精确的源修订构建出的、具备发布形态的目录。其清单和校验和让你能在触及安装之前验证将要运行的内容。暂存和提升随后可以保留旧候选版本用于回滚。

这种方式比直接从持续变化的检出运行更审慎，但它可避免 Web UI、Python 代码、文档和构建标识悄然来自不同修订。

## 使用 Linux 归档安装

[Linux 压缩包](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/threadcells-1.2.3b0-local.tar.gz) · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/threadcells-1.2.3b0-local.tar.gz.sha256)

将两个文件下载到空文件夹。在该文件夹中打开 Bash 并执行以下检查。如有错误请停止。验证通过后，跳过构建步骤，在同一终端中继续预览安装。

```bash
candidate="$PWD/threadcells-1.2.3b0-local" &&
sha256sum -c threadcells-1.2.3b0-local.tar.gz.sha256 &&
tar -xzf threadcells-1.2.3b0-local.tar.gz &&
python3 "$candidate/scripts/verify_local_candidate.py" --candidate "$candidate"
```

## 构建候选版本

在没有本地改动的仓库根目录执行以下命令。`--fetch` 允许 npm 和 uv 下载构建依赖。如果两者的缓存都已就绪，移除此选项即可离线构建。安装时仍可能需要下载锁定版本的 Python 运行时依赖。

```bash
output="$PWD/threadcells-candidate/$(git rev-parse HEAD)"
python3 scripts/build_local_candidate.py --fetch --output "$output"
candidate=$(find "$output" -maxdepth 1 -type d -name 'threadcells-*-local' -print -quit)
python3 scripts/verify_local_candidate.py --candidate "$candidate"
```

预期结果：验证器接受清单、校验和、打包文档和应用文件。不要安装验证失败的候选版本。

## 预览并安装

选择运行时账户可执行的绝对前缀。下方仓库本地前缀便于评估：

```bash
"$candidate/scripts/install-threadcells.sh" --source "$candidate" --prefix "$PWD/.threadcells" --dry-run
"$candidate/scripts/install-threadcells.sh" --source "$candidate" --prefix "$PWD/.threadcells"
```

dry run 有意先执行。审阅其源和目标后，再执行实际安装。

## 验证已安装的 CLI

```bash
"$PWD/.threadcells/venv/bin/threadcells" info
"$PWD/.threadcells/venv/bin/threadcells" doctor
```

`doctor` 检查本地工具，也会提示缺少 Codex CLI。即使没有 Codex，你仍可浏览控制台。请在启动服务器后运行 `providers list`。

## 本地启动

```bash
export PATH="$PWD/.threadcells/venv/bin:$PATH"
export THREADCELLS_MCP_SERVER_COMMAND="$PWD/.threadcells/venv/bin/threadcells-mcp-server"
threadcells-server --host 127.0.0.1 --port 9889
```

在另一个 shell 中：

```bash
curl -fsS http://127.0.0.1:9889/health
"$PWD/.threadcells/venv/bin/threadcells" providers list
```

打开 `http://127.0.0.1:9889`。检查 Settings → About，并确认其版本和修订与所验证的候选版本一致。

手动安装时请保持前台进程运行。[部署](deployment.md)讲解如何在已经配置好的主机上切换版本。快速启动不会安装系统服务。

## 初始失败

- **`python3 -m venv` 失败：** 安装该发行版的 Python venv 软件包。
- **`tmux` 缺失：** 启动智能体前安装它；终端持久化依赖于它。
- **Web 资源构建失败：** 使用受支持的 Node/npm 基线，安装锁定依赖，然后重新构建候选版本。
- **提供商提示 CLI not installed：** 为运行时用户安装该提供商的规范命令，或选择已经就绪的提供商。
- **提供商已安装但未认证：** 以运行时用户身份完成提供商自身的登录流程，然后再次执行预检。
- **端口 9889 被占用：** 停止冲突的本地进程，或选择另一个 loopback 端口并始终一致地使用它。
- **另一台机器上的浏览器无法连接：** 对于 loopback 监听器，这是预期行为。请使用[远程访问](remote-access.md)。

## 移除边界

移除安装前缀不会安全地移除运行状态、提供商凭据、Git 仓库、worktree、备份或服务定义。停止 ThreadCells，创建经过验证的备份，并分别识别每个类别。对符合条件的运行时产物使用 Housekeeping；不要将递归删除状态根目录作为卸载捷径。

接下来，请按照[你的第一个项目和智能体](first-agent.md)操作。
