---
slug: first-agent
source: docs/FIRST_AGENT.md
source_sha256: sha256:3d1afa010d5f605055ec618882889b3a803fe875c672d637d53234c821fcd602
---
# 第一个项目和智能体

先让一个智能体修改示例 README，再亲自检查改动。完成[快速设置](../QUICK_SETUP.md)后，让服务器保持运行。使用运行 ThreadCells 的同一账户安装并登录[提供商 CLI](PROVIDERS.md)。

## 1. 创建练习仓库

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

## 2. 注册项目并启动会话

打开 `http://127.0.0.1:9889`。如果使用远程服务器，请先建立 [SSH 隧道](REMOTE_ACCESS.md)。

1. 在 **Settings → General → Projects** 中选择 **Register New Project**。输入名称，粘贴第 1 步的路径，不要勾选创建目录的选项。点击 **Register project**，核对路径并确认。
2. 选择 **Home → Create Session**。选择可用的提供商和兼容的[配置](PROFILES.md)。例如，如果你的 Codex 账户能访问对应的模型，可以选 `developer_terra_medium`。
3. 在 **Project** 中选择练习项目并核对路径。点击一次 **Create Session** 启动终端。下一步再发送任务。

## 3. 发送任务

在 **Agents → Sessions** 中展开新会话。在智能体卡片上找到 **Isolated managed workspace**，记下路径以便稍后检查。点击 **Open Workflow Composer**，粘贴下面的请求，然后点击 **Send task**。

```text
Add a two-line Usage section to README.md. Change only that file.
Leave the change uncommitted. Do not push or deploy.
Run git diff --check and report the working directory and result.
```

在终端中查看回复。如果智能体无法启动，请检查 **Settings → Providers** 和[可用容量](RESOURCE_MODEL.md)。如果任务一直在排队，请查看[故障排除](TROUBLESHOOTING.md)。

## 4. 核对结果

点击智能体卡片上的 **History**，再切换到 **History** 标签页。点击 **Show details** 查看任务和已保存的结果（如有）。删除会话前，请将报告与实际文件进行比对。

将示例路径替换为第 3 步中智能体的工作树路径，在服务器上执行以下命令。第 1 步中创建的原始仓库可能仍然没有改动。

```bash
workspace="/replace/with/the/agent/worktree"
git -C "$workspace" status --short
git -C "$workspace" diff HEAD -- README.md
```

应该只有 `README.md` 发生变化。先查看差异，再决定是否保留。接下来可以尝试[委派任务](WORKFLOWS_AND_RESULTS.md)，对比各个[托管工作树](PROJECTS_AND_WORKTREES.md)。
