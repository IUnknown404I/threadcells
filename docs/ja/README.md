[English](../../README.md) · [Русский](../ru/README.md) · [简体中文](../zh-CN/README.md) · [Español](../es/README.md) · [Português (Brasil)](../pt-BR/README.md) · [Deutsch](../de/README.md) · **日本語**

# ThreadCells

![ThreadCells](../assets/threadcells-logo-horizontal.png)

**コーディングエージェントを、端末の寄せ集めではなく、一つのシステムとして動かす**

Windows PC（x64 プレビュー版）、Linux PC、Linux サーバーでコーディングエージェントを実行できます。プロジェクトごとに端末、依頼、レビュー結果をまとめて確認できます。判断が必要なときはセッションを開き、質問を読んで回答します。

**[Web サイト](https://iunknown404i.github.io/threadcells/ja/)** ·
**[ドキュメント](https://iunknown404i.github.io/threadcells/ja/docs/)** ·
**[GitHub](https://github.com/IUnknown404I/threadcells)** ·
**[クイックセットアップ](getting-started.md)**

**v1.2.3-beta** · **[Windows 11 x64 版をダウンロード](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/ThreadCells-1.2.3-beta-windows-x64-preview-setup.exe)** · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/ThreadCells-1.2.3-beta-windows-x64-preview-setup.exe.sha256) · [Linux アーカイブ](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/threadcells-1.2.3b0-local.tar.gz) · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/threadcells-1.2.3b0-local.tar.gz.sha256)

[リリースノート](https://github.com/IUnknown404I/threadcells/releases/tag/v1.2.3-beta) · 最初のタスク · [PDF English](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/threadcells-start-en.pdf) · [PDF Русский](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/threadcells-start-ru.pdf)

プレビュー版に電子署名はありません。実行前にチェックサムを確認してください。 セットアップ用のエージェントとスクリプト向け · [downloads.json](../../downloads.json)

![セッションと判断待ちの作業](../../launch-media/output/screenshots/threadcells-home.png)

動画では実際の画面にサンプルデータを表示しています。 [履歴からレビュー結果を転送する](../../launch-media/output/demo/threadcells-demo.mp4) · [スマートフォンからメッセージを送る](../../launch-media/output/demo/threadcells-inbox.mp4)

## コンソールを起動する

**[Windows での ThreadCells のインストール](installation.md)**

Git for Windows をインストールし、インストーラーとチェックサムファイルを同じフォルダーに保存します。 `Get-FileHash` の SHA-256 値と `.sha256` ファイルの最初の値を比較します。一致しない場合は中止します。

確認後、普段の Windows アカウントでインストーラーを実行します。言語とローカルドライブ上の空フォルダーを選び、スタートメニューから ThreadCells を開きます。Python と ConPTY が同梱されており、コンソールの起動に WSL、Docker、Node.js は不要です。

![Windows での ThreadCells のインストール](../assets/windows-installer.png)

スタートメニューから起動できます。再度起動すると同じウィンドウが前面に戻ります。WebView2 とネイティブ端末を使用します。 通知領域に最小化するとタスクは継続します。アイコンからサーバーの再起動やアプリの終了ができます。 「設定 → バージョン情報」で現在のバージョンを確認できます。更新があると GitHub へのリンクが表示されます。インストールの時期は自分で選べます。

リポジトリのルートでエージェントが `python scripts/download_release.py windows` または `python3 scripts/download_release.py linux` を実行できます。スクリプトは SHA-256 を検証し、ファイルを保存してパスを JSON で出力します。インストーラーは起動しません。

**Settings → [プロバイダー](providers.md)**. 対応するサブスクリプションでは公式 CLI からログインします。CLI なしの場合は Model API でクラウドのモデル ID と別料金の API キーを指定するか、Ollama、LM Studio、ツール対応のローカル Chat Completions サーバーに接続します。ベース URL の例は `http://127.0.0.1:11434/v1` です。確認時にプロジェクトファイルは送信しません。起動時に役割ごとにモデルを選びます。

タスクを委任するには、監督役のセッションを作成します。**委任タスクのプロバイダー** で監督役と同じプロバイダーとモデルを使うか、開発担当とレビュー担当に別々の設定を選べます。

![プロバイダーの接続](../assets/provider-connections.png)

**Linux · Ubuntu / Debian**

Ubuntu または Debian に Git、Python 3.11 以上、uv、npm 付き Node.js 24、tmux をインストールします。一般ユーザーとしてプロジェクトを置くディレクトリに移動し、次のコマンドを実行します。

```bash
git clone --branch v1.2.3-beta https://github.com/IUnknown404I/threadcells.git &&
cd threadcells &&
python3 scripts/quickstart.py --check &&
python3 scripts/quickstart.py
```

ターミナルを開いたまま `http://127.0.0.1:9889` にアクセスします。リモートサーバーの場合は先に[クイックセットアップ](getting-started.md)の手順で SSH トンネルを設定します。次に[エージェントに作業を依頼し、差分を別のエージェントに送ってレビューを受けます](first-agent.md)。

<details>
<summary>履歴からレビュー結果を転送する · スマートフォンからメッセージを送る</summary>

![履歴からレビュー結果を転送する](../../launch-media/output/demo/threadcells-history.gif)

![スマートフォンからメッセージを送る](../../launch-media/output/demo/threadcells-inbox.gif)

</details>

## ThreadCells を使う理由

- スーパーバイザーに作業を依頼します。複数のエージェントに作業を割り振り、レビュアーに変更の確認を依頼できます。
- tmux 端末で進捗を確認します。Inbox でメッセージの配信を確認し、History でタスクや端末 ID を使って保存済みのレビューを探せます。
- プロバイダーの実行、作業コンテキスト、負荷の高い処理に個別の上限を設定できます。削除対象のファイルは事前に Housekeeping で確認できます。
- 主なタスクが完了したとき、失敗したとき、または判断が必要になったときに Telegram で通知を受け取れます。

| タスクとレビュー結果 | クリーンアップのプレビュー |
| --- | --- |
| ![サンプルの決済フォームを調べる監督役、開発者、レビュアー](../../launch-media/output/screenshots/threadcells-session-workflow.png) | ![サンプル環境でのクリーンアップ設定と保護対象](../../launch-media/output/screenshots/threadcells-housekeeping.png) |

[ボットと送信先を設定する前の Telegram 画面](../../launch-media/output/screenshots/threadcells-telegram.png)

[ThreadCells とは？](overview.md)、[クイックセットアップ](getting-started.md)、[最初のプロジェクトとエージェント](first-agent.md)から始めてください。公開ガイド全体では、[インストール](installation.md)、[基本概念](concepts.md)、[Telegram 通知](telegram-notifications.md)、[リモートアクセス](remote-access.md)、[セキュリティ](../../SECURITY.md)、[運用](operations.md)を扱います。コンソールの **Docs**（`/docs`）で、インストールしたバージョンのガイドを読めます。

[公開 Web サイトのソース](../../website/README.md)は GitHub Pages またはその他の静的ホスティング向けの静的ファイルをビルドします。プロバイダーとプロファイルの設定は `/settings/providers` と `/settings/profiles` にあり、クリーンアップ計画は `/settings/housekeeping` にあります。

意図的に小さく始めるには、[安全なスターター例](../../examples/threadcells-starter/README.md)を使ってください。スーパーバイザー、開発者、レビュアーに限定したドキュメント作業を与え、エージェントに認証情報の取り扱い、公開、サービス変更を求めません。

```mermaid
flowchart LR
  B[Browser] --> T[ThreadCells server]
  T --> M[ConPTY on Windows or tmux on Linux]
  M --> A[CLI and API agents]
  A --> W[Managed worktrees]
  T --> S[SQLite state]
  T --> R[Provider / Work / Heavy admission]
  A --> D[Durable results and owner gates]
```

## 安全性とプレビューの状態

コンソールの接続先はループバックに限定してください。エージェントはユーザーの権限でコマンドを実行できます。Git のワークツリーでは OS から隔離できません。開始前に[制限事項](limitations.md)をご確認ください。

公開の `ghcr.io/iunknown404i/threadcells-release-bundle` OCI パッケージには、検証済みのリリースアーカイブと証跡が含まれます。これは配布成果物であり、Docker イメージやサポート対象のコンテナデプロイモードではありません。[リリースプロセス](release-process.md)を参照してください。

## FAQ

**セットアップ中にサービスが外部に公開されますか？** いいえ。初回起動時に依存関係をダウンロードし、選択したバージョンをビルドして検証します。サーバーは `127.0.0.1` だけで接続を受け付けます。

**環境を確認するには？** Windows では **設定 → プロバイダー** から使用する接続を確認します。Linux ではクイックスタート後、プロジェクトディレクトリで `.threadcells/venv/bin/threadcells doctor` を実行し、Python とローカルコマンドを確認します。

**UI にリモートアクセスできますか？** はい。ThreadCells をループバック専用のままにできます。ときどきのアクセスには SSH トンネルを使うか、アクセス境界についてホスト所有者が明示的に承認した後で、認証済み Caddy/Authelia HTTPS プロキシを使います。生の ThreadCells ポートを公衆インターネットへ公開してはいけません。[リモートアクセス](remote-access.md)を参照してください。

**Web UI をアプリとしてインストールできますか？** はい。プロダクション UI には基本的な PWA マニフェストと控えめな service worker が含まれます。ネットワークに依存し続け、運用 API、認可、端末、ワークフロー、Statistics をキャッシュしません。

**配布前に何をレビューすべきですか？** 候補マニフェスト、チェックサム、SBOM、依存関係レビュー、ブランディングの来歴、セキュリティポリシー、リリース証跡は、公開承認ではなくレビュー入力として扱ってください。

## Issue と貢献

質問、初期アイデア、コミュニティのセットアップには [GitHub Discussions](https://github.com/IUnknown404I/threadcells/discussions) を使ってください。確認済みで実行可能な公開プロジェクト作業には、整理された [GitHub Issues](https://github.com/IUnknown404I/threadcells/issues) バックログを使います。迅速な経路は [コントリビューションガイド](contributing.md)、適格性とトリアージは[正規の Issue ポリシー](issues.md)、脆弱性の非公開報告は [SECURITY.md](../../SECURITY.md)を読んでください。

## メンテナー

ThreadCells は [Subaev Ruslan](https://github.com/IUnknown404I) が作成・保守しており、ThreadCells コミュニティからの貢献を受けています。

## 来歴

ThreadCells は AWS Labs CLI Agent Orchestrator の独立した非公式 downstream です。Amazon Web Services の後援または支持を受けていません。オリジナルの上流プロジェクトは Apache License 2.0 でライセンスされています。[NOTICE](../../NOTICE)、[来歴](provenance.md)、[上流からの変更](../CHANGES_FROM_UPSTREAM.md)を参照してください。
