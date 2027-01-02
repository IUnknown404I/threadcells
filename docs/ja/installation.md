---
slug: installation
source: docs/INSTALLATION.md
source_sha256: sha256:7de7b2084c2032ab480d63d69d0b47f620235ccbe860997f4000d7b9a883921b
---
# インストール

このガイドでは、サポート対象のローカルインストール手順と、ThreadCells が検証済み候補からインストールされる理由を説明します。コマンドだけが必要な場合は、[クイックセットアップ](getting-started.md)を使ってください。

## Windows x64 プレビュー版

**[Windows 11 x64 版をダウンロード](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/ThreadCells-1.2.3-beta-windows-x64-preview-setup.exe)** · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/ThreadCells-1.2.3-beta-windows-x64-preview-setup.exe.sha256)

プレビュー版に電子署名はありません。実行前にチェックサムを確認してください。 Git for Windows をインストールし、インストーラーとチェックサムファイルを同じフォルダーに保存します。

そのフォルダーで PowerShell を開き、以下の確認を実行します。エラーが出たら中止してください。チェックサムが一致しても発行元の身元までは確認できません。端末のセキュリティポリシーに従ってください。

```powershell
& {
  $file = "ThreadCells-1.2.3-beta-windows-x64-preview-setup.exe"
  $expected = ((Get-Content -LiteralPath "$file.sha256" -Raw -ErrorAction Stop).Trim() -split '\s+')[0]
  $actual = (Get-FileHash -LiteralPath $file -Algorithm SHA256 -ErrorAction Stop).Hash
  if ($expected -notmatch '^[a-f0-9]{64}$' -or $actual -ne $expected) { throw "SHA-256 mismatch" }
  "SHA-256 OK"
}
```

![Windows での ThreadCells のインストール](../assets/windows-installer.png)

1. 確認後、普段の Windows アカウントでインストーラーを実行します。言語とローカルドライブ上の空フォルダーを選び、スタートメニューから ThreadCells を開きます。Python と ConPTY が同梱されており、コンソールの起動に WSL、Docker、Node.js は不要です。
2. **設定 → 一般 → プロジェクト** を開き、信頼できるリポジトリの絶対パス（例 `D:\Projects\Storefront`）を指定して登録します。
3. **設定 → プロバイダー** で Codex、Claude Code、DeepSeek Harness または DeepSeek API に[接続](providers.md)します。ここから Codex や Harness をインストールするには Node.js と npm が必要です。API に直接接続する場合は DeepSeek のキーだけで利用できます。
4. タスクを委任するには、監督役のセッションを作成します。**委任タスクのプロバイダー** で監督役と同じプロバイダーとモデルを使うか、開発担当とレビュー担当に別々の設定を選べます。
5. エージェントを起動し、履歴でタスクと結果を確認します。

では、Microsoft Edge WebView2 Runtime を使って専用ウィンドウが開きます。もう一度起動すると同じウィンドウが前面に表示されます。閉じるときに **トレイに格納** を選ぶとエージェントは動作を続けます。**ThreadCells を終了** を選ぶとサーバーと端末が停止します。選択内容は保存できます。

歯車アイコンをクリックするか、トレイのアイコンを右クリックすると、サーバーの起動、停止、再起動ができます。コンソールをブラウザーで開くこともできます。アプリの設定では、閉じるときの動作、言語、通知、起動方法を変更できます。コンソールが開かないときは WebView2 Runtime を確認し、設定からログを開いてください。

### データと更新

