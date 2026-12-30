---
slug: getting-started
source: QUICK_SETUP.md
source_sha256: sha256:a2268fd6a06529d2c90103ddb4c7cc668b44f484aa3bd6b956fed06788976770
---
# 快速启动 ThreadCells

请在可信的 Ubuntu 或 Debian 服务器上使用普通用户账户。安装 Python 3.11 或更高版本、Git、tmux、[uv](https://docs.astral.sh/uv/getting-started/installation/) 和 [Node.js 24 及 npm](https://nodejs.org/en/download)。无需登录提供商账户即可先浏览控制台。

## 克隆仓库并启动

```bash
git clone https://github.com/IUnknown404I/threadcells.git
cd threadcells
python3 scripts/quickstart.py --check
python3 scripts/quickstart.py
```

检查命令会报告缺少的工具和端口占用情况，不会安装任何内容。最后一条命令下载依赖，从当前提交构建界面和 Python 包，校验文件后安装到 `.threadcells`，并在前台启动服务器。系统服务和防火墙规则保持不变。

启动前请停止使用同一数据目录的其他 ThreadCells 服务器。 只安装而不启动时，请加上 `--install-only`。要更换本地端口，请加上 `--port 19889`。手动构建步骤和常见问题见[安装指南](docs/INSTALLATION.md)。

## 打开控制台

在服务器上访问 `http://127.0.0.1:9889`。如果使用笔记本电脑，请将 `user@server` 换成你的 SSH 目标地址，建立以下隧道，在浏览器中打开相同的网址。使用期间请保持隧道连接。

```bash
ssh -N -L 127.0.0.1:9889:127.0.0.1:9889 user@server
```

在另一个终端检查服务器。健康检查应返回 HTTP 200。

```bash
curl -fsS http://127.0.0.1:9889/health
```

控制台没有统一的登录页面。请仅监听本机回环地址。其他方案见[远程访问](docs/REMOTE_ACCESS.md)。

## 启动智能体并恢复工作

用同一用户账户安装并登录[提供商 CLI](docs/PROVIDERS.md)。先按照[首个智能体指南](docs/FIRST_AGENT.md)完成任务，再用[示例项目](examples/threadcells-starter/README.md)练习委派。

按 `Ctrl-C` 停止服务器。再次运行 `python3 scripts/quickstart.py` 即可复用已安装的版本。在“智能体”中检查仍在 tmux 内运行的终端。数据库和历史记录默认保存在仓库之外。[升级](docs/UPGRADING.md)前请先备份。
