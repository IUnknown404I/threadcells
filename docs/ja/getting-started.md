---
slug: getting-started
source: QUICK_SETUP.md
source_sha256: sha256:9a19bc1b35bcbee5ee6ff28671d3e2cd52978755869478ab0fad8e1d3e346b09
---
# ThreadCells クイックスタート

[リリースノート](https://github.com/IUnknown404I/threadcells/releases/tag/v1.2.2-beta) · 最初のタスク · [PDF English](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/threadcells-start-en.pdf) · [PDF Русский](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/threadcells-start-ru.pdf)

## Windows x64 プレビュー版

**[Windows 11 x64 版をダウンロード](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/ThreadCells-1.2.2-beta-windows-x64-preview-setup.exe)** · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/ThreadCells-1.2.2-beta-windows-x64-preview-setup.exe.sha256)

プレビュー版に電子署名はありません。実行前にチェックサムを確認してください。 Git for Windows をインストールし、インストーラーとチェックサムファイルを同じフォルダーに保存します。

`Get-FileHash` の SHA-256 値と `.sha256` ファイルの最初の値を比較します。一致しない場合は中止します。

1. 確認後、普段の Windows アカウントでインストーラーを実行します。言語とローカルドライブ上の空フォルダーを選び、スタートメニューから ThreadCells を開きます。Python と ConPTY が同梱されており、コンソールの起動に WSL、Docker、Node.js は不要です。
2. **設定 → 一般 → プロジェクト** を開き、信頼できるリポジトリの絶対パス（例 `D:\Projects\Storefront`）を指定して登録します。
3. **設定 → プロバイダー** で Codex、Claude Code、DeepSeek Harness または DeepSeek API に[接続](providers.md)します。ここから Codex や Harness をインストールするには Node.js と npm が必要です。API に直接接続する場合は DeepSeek のキーだけで利用できます。
4. タスクを委任するには、監督役のセッションを作成します。**委任タスクのプロバイダー** で監督役と同じプロバイダーとモデルを使うか、開発担当とレビュー担当に別々の設定を選べます。
5. エージェントを起動し、履歴でタスクと結果を確認します。

では、Microsoft Edge WebView2 Runtime を使って専用ウィンドウが開きます。もう一度起動すると同じウィンドウが前面に表示されます。閉じるときに **トレイに格納** を選ぶとエージェントは動作を続けます。**ThreadCells を終了** を選ぶとサーバーと端末が停止します。選択内容は保存できます。

停止、再起動、終了の前にエージェント数と端末数を確認してください。完了を待つにはキャンセルします。履歴は保持されますが、未保存の変更は失われる場合があります。中断したタスクは自動的に再実行されず、復旧が必要な場合があります。

[Windows x64 プレビュー版](installation.md)

## Linux PC またはサーバー

信頼できる Ubuntu または Debian サーバーで一般ユーザーのアカウントを使います。Python 3.11 以降、Git、tmux、[uv](https://docs.astral.sh/uv/getting-started/installation/)、[npm を含む Node.js 24](https://nodejs.org/en/download) をインストールしてください。プロバイダーへのログイン前にコンソールを確認できます。

## リポジトリを複製して起動する

```bash
git clone --branch v1.2.2-beta https://github.com/IUnknown404I/threadcells.git &&
cd threadcells &&
python3 scripts/quickstart.py --check &&
python3 scripts/quickstart.py
```

チェックは不足しているツールとポートの使用状況を確認するだけで、インストールは行いません。最後のコマンドで依存関係を取得し、現在のコミットから UI と Python パッケージをビルドします。ファイルを検証して `.threadcells` にインストールした後、サーバーがフォアグラウンドで起動します。システムサービスやファイアウォールの設定は変わりません。

起動前に、同じデータディレクトリを使う別の ThreadCells サーバーを停止してください。 インストールだけで終了する場合は `--install-only`、別のローカルポートを使う場合は `--port 19889` を追加します。手動ビルドと問題の解決方法については[インストール手順](installation.md)を参照してください。

## コンソールを開く

サーバー上で `http://127.0.0.1:9889` を開きます。ノートパソコンから利用する場合は `user@server` を実際の SSH 接続先に置き換えてください。次のトンネルを開いたまま、ブラウザーで同じアドレスにアクセスします。

```bash
ssh -o ExitOnForwardFailure=yes -N -L 127.0.0.1:9889:127.0.0.1:9889 user@server
```

別のターミナルでサーバーを確認します。正常なら HTTP 200 が返ります。

```bash
curl -fsS http://127.0.0.1:9889/health
```

コンソール全体を保護するログイン画面はありません。待ち受け先はループバックに限定してください。他の接続方法については[リモートアクセス](remote-access.md)を参照してください。

## エージェントを起動して作業を再開する

設定 → プロジェクトでフォルダーを管理します。 設定用のパスワードは不要です。Windows に確認画面が出た場合は操作内容を確認してください。

**設定 → プロバイダー**で Codex や Claude Code などの CLI を[接続](providers.md)します。CLI を使わずにクラウドやローカルのモデルを利用する場合は Model API を選択します。混成チームでは役割ごとにプロバイダーを指定できます。[最初のプロジェクトとエージェント](first-agent.md)では、練習用の README の編集を依頼し、差分を別のエージェントに送ってレビューを受けます。[委任の例](../../examples/threadcells-starter/README.md)ではスーパーバイザーが作業を割り当てます。

`Ctrl-C` でサーバーを停止します。`python3 scripts/quickstart.py` を再実行すると、インストール済みのバージョンが起動します。「エージェント」で tmux 内の稼働中のターミナルを確認してください。データベースと履歴は既定でリポジトリの外に保存されます。[アップグレード](upgrading.md)の前にバックアップを取ってください。
