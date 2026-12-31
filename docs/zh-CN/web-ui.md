---
slug: web-ui
source: docs/WEB_UI.md
source_sha256: sha256:14cf9938010400db3208e78b1dc438c04b4b0d9ca0ba21fb15b581570ce29b54
---
# 使用网页控制台

在 **Home** 查看哪些工作需要你处理，在 **Agents** 下达指令，再到 **History** 核对执行过程。截图使用的是示例数据。

圆环表示活跃代理占全部代理的比例。选择任一数字即可打开相应列表。活跃的代理也可能正在等待你做决定，所以各项数量不能直接相加。

![首页中的示例会话和活动筛选项](../../web/public/media/screenshots/threadcells-home.webp)

## 查找或启动会话

1. 在 **Home** 查找会话或选择 **Create Session**。选择项目、配置、提供商和模型。使用主管时，可以分别指定开发和审核的提供商。请检查各项[连接](providers.md)。
2. 选择会话标题、项目、日期或状态摘要，即可按添加顺序查看代理。对于大型团队，**First** 和 **Last** 分别标出最先和最后加入的代理。在 **Agents → Sessions** 中选择 **Add Agent** 可打开另一个终端。同名会话的历史记录互相独立。
3. 打开 **Terminal → Workflow Composer** 给代理布置任务。在 **Home** 选择 **Needs attention** 查找等待你做决定的工作流。在代理卡片上查看原因，然后选择 **Continue workflow** 提交决定。
4. 在 **Agents → Statuses** 中分别查看提供商的活动状态和工作流状态。即使代理显示 **Ready**，它仍可能有尚未结束的工作流。要按角色查找代理，请打开 **Profiles**。

![展开的示例会话和三个代理](../../web/public/media/screenshots/threadcells-agents.webp)

**Created** 表示会话的创建时间，**Started** 表示代理的启动时间。如果没有相应的时间记录，**Last active** 会显示最近一次有记录的活动时间。

一个会话可以使用多个工作区。检查变更前，先在代理卡片上核对路径。点击 **Writer** 旁的 ID 即可定位具有写入权限的代理或打开其详细信息。**Writer unverified** 表示控制台无法确认谁拥有写入权限。

## 发送消息

在收件代理的卡片上打开 **Inbox**，核对草稿上方的终端 ID。按 **Enter** 换行，点按 **Send** 或按 **Ctrl/Cmd+Enter** 发送。代理忙碌时，消息可能停留在 **Pending** 状态。**Delivered** 表示消息已送达终端。要确认代理是否完成了工作，请另行查看任务状态。

Inbox 按时间从早到晚列出符合所选状态的最近 50 条消息。向上滚动阅读时，点按 **Jump to latest** 可以回到新消息。更早的工作记录可在 **History** 中查找。

## 查找任务或结果

在会话上打开 **History** 可以查看该会话内所有代理的记录。在代理卡片上打开则只查看对应终端。**Current Queue** 显示正在执行的任务、等待投递的消息和等待原因。切换到 **History** 标签页可查看过往事件，最新的排在最前。

![在示例会话中搜索委派的任务](../../web/public/media/screenshots/threadcells-history.webp)

- 最多输入 200 个字符。搜索不区分大小写，范围包括任务预览（最多 1,200 个字符）、结果摘要（最多 500 个字符）、任务类型和终端 ID。搜索范围不包括报告全文和终端日志。
- 选择 **Delegated task** 跟踪任务委派。**Load more history** 会按当前搜索条件继续加载。刷新列表可查看之后的更新。**Clear filters** 会恢复所选会话或终端的完整视图。
- 选择 **Show details** 查看工作流、投递尝试和保存的结果。如果报告仍可用，**Copy result text** 可复制正文。在 Inbox 中复制结果时，剪贴板会收到结构化的 JSON 数据。

使用 **Assign** 时，父代理可以继续处理其他工作。使用 **Handoff** 时，它会等待子代理返回结果。**Acknowledged** 表示父代理已确认将结果纳入工作。查看或复制报告不会改变该状态。详见[工作流与结果](workflows-and-results.md)。

**Output** 显示留存的终端文本。清理后，即使会话仍在列表中，旧日志也可能已被移除。删除会话前，请核对会话名称、状态、未完成的工作和确认窗口中的详细信息。

## 转发已保存的文本结果

打开原智能体或会话的 **History**，在 **History** 标签页中选择 **Show details**。如果已完成的任务保存了文本结果，点击 **Forward result**，选择同一会话中另一个正在运行的智能体。在 **Inbox** 核对收件人，编辑草稿，删除隐私信息，然后点击 **Send**。如果回复只出现在终端中，直接打开收件人的 **Inbox** 并粘贴所需内容。

收件人会收到来自你的消息。文件、写入权限和任务归属保持不变。试试[两个智能体的审核练习](first-agent.md)。

## 其他页面

- 在 **Flows** 中为重复任务设置计划，在 **Agents** 中跟踪每次运行。提供商上报用量后，可在 [Statistics](statistics.md) 中查看。
- 使用 **Docs** 搜索当前版本附带的指南。在 **Settings → General** 中选择显示时区，适用于带有时区偏移量的时间戳。该偏好仅在当前浏览器中生效。
- 在 **Settings** 中管理提供商、代理配置、容量和 [Telegram 通知](telegram-notifications.md)。敏感更改需要[操作员授权](operator-authorization.md)。请仔细检查 Housekeeping 的预览。Full Cleanup 可能会移除可用于回滚的旧版本。

## 手机与键盘操作

在窄屏手机上，六个导航入口分两行显示，代理卡片排成一列。在历史面板中，使用方向键切换标签页，按 **Esc** 关闭面板。在电脑上，按 **Alt+1** 到 **Alt+6** 可按导航顺序打开相应页面。

安装后的网页应用同样需要连接服务器。控制台没有通用登录页面。请让服务器仅监听本机回环地址。从其他设备连接时，请参阅[远程访问](remote-access.md)。
