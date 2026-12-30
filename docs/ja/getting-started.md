---
slug: getting-started
source: QUICK_SETUP.md
source_sha256: sha256:a2268fd6a06529d2c90103ddb4c7cc668b44f484aa3bd6b956fed06788976770
---
# ThreadCells クイックスタート

信頼できる Ubuntu または Debian サーバーで一般ユーザーのアカウントを使います。Python 3.11 以降、Git、tmux、[uv](https://docs.astral.sh/uv/getting-started/installation/)、[npm を含む Node.js 24](https://nodejs.org/en/download) をインストールしてください。プロバイダーへのログイン前にコンソールを確認できます。

## リポジトリを複製して起動する

```bash
git clone https://github.com/IUnknown404I/threadcells.git
cd threadcells
python3 scripts/quickstart.py --check
python3 scripts/quickstart.py
```

チェックは不足しているツールとポートの使用状況を確認するだけで、インストールは行いません。最後のコマンドで依存関係を取得し、現在のコミットから UI と Python パッケージをビルドします。ファイルを検証して `.threadcells` にインストールした後、サーバーがフォアグラウンドで起動します。システムサービスやファイアウォールの設定は変わりません。

起動前に、同じデータディレクトリを使う別の ThreadCells サーバーを停止してください。 インストールだけで終了する場合は `--install-only`、別のローカルポートを使う場合は `--port 19889` を追加します。手動ビルドと問題の解決方法については[インストール手順](docs/INSTALLATION.md)を参照してください。

## コンソールを開く

サーバー上で `http://127.0.0.1:9889` を開きます。ノートパソコンから利用する場合は `user@server` を実際の SSH 接続先に置き換えてください。次のトンネルを開いたまま、ブラウザーで同じアドレスにアクセスします。

```bash
ssh -N -L 127.0.0.1:9889:127.0.0.1:9889 user@server
```

別のターミナルでサーバーを確認します。正常なら HTTP 200 が返ります。

```bash
curl -fsS http://127.0.0.1:9889/health
```

コンソール全体を保護するログイン画面はありません。待ち受け先はループバックに限定してください。他の接続方法については[リモートアクセス](docs/REMOTE_ACCESS.md)を参照してください。

## エージェントを起動して作業を再開する

同じユーザーアカウントで[プロバイダー CLI](docs/PROVIDERS.md) をインストールしてログインします。[最初のエージェント](docs/FIRST_AGENT.md)の手順を終えたら、[サンプルプロジェクト](examples/threadcells-starter/README.md)で委任を試してください。

`Ctrl-C` でサーバーを停止します。`python3 scripts/quickstart.py` を再実行すると、インストール済みのバージョンが起動します。「エージェント」で tmux 内の稼働中のターミナルを確認してください。データベースと履歴は既定でリポジトリの外に保存されます。[アップグレード](docs/UPGRADING.md)の前にバックアップを取ってください。