- データ `%LOCALAPPDATA%\ThreadCells\State`
- 更新前にタスクを完了し、上記の手順で ThreadCells を終了して、データとプロジェクトをバックアップします。元のフォルダーに更新版をインストールします。
- `/PORTABLE` では `app` と同じ階層の `ThreadCellsData` にデータを保存します。ショートカットは作成されません。`app\ThreadCells.exe` で起動し、`app\ThreadCells.exe --stop` で停止します。ワークツリーは絶対パスのままです。
- 「設定 → バージョン情報」で現在のバージョンを確認できます。更新があると GitHub へのリンクが表示されます。インストールの時期は自分で選べます。
- インストール先の **Uninstall.exe** を実行します。既定ではデータを保持します。削除を選び確認すると、履歴、設定、未保存の変更を含む管理下の作業フォルダーを削除します。外部プロジェクトと別のバックアップは残ります。 サイレント削除ではデータを保持します (`/S`)
- VPN はプロバイダーごとに確認し、コンソールへのアクセスはローカルに限定してください
- ローカルディスクのフォルダーを選び、まずサンプルで動作を確認してください

## Linux PC またはサーバー

PC またはサーバーで Ubuntu か Debian を使い、一般ユーザーで操作します

## 前提条件

次をインストールまたは確認します。

- Python 3.11 以降 と `venv` サポート。
- Git。
- tmux。
- [npm を含む Node.js 24](https://nodejs.org/en/download) と `uv venv --relocatable` に対応する [uv](https://docs.astral.sh/uv/getting-started/installation/)。
- リリースおよびサービススクリプトで使われる一般的な POSIX ユーティリティ。
- エージェントを起動する前にプロバイダーを接続します。内蔵の DeepSeek API クライアントはキーだけで利用でき、CLI は不要です。

重要なコマンドを確認します。

```bash
python3 --version
git --version
tmux -V
uv --version
node --version
npm --version
```

ThreadCells は、CLI が存在しないアダプターを登録できます。これはインストール失敗ではありません。起動する予定のプロバイダーだけが準備済みであれば十分です。[Providers](providers.md)を参照してください。

## 状態の保存場所

デフォルトでは、運用状態は次の配下にあります。

```text
~/.aws/cli-agent-orchestrator/
```

この歴史的なディレクトリ名は互換性のため残されています。SQLite データベース、ログ、管理済み worktree、エージェントコンテキスト、添付ファイル、プロバイダー成果物、その他のランタイム状態が含まれる場合があります。別の絶対位置を選ぶには、最初の起動前に `CAO_HOME_DIR` を設定します。

インストール済みアプリケーションとそのランタイム状態は別物です。

- **candidate/install** には、バージョン付きコードと静的 Web アセットが含まれます。
- **state root** には、データベース、変更可能なオペレーターデータ、Telegram bot token など任意の制限的な ThreadCells 所有シークレットファイルが含まれます。
- プロバイダー CLI は独自の認証情報とロールアウト履歴を別の場所に保持する場合があります。

インストールを置き換える前に、変更可能な状態をバックアップしてください。ランタイム状態やプロバイダー認証情報をコミットしてはいけません。

## なぜローカル候補なのか？

候補は、単一の正確なソースリビジョンからビルドされたリリース形状のディレクトリです。そのマニフェストとチェックサムにより、インストールに触れる前に何が実行されるかを検証できます。ステージングと昇格では、以前の候補をロールバック用に保持することもできます。

この規律は変更中のチェックアウトから直接実行するより慎重ですが、Web UI、Python コード、ドキュメント、ビルド識別子が異なるリビジョンから密かに混在することを防ぎます。

## Linux 用アーカイブからインストールする

[Linux アーカイブ](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/threadcells-1.2.3b0-local.tar.gz) · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/threadcells-1.2.3b0-local.tar.gz.sha256)

両方のファイルを空のフォルダーに保存します。そこで Bash を開き、次の検証を実行します。エラーがあれば中止してください。検証に成功したらビルドを飛ばし、同じシェルでインストールのプレビューに進みます。

```bash
candidate="$PWD/threadcells-1.2.3b0-local" &&
sha256sum -c threadcells-1.2.3b0-local.tar.gz.sha256 &&
tar -xzf threadcells-1.2.3b0-local.tar.gz &&
python3 "$candidate/scripts/verify_local_candidate.py" --candidate "$candidate"
```

## 候補をビルドする

