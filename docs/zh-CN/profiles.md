---
slug: profiles
source: docs/PROFILES.md
source_sha256: sha256:781f4982d9b1c254c2ba3d806cf713b53697398f49e61d527cc56625f8e8a0f6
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
| `frontend` | 实现适用于桌面和移动端的无障碍表单 | 可写入工作区 |
| `investigator` | 定位故障原因并说明复现步骤 | 只读 |

创建会话或添加智能体时，可以为六个内置配置文件中的任意一个选择提供商和模型。请选择账户可用的模型。智能体能执行的操作取决于提供商的工具。

启动智能体无需操作员密码。首次启动前请登录提供商账户。修改受保护的设置仍需授权。

## 自定义配置文件

在**设置 → 配置文件**中复制内置配置文件，为副本命名并编辑指令。在预览中检查工具和权限，然后启动一个小型测试任务。

每次启动都会记录配置文件版本。已有会话保留原设置。旧版非特权配置文件的标识符仍可使用。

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
