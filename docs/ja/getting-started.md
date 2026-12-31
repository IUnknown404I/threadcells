---
slug: getting-started
source: QUICK_SETUP.md
source_sha256: sha256:a30531c4b8da8041f7dae6a2cc02c82e4c88afd68b2defbe0618f4ed18fd0896
---
# ThreadCells クイックスタート

## Windows x64 プレビュー版

**[Windows 11 x64 版をダウンロード](https://github.com/IUnknown404I/threadcells/releases/download/v1.1.0-beta/ThreadCells-1.1.0-beta-windows-x64-preview-setup.exe)** · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.1.0-beta/ThreadCells-1.1.0-beta-windows-x64-preview-setup.exe.sha256)

プレビュー版に電子署名はありません。実行前にチェックサムを確認してください。 Git for Windows をインストールし、インストーラーとチェックサムファイルを同じフォルダーに保存します。

`Get-FileHash` の SHA-256 値と `.sha256` ファイルの最初の値を比較します。一致しない場合は中止します。

1. 確認後、普段の Windows アカウントでインストーラーを実行します。言語とローカルドライブ上の空フォルダーを選び、スタートメニューから ThreadCells を開きます。Python と ConPTY が同梱されており、コンソールの起動に WSL、Docker、Node.js は不要です。
2. `http://127.0.0.1:9889` の **設定 → 一般 → プロジェクト** を開き、信頼できるリポジトリの絶対パス（例 `D:\Projects\Storefront`）を指定して登録します。
3. **設定 → プロバイダー** で Codex、Claude Code、DeepSeek Harness または DeepSeek API に[接続](providers.md)します。ここから Codex や Harness をインストールするには Node.js と npm が必要です。API に直接接続する場合は DeepSeek のキーだけで利用できます。
4. `code_supervisor` でセッションを作成するときに、**委任タスクのプロバイダー** で役割ごとにプロバイダーとモデルを選びます。変更しなければ開発担当とレビュー担当は監督役の設定を引き継ぎ、タスクを割り当てられると起動します。
5. エージェントを起動します。ブラウザーを閉じてもエージェントは動作します

[Windows x64 プレビュー版](installation.md)

## Linux PC またはサーバー

信頼できる Ubuntu または Debian サーバーで一般ユーザーのアカウントを使います。Python 3.11 以降、Git、tmux、[uv](https://docs.astral.sh/uv/getting-started/installation/)、[npm を含む Node.js 24](https://nodejs.org/en/download) をインストールしてください。プロバイダーへのログイン前にコンソールを確認できます。

## リポジトリを複製して起動する

```bash
git clone --branch v1.1.0-beta https://github.com/IUnknown404I/threadcells.git &&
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

サーバーでログインやキーの変更を行う前にオペレーター権限を解除します。オペレーターが設定されていない場合、Windows アプリは確認画面を表示します。

「設定」→「プロバイダー」で Codex、Claude Code、DeepSeek Harness、DeepSeek API を[接続](providers.md)します。混成チームでは、監督、開発、レビューの役割ごとにプロバイダーを選べます。API を直接利用する場合は DeepSeek のキーだけで接続できます。[最初のプロジェクトとエージェント](first-agent.md)では、練習用の README の編集を依頼し、差分を別のエージェントに送ってレビューを受けます。[委任の例](../../examples/threadcells-starter/README.md)ではスーパーバイザーが作業を割り当てます。

`Ctrl-C` でサーバーを停止します。`python3 scripts/quickstart.py` を再実行すると、インストール済みのバージョンが起動します。「エージェント」で tmux 内の稼働中のターミナルを確認してください。データベースと履歴は既定でリポジトリの外に保存されます。[アップグレード](upgrading.md)の前にバックアップを取ってください。
