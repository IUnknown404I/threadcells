---
slug: profiles
source: docs/PROFILES.md
source_sha256: sha256:5ba0d5e686209b3425e22884038f7086f5c2172a94f22b84c04e44aa6c3e26e4
---
# 配置文件

新建会话时默认选择 `supervisor`。说明预期结果和验收方法，协调员会制定计划、分配任务并检查结果。

## 选择角色

下表列出各角色可使用的工具。虽然 `supervisor` 的 Codex 沙箱允许写入工作区，但协调员的工具和指令仅限于读取文件和协调工作。所有修改均委派给 `developer` 或 `frontend`。

| 配置文件 | 任务示例 | 权限 |
| --- | --- | --- |
| `supervisor` | 协调修复和独立审查 | 读取和协调 |
| `developer` | 修复缺陷并添加回归测试 | 可写入工作区 |
| `reviewer` | 检查改动中的回归问题和测试遗漏 | 只读 |
| `architect` | 比较迁移方案并规划上线步骤 | 只读 |
| UX/UI 设计师 (`frontend`) | 设计手机端下单流程，根据需要实现界面并检查键盘操作 | 可写入工作区 |
| `investigator` | 定位故障原因并说明复现步骤 | 只读 |

创建会话或添加智能体时，可以为六个内置配置文件中的任意一个选择提供商和模型。请选择账户可用的模型。智能体能执行的操作取决于提供商的工具。

启动代理前请登录服务。连接 CLI 前也可以保存配置。

## 自定义配置文件

在**设置 → 配置文件**中新建配置，或使用内置角色作为模板。填写名称并选择角色，查看权限和默认指令。添加自己的指令，选择服务商和模型并保存。创建会话时在自定义配置中选择它。

编辑器支持 Codex、Claude Code、Gemini CLI、Kimi CLI（Linux）、DeepSeek API、DeepSeek Harness 及已保存的 Model API 连接。其他 CLI 需要原生代理定义。混合团队请使用内置协调者。正在运行的代理保留原版本。

## 导入与导出

导入前请检查架构并验证文件。请单独保管提供商凭据。

```bash
threadcells profiles schema
threadcells profiles example
threadcells profiles export
threadcells profiles validate /path/to/profile.json
threadcells profiles import /path/to/profile.json
```

[容量限制](resource-model.md) · [工作流和结果](workflows-and-results.md)
