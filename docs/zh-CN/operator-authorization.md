---
slug: operator-authorization
source: docs/OPERATOR_AUTHORIZATION.md
source_sha256: sha256:92709ffa86b9611b47af86bf0501f3e27de2788da03b8f0acdc82caf1caaf533
---
# 本地访问

设置无需单独密码。Windows 提示时，请在系统对话框中确认敏感操作。

请使用可信电脑或私有 SSH 隧道。本地进程可以控制 ThreadCells，远程访问需要外部身份验证。

通过本机地址打开控制台，保持主机与端口一致。出现 403 时检查代理。

保护数据目录、备份和 API 密钥。不要记录凭据。