ローカルの変更がないリポジトリで実行します。`--fetch` は npm と uv によるビルド依存関係のダウンロードを許可します。両方のキャッシュがそろっていれば、このオプションを外してオフラインでビルドできます。インストール時には、バージョンを固定した Python 実行用パッケージをダウンロードする場合があります。

```bash
output="$PWD/threadcells-candidate/$(git rev-parse HEAD)"
python3 scripts/build_local_candidate.py --fetch --output "$output"
candidate=$(find "$output" -maxdepth 1 -type d -name 'threadcells-*-local' -print -quit)
python3 scripts/verify_local_candidate.py --candidate "$candidate"
```

期待される結果: 検証ツールがマニフェスト、チェックサム、パッケージ済みドキュメント、アプリケーションファイルを受け入れます。検証に失敗した候補をインストールしてはいけません。

## プレビューとインストール

ランタイムアカウントが実行できる絶対プレフィックスを選びます。以下のリポジトリローカルプレフィックスは評価に便利です。

```bash
"$candidate/scripts/install-threadcells.sh" --source "$candidate" --prefix "$PWD/.threadcells" --dry-run
"$candidate/scripts/install-threadcells.sh" --source "$candidate" --prefix "$PWD/.threadcells"
```

dry run は意図的に先に実行します。ソースと対象を確認してから、実際のインストールを実行してください。

## インストール済み CLI を検証する

```bash
"$PWD/.threadcells/venv/bin/threadcells" info
"$PWD/.threadcells/venv/bin/threadcells" doctor
```

`doctor` はローカルのツールを確認し、Codex CLI がない場合も報告します。その場合でもコンソールを開けます。サーバーの起動後に `providers list` を実行してください。

## ローカルで起動する

```bash
export PATH="$PWD/.threadcells/venv/bin:$PATH"
export THREADCELLS_MCP_SERVER_COMMAND="$PWD/.threadcells/venv/bin/threadcells-mcp-server"
threadcells-server --host 127.0.0.1 --port 9889
```

別のシェルで実行します。

```bash
curl -fsS http://127.0.0.1:9889/health
"$PWD/.threadcells/venv/bin/threadcells" providers list
```

`http://127.0.0.1:9889` を開きます。Settings → About を確認し、バージョンとリビジョンが検証した候補と一致することを確認してください。

手動インストールではフォアグラウンドのプロセスを実行したままにします。[デプロイ](deployment.md)では構成済みホストのバージョン切り替えを説明します。クイックスタートはシステムサービスをインストールしません。

## 初期の失敗

- **`python3 -m venv` が失敗する:** ディストリビューションの Python venv パッケージをインストールします。
- **`tmux` がない:** エージェントを起動する前にインストールします。端末の永続性はこれに依存します。
- **Web アセットのビルドに失敗する:** サポート対象の Node/npm ベースラインを使い、固定された依存関係をインストールして、候補を再ビルドします。
- **プロバイダーが CLI not installed と表示する:** ランタイムユーザー用にそのプロバイダーの正規コマンドをインストールするか、すでに準備済みのプロバイダーを選びます。
- **プロバイダーはインストール済みだが未認証:** ランタイムユーザーとしてプロバイダー自身のログインフローを完了し、その後で preflight を繰り返します。
- **ポート 9889 が使用中:** 競合するローカルプロセスを停止するか、別のループバックポートを選んで一貫して使用します。
- **別のマシンのブラウザーが接続できない:** これはループバックリスナーでは想定どおりです。[リモートアクセス](remote-access.md)を使ってください。

## 削除の境界

インストールプレフィックスを削除しても、運用状態、プロバイダー認証情報、Git リポジトリ、worktree、バックアップ、サービス定義は安全には削除されません。ThreadCells を停止し、検証済みバックアップを作成してから、それぞれのカテゴリを個別に特定してください。対象となるランタイム成果物には Housekeeping を使い、アンインストールの近道として state root を再帰的に削除してはいけません。

次に、[最初のプロジェクトとエージェント](first-agent.md)に従ってください。
