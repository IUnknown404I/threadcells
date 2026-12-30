---
slug: first-agent
source: docs/FIRST_AGENT.md
source_sha256: sha256:a7a3cfd2096f3621be520c79ebdeb158984162f3a09a5a93d03f3e0350bd63c3
---
# 第一个项目和智能体

先让一个智能体修改示例 README，再亲自检查改动。完成[快速设置](getting-started.md)后，让服务器保持运行。使用运行 ThreadCells 的同一账户安装并登录[提供商 CLI](providers.md)。

## 创建练习仓库

在服务器上另开一个终端，执行以下命令。记下最后一行输出的绝对路径。这里的作者姓名和邮箱只用于这次示例提交。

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

## 注册项目并启动会话

打开 `http://127.0.0.1:9889`。如果使用远程服务器，请先建立 [SSH 隧道](remote-access.md)。

1. 在 **Settings → General → Projects** 中选择 **Register New Project**。输入名称，粘贴路径，不要勾选创建目录的选项。点击 **Register project**，核对路径并确认。
2. 选择 **Home → Create Session**。选择可用的提供商和兼容的[配置](profiles.md)。例如，如果你的 Codex 账户能访问对应的模型，可以选 `developer_terra_medium`。
3. 在 **Project** 中选择练习项目并核对路径。点击一次 **Create Session** 启动终端。下一步再发送任务。

## 发送任务

在 **Agents → Sessions** 中找到新会话。如果会话仍处于折叠状态，请将其展开。在智能体卡片上点击 **Open Workflow Composer**，粘贴下面的请求，然后点击 **Send task**。

```text
Add a two-line Usage section to README.md. Change only that file.
Leave the change uncommitted. Do not push or deploy.
Run git diff --check and report the working directory and result.
```

在终端中查看回复。如果智能体无法启动，请检查 **Settings → Providers** 和[可用容量](resource-model.md)。如果任务一直在排队，请查看[故障排除](troubleshooting.md)。

## 核对结果

点击智能体卡片上的 **History**，再切换到 **History** 标签页。点击 **Show details** 查看任务和已保存的结果（如有）。删除会话前，请将报告与实际文件进行比对。

返回智能体卡片，点击 **Isolated managed workspace** 旁的 **Copy workspace path**。将示例路径替换为复制的路径，再到服务器上执行命令。原始仓库可能仍然没有改动。

```bash
workspace="/replace/with/the/agent/worktree"
git -C "$workspace" status --short
git -C "$workspace" diff HEAD -- README.md
```

应当只有 `README.md` 发生变化。保留更改之前，确认检查的是正确的[托管工作树](projects-and-worktrees.md)。

## 把差异发给另一个智能体审核

1. 在同一个活动会话中选择 **Add Agent**。选择练习项目、可用的提供商和兼容的配置文件，点击 **Add**，等待第二个终端就绪。
2. 在第二个智能体的卡片上打开 **Inbox**，核对终端 ID。粘贴下面的请求，再附上刚才检查过的差异文本。两个智能体的工作树可能不同。
3. 删除所有隐私信息，点击一次 **Send**。**Delivered** 表示消息已送达终端。到该终端阅读审核意见，并与差异对照。

```text
Review only the README.md diff pasted below. Check that it adds a two-line
Usage section. Report any issue in the terminal. Do not edit files,
run commands or delegate work.
```

终端中的普通回复可能没有保存为结果。如果已完成的任务保存了文本结果，打开智能体或会话的 **History**，在 **History** 标签页中选择 **Show details → Forward result**。选择同一会话中另一个正在运行的智能体。在 **Inbox** 中核对收件人并编辑草稿，再点击 **Send**。只会发送草稿中的文本。

消息以你的名义发送。写入权限保持不变，也不会创建子任务。要跟踪父子任务及其结果，请比较 [Assign 和 Handoff](workflows-and-results.md)。
