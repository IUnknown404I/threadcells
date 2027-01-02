---
slug: first-agent
source: docs/FIRST_AGENT.md
source_sha256: sha256:4bb01ace4af83dd82990d9c6175470b73f7dc41dd95b59117b1b03a0c30d8289
---
# 第一个项目和智能体

完成[快速设置](getting-started.md)后，保持 ThreadCells 运行并[连接提供商](providers.md)。请开发者修改示例 README，然后让审查者检查差异。提供商可能会收费。

[发行说明](https://github.com/IUnknown404I/threadcells/releases/tag/v1.2.3-beta) · 第一个任务 · [PDF English](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/threadcells-start-en.pdf) · [PDF Русский](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/threadcells-start-ru.pdf)

## 创建练习仓库

在运行 ThreadCells 的电脑上另开一个终端。只执行适用于当前系统的命令，记下最后一行输出的绝对路径。这里的作者姓名和邮箱只用于这次示例提交。

**Windows (PowerShell)**

```powershell
& {
  $project = Join-Path $env:USERPROFILE ("threadcells-first-" + [guid]::NewGuid().ToString("N"))
  git init -q $project
  if ($LASTEXITCODE) { throw "git init failed" }
  $readme = Join-Path $project "README.md"
  Set-Content -LiteralPath $readme -Value "# First project" -Encoding Ascii -ErrorAction Stop
  git -C $project add README.md
  if ($LASTEXITCODE) { throw "git add failed" }
  git -C $project -c user.name=Demo -c user.email=demo@example.invalid commit -qm "First project"
  if ($LASTEXITCODE) { throw "git commit failed" }
  $project
}
```

**Linux (Bash)**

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

## 选择角色和模型

使用 `developer` 编辑文件，稍后用 `reviewer` 核对。请选择账户可用的模型。使用 DeepSeek 时从列表中选择模型。DeepSeek 智能体无法运行 shell 命令，请自行执行 Git 检查。

使用 `supervisor` 创建会话时，在**委派任务的提供商**中为各角色选择提供商和模型。默认情况下，开发者和审查者沿用协调者的设置，收到任务后才启动。

只注册你信任的仓库。Codex 可以加载仓库中的设置并运行钩子。在 Windows 上使用 `approval_policy = "never"` 时，ThreadCells 仅根据智能体角色自动批准对内置本地 MCP 服务器中特定工具的调用。

## 注册项目并启动会话

打开 `http://127.0.0.1:9889`。如果使用远程服务器，请先建立 [SSH 隧道](remote-access.md)。

1. 在 **Settings → Projects** 中选择 **Register New Project**。输入名称，粘贴路径，不要勾选创建目录的选项。点击 **Register project**，核对路径并确认。
2. 选择 **Home → Create Session**。选择可用的提供商和兼容的[配置](profiles.md)。
3. 在 **Project** 中选择练习项目并核对路径。点击一次 **Create Session** 启动终端。下一步再发送任务。

## 发送任务

在 **Agents → Sessions** 中找到新会话。如果会话仍处于折叠状态，请将其展开。在智能体卡片上点击 **Task**，粘贴下面的请求，然后点击 **Send task**。

```text
Add a two-line Usage section to README.md. Change only that file.
Leave the change uncommitted. Do not push or deploy.
Report what you changed. I will run the Git checks myself.
```

在终端中查看回复。如果智能体无法启动，请检查 **Settings → Providers** 和[可用容量](resource-model.md)。如果任务一直在排队，请查看[故障排除](troubleshooting.md)。

## 核对结果

点击智能体卡片上的 **History**，再切换到 **History** 标签页。点击 **Show details** 查看任务和已保存的结果（如有）。删除会话前，请将报告与实际文件进行比对。

返回智能体卡片，点击 **Isolated managed workspace** 旁的 **Copy workspace path**。在 PowerShell 中，按提示粘贴路径。在 Bash 中，先替换示例路径，再执行命令。原始仓库可能仍然没有改动。

**Windows (PowerShell)**

```powershell
& {
  $workspace = Read-Host "Workspace path"
  git -C $workspace status --short
  git -C $workspace diff --check
  git -C $workspace diff HEAD -- README.md
}
```

**Linux (Bash)**

```bash
workspace="/replace/with/the/agent/worktree"
git -C "$workspace" status --short
git -C "$workspace" diff --check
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
