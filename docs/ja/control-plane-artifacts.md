---
slug: control-plane-artifacts
source: docs/CONTROL_PLANE_ARTIFACTS.md
source_sha256: sha256:2dd3638b7c2793cbe2d3e78e457029422ecf19fb5951b444bf02f2cf594b01ce
---
# コントロールプレーン成果物と AI ワークフロー

ThreadCells はプロファイル、プロバイダー、アダプターの定義を JSON Schema Draft 2020-12 形式で提供します。ProfileDefinition V1、ProviderConfiguration V1、AdapterManifest V1、AdapterCapabilities V1 はローカルのリリース候補では `schemas/v1`、wheel パッケージでは `cli_agent_orchestrator/public_schemas/v1` にあります。

開始用ドキュメントを取得するには `threadcells profiles schema|example` または `threadcells providers schema|example` を使います。インポート前に検証してください。フィールドの失敗は、反映された生の値ではなく安定した JSON ポインターの記録として返されます。UI、CLI、API のインポートはすべて同じサービスを呼び出し、不変のリビジョンを作成します。

## AI 支援による成果物ワークフロー

1. `/api/v1/profiles/ai-prompt` または `/api/v1/providers/ai-prompt` から、該当するスキーマ、例、安全な生成プロンプトを取得します。
2. JSON オブジェクトを一つだけ返すようモデルに依頼します。認証情報、非公開パス、実行可能なコマンド、シェルフラグ、未レビューの MCP コマンドを与えないでください。
3. 識別子、プロバイダー参照、権限、ツール、タイムアウト、指示を手動で確認します。
4. `validate` を実行し、すべての JSON ポインターの問題に対処します。
5. インポート前にファイルを確認し、必要なツールを個別に指定してください。
6. 起動前に解決済みプレビューを使い、インポート後にエクスポートして、マスク済みの正規成果物を確認します。

AI が生成した JSON は他の外部入力と同様に確認します。プロファイルでは登録済みの MCP 機能を参照できます。組み込みプロファイルは読み取り専用です。 プロバイダーの認証方法を使ってください。認証情報はエクスポートから除外されます。
