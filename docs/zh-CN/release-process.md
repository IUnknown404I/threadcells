---
slug: release-process
source: docs/RELEASE_PROCESS.md
source_sha256: sha256:3bc7db0f8fa6031527ea54761063bed2b8270543adeb57063af0eaead25532e2
---
# 发布流程

使用 `scripts/build_local_candidate.py --output <new-directory>` 从干净、已提交的工作树构建隔离的本地候选版本。它会打包生成的文档/UI 和本地 wheel。验证 `SHA256SUMS`，检查 `candidate-manifest.json`、`sbom.cdx.json` 和 `EVIDENCE.md`，然后使用新前缀执行文档中说明的干净安装。发布标签、远程分支、包、镜像或公开版本绝不是普通的实现操作。

## 发布清单

1. 完成实现和一次独立的集成审查。
2. 运行聚焦测试，并完成一个有意义的生产构建/浏览器验证轮廓。
3. 运行 `git diff --check` 和公开表面审计。
4. 提交精确的已接受树。
5. 从该提交构建候选版本，绝不从未提交的工作树构建。
6. 验证清单、校验和、SBOM、构建身份、文档路由和干净安装。
7. 本地提升前保留先前的运行时和数据库备份。
8. 将任何公开推送、标签、包、镜像或发布视为单独且须经所有者批准的操作。

发布证据证明测试和打包的内容；它本身并不批准公开发布，也不证明每项依赖的许可证/安全属性。

## OCI 发布分发

已批准发布的 alpha 和 beta 版本还会在 `ghcr.io/iunknown404i/threadcells-release-bundle` 提供公开 OCI 分发构件。它包含经验证的发布归档、Python wheel、校验和清单、候选清单、SBOM，以及针对一个精确发布标签和源修订的发布包元数据。

该包是分发包，而非 Docker 镜像或受支持的容器部署环境。验证其校验和后，使用正常的候选安装和部署流程；不要尝试将 OCI 构件作为 ThreadCells 服务运行。

`.github/workflows/publish-release-bundle.yml` 在发布后或手动触发时运行。工作流核对带注释的标签和 GitHub 预发布版本的源提交，然后重新构建分发包。各渠道使用各自的别名。

- `v1.X.Y-beta` → `latest-beta`
- `v0.X.Y-alpha`, `v0.X.Y-alpha.N` → `latest-alpha`

手动补发只会发布指定版本的分发包，不会更改两个别名。`latest` 标签仅供稳定版本使用。

## 版本线约定

Python 软件包版本对应关系 `v1.0.0-beta` → `1.0.0b0`, `v0.3.3-alpha` → `0.3.3a0`.

- `v0.1.0-alpha.1` 是首个公开 alpha 版本。
- `v0.1.0-alpha.2` 是不可变的已发布技术预览版本。
- `v0.2.0-alpha.1` 是整合多语言和可靠性工作的发布线。
- `v0.3.0-alpha.1` 增加生命周期一致性、持久创建顺序、Full Cleanup 和系统化路由策略。
- `v0.3.0-alpha.2` 修复 Workflow Composer 投递，并阻止已退出终端重新获得可执行工作流权限。
- `v0.3.3-alpha` 为已认证界面增加英语和俄语本地化，并让应用与公共网站共用按语言归属的单一规范 Docs 语料库。
- `v0.4.0-alpha` 让工作流、恢复、删除和 Housekeeping 的持久状态与已认证界面、公共文档及发布媒体保持一致。
- `v1.0.0-beta` 要求在 Code Quality 作业中使用 `mypy` 检查整个 `src` 目录并通过检查。
- `v1.2.1-beta` 增加了 Windows x64 安装程序、提供商连接和混合团队。使用同一提交构建两个版本，发布前核对文件和校验和。下载清单见 [downloads.json](https://github.com/IUnknown404I/threadcells/blob/v1.2.1-beta/downloads.json)。

绝不可移动现有标签。仅仓库治理变更不会触发版本递增或发布。只有当下一个有意义的实现轮廓已准备好发布时，才同时更新所有规范版本承载表面。
