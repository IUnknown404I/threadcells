[English](../../README.md) · [Русский](../ru/README.md) · [简体中文](../zh-CN/README.md) · [Español](../es/README.md) · [Português (Brasil)](../pt-BR/README.md) · [Deutsch](../de/README.md) · **日本語**

# ThreadCells

![ThreadCells](../assets/threadcells-logo-horizontal.png)

**コーディングエージェントを、端末の寄せ集めではなく、一つのシステムとして動かす。**

1 台の Linux サーバーでコーディングエージェントを実行できます。プロジェクトごとに端末、依頼、レビュー結果をまとめて確認できます。判断が必要なときはセッションを開き、質問を読んで回答します。

**[Web サイト](https://iunknown404i.github.io/threadcells/ja/)** ·
**[ドキュメント](https://iunknown404i.github.io/threadcells/ja/docs/)** ·
**[GitHub](https://github.com/IUnknown404I/threadcells)** ·
**[クイックセットアップ](getting-started.md)**

![セッションと判断待ちの作業](../../launch-media/output/screenshots/threadcells-home.png)

動画では実際の画面にサンプルデータを表示しています。 [履歴からレビューを探す](../../launch-media/output/demo/threadcells-demo.mp4) · [スマートフォンからメッセージを送る](../../launch-media/output/demo/threadcells-inbox.mp4)

## コンソールを起動する

Ubuntu または Debian に Git、Python 3.11 以上、uv、npm 付き Node.js 24、tmux をインストールし、クローン直後のリポジトリで一般ユーザーとして次のコマンドを実行します。

```bash
python3 scripts/quickstart.py --check
python3 scripts/quickstart.py
```

`http://127.0.0.1:9889` を開きます。リモート接続には SSH トンネルを使用します。 [クイックセットアップ](getting-started.md).

<details>
<summary>履歴からレビューを探す · スマートフォンからメッセージを送る</summary>

![履歴からレビューを探す](../../launch-media/output/demo/threadcells-history.gif)

![スマートフォンからメッセージを送る](../../launch-media/output/demo/threadcells-inbox.gif)

</details>

## ThreadCells を使う理由

- エージェントは手作業のコピー＆ペーストではなく、永続的なスーパーバイザーワークフローの下で協調します。
- ネイティブ CLI エージェントは、管理された worktree と明示的な書き込み権限を備えた、確認可能な tmux 端末に留まります。
- ホスト負荷と独立した容量制限を可視化しつつ、保護対象セットを認識する Housekeeping が、対象となるログ、キャッシュ、リリース、終了済みランタイムの残骸をクリーンアップします。
- 進行中の作業、ライブ状態、リカバリーリリース、バックアップ、永続的なセッション、ワークフロー、Inbox、結果の履歴は通常のクリーンアップから保護されます。
- 永続的な結果と明示的なオーナーゲートにより、再起動や端末の退役をまたいで運用上の事実を保ちます。
- 任意のインストール全体向け Telegram アラートは、プロジェクト固有の配線なしで、最上位の完了、失敗、オーナーの注意を通知します。

ThreadCells は自身のエージェント環境を健全に保つよう積極的に動作しますが、物理ホスト、プロバイダー、ネットワークが決して故障しないとは保証できません。未知または曖昧な状態は、削除して安全だと推測せずに保護します。

| 永続的なマルチエージェントワークフロー | 保護された Housekeeping |
| --- | --- |
| ![サンプルの決済フォームを調べる監督役、開発者、レビュアー](../../launch-media/output/screenshots/threadcells-session-workflow.png) | ![サンプル環境でのクリーンアップ設定と保護対象](../../launch-media/output/screenshots/threadcells-housekeeping.png) |

[ボットと送信先を設定する前の Telegram 画面](../../launch-media/output/screenshots/threadcells-telegram.png)

[ThreadCells とは？](overview.md)、[クイックセットアップ](getting-started.md)、[最初のプロジェクトとエージェント](first-agent.md)から始めてください。公開ガイド全体では、[インストール](installation.md)、[基本概念](concepts.md)、[Telegram 通知](telegram-notifications.md)、[リモートアクセス](remote-access.md)、[セキュリティ](../../SECURITY.md)、[運用](operations.md)を扱います。プロダクト内の `/docs` リーダーは、同じパッケージ済みの許可リスト付きドキュメントコーパスを提供します。

[公開 Web サイトのソース](../../website/README.md)は GitHub Pages またはその他の静的ホスティング向けの静的ファイルをビルドします。プロバイダーとプロファイルの設定は `/settings/providers` と `/settings/profiles` にあり、クリーンアップ計画は `/settings/housekeeping` にあります。

意図的に小さく始めるには、[安全なスターター例](../../examples/threadcells-starter/README.md)を使ってください。スーパーバイザー、開発者、レビュアーに限定したドキュメント作業を与え、エージェントに認証情報の取り扱い、公開、サービス変更を求めません。

```mermaid
flowchart LR
  B[Browser] --> T[ThreadCells server]
  T --> M[tmux]
  M --> A[Native CLI agents]
  A --> W[Managed worktrees]
  T --> S[SQLite state]
  T --> R[Provider / Work / Heavy admission]
  A --> D[Durable results and owner gates]
```

## 安全性とプレビューの状態

`0.7.0-alpha` 技術プレビューは、単一の Ubuntu/Debian Linux ホスト、ループバック優先のアクセス、Codex を中心としたセットアップをサポートします。ネイティブエージェントは強力なコマンドを実行できます。worktree はセキュリティサンドボックスではありません。評価前に[制限事項](limitations.md)を確認してください。

公開の `ghcr.io/iunknown404i/threadcells-release-bundle` OCI パッケージには、検証済みのリリースアーカイブと証跡が含まれます。これは配布成果物であり、Docker イメージやサポート対象のコンテナデプロイモードではありません。[リリースプロセス](release-process.md)を参照してください。

## FAQ

**セットアップ中にサービスが外部に公開されますか？** いいえ。初回起動時に依存関係をダウンロードし、選択したバージョンをビルドして検証します。サーバーは `127.0.0.1` だけで接続を受け付けます。

**`threadcells doctor` はマシンを変更しますか？** いいえ。サポート対象のローカル前提条件が存在するかどうかを報告するだけです。

**UI にリモートアクセスできますか？** はい。ThreadCells をループバック専用のままにできます。ときどきのアクセスには SSH トンネルを使うか、アクセス境界についてホスト所有者が明示的に承認した後で、認証済み Caddy/Authelia HTTPS プロキシを使います。生の ThreadCells ポートを公衆インターネットへ公開してはいけません。[リモートアクセス](remote-access.md)を参照してください。

**Web UI をアプリとしてインストールできますか？** はい。プロダクション UI には基本的な PWA マニフェストと控えめな service worker が含まれます。ネットワークに依存し続け、運用 API、認可、端末、ワークフロー、Statistics をキャッシュしません。

**配布前に何をレビューすべきですか？** 候補マニフェスト、チェックサム、SBOM、依存関係レビュー、ブランディングの来歴、セキュリティポリシー、リリース証跡は、公開承認ではなくレビュー入力として扱ってください。

## Issue と貢献

質問、初期アイデア、コミュニティのセットアップには [GitHub Discussions](https://github.com/IUnknown404I/threadcells/discussions) を使ってください。確認済みで実行可能な公開プロジェクト作業には、整理された [GitHub Issues](https://github.com/IUnknown404I/threadcells/issues) バックログを使います。迅速な経路は [CONTRIBUTING.md](../../CONTRIBUTING.md)、適格性とトリアージは[正規の Issue ポリシー](issues.md)、脆弱性の非公開報告は [SECURITY.md](../../SECURITY.md)を読んでください。

## メンテナー

ThreadCells は [Subaev Ruslan](https://github.com/IUnknown404I) が作成・保守しており、ThreadCells コミュニティからの貢献を受けています。

## 来歴

ThreadCells は AWS Labs CLI Agent Orchestrator の独立した非公式 downstream です。Amazon Web Services の後援または支持を受けていません。オリジナルの上流プロジェクトは Apache License 2.0 でライセンスされています。[NOTICE](../../NOTICE)、[来歴](provenance.md)、[上流からの変更](../CHANGES_FROM_UPSTREAM.md)を参照してください。
