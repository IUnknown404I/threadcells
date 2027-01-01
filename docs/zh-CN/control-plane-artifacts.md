---
slug: control-plane-artifacts
source: docs/CONTROL_PLANE_ARTIFACTS.md
source_sha256: sha256:2dd3638b7c2793cbe2d3e78e457029422ecf19fb5951b444bf02f2cf594b01ce
---
# 控制平面工件与 AI 工作流

ThreadCells 提供配置文件、提供商和适配器的 JSON Schema Draft 2020-12 定义。ProfileDefinition V1、ProviderConfiguration V1、AdapterManifest V1 和 AdapterCapabilities V1 位于本地候选版本的 `schemas/v1` 以及 wheel 包的 `cli_agent_orchestrator/public_schemas/v1` 目录。

使用 `threadcells profiles schema|example` 或 `threadcells providers schema|example` 获取起始文档。导入前请进行验证。字段失败会以稳定的 JSON pointer 记录呈现，而不会反射原始值。UI、CLI 和 API 导入均调用同一服务，并创建不可变修订版本。

## AI 辅助工件工作流

1. 从 `/api/v1/profiles/ai-prompt` 或 `/api/v1/providers/ai-prompt` 获取相关 schema、示例和安全生成提示。
2. 要求模型只返回一个 JSON 对象。不要提供凭据、私有路径、可执行命令、shell 标志或未经审查的 MCP 命令。
3. 手动检查标识符、提供商引用、权限、工具、超时设置和说明。
4. 运行 `validate`；处理每一项 JSON pointer 问题。
5. 导入前请检查文件并明确列出每个所需工具。
6. 启动前使用解析后的预览，并在导入后导出，以确认经过脱敏的规范工件。

请像检查其他外部输入一样检查 AI 生成的 JSON。配置文件可以引用已注册的 MCP 功能。内置配置文件为只读。 请使用提供商的登录方式。导出时会排除凭据。
