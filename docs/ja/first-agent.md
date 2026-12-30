---
slug: first-agent
source: docs/FIRST_AGENT.md
source_sha256: sha256:3d1afa010d5f605055ec618882889b3a803fe875c672d637d53234c821fcd602
---
# 最初のプロジェクトとエージェント

エージェントにサンプルの README を編集してもらい、変更を自分で確認します。[クイックスタート](../QUICK_SETUP.md)の後もサーバーは起動したままにしてください。ThreadCells を実行するユーザーで[プロバイダー CLI](PROVIDERS.md) をインストールし、ログインします。

## 1. 練習用リポジトリを作る

サーバーで別のターミナルを開き、次のコマンドを実行します。最後の行に表示される絶対パスを控えてください。作成者名とメールアドレスはこのサンプルのコミットだけに使います。

```bash
(
  set -e
  project=$(mktemp -d "$HOME/threadcells-first.XXXXXXXX")
  git init -q "$project"
  printf '# First project\n' > "$project/README.md"
  git -C "$project" add README.md
  git -C "$project" -c user.name=Demo -c user.email=demo@example.invalid commit -qm 'First project'
  printf '%s\n' "$project"
)
```

## 2. プロジェクトを登録してセッションを開始する

`http://127.0.0.1:9889` を開きます。リモートサーバーの場合は先に [SSH トンネル](REMOTE_ACCESS.md)を確立します。

1. **Settings → General → Projects** で **Register New Project** を選択します。名前を入力し、手順 1 のパスを貼り付け、ディレクトリ作成のチェック欄は空のままにします。**Register project** を押し、パスを確認して登録します。
2. **Home → Create Session** を選びます。利用できるプロバイダーと対応する[プロファイル](PROFILES.md)を選択します。例えば、使用するモデルが Codex アカウントで利用できる場合は `developer_terra_medium` を選べます。
3. **Project** で練習用のプロジェクトを選び、パスを確認します。**Create Session** を一度押すとターミナルが起動します。タスクは次の手順で送ります。

## 3. タスクを送る

**Agents → Sessions** で新しいセッションを展開します。エージェントのカードにある **Isolated managed workspace** のパスを確認用に控えます。**Open Workflow Composer** を押し、以下の依頼文を貼り付けて **Send task** を押します。

```text
Add a two-line Usage section to README.md. Change only that file.
Leave the change uncommitted. Do not push or deploy.
Run git diff --check and report the working directory and result.
```

ターミナルで回答を確認します。起動できない場合は **Settings → Providers** と[利用可能な容量](RESOURCE_MODEL.md)を確認してください。タスクが待機したままなら[トラブルシューティング](TROUBLESHOOTING.md)を参照してください。

## 4. 結果を確かめる

エージェントのカードから **History** を開き、**History** タブに切り替えます。**Show details** でタスクと、保存されていればその結果を確認します。セッションを削除する前に報告と実際のファイルを照合してください。

例のパスを手順 3 で控えたエージェントの作業ツリーのパスに置き換え、サーバーで次のコマンドを実行します。手順 1 の元のリポジトリには変更が表示されないことがあります。

```bash
workspace="/replace/with/the/agent/worktree"
git -C "$workspace" status --short
git -C "$workspace" diff HEAD -- README.md
```

変更されたファイルが `README.md` だけであることを確かめます。差分を見てから変更を取り込むか決めてください。次は[タスクの委任](WORKFLOWS_AND_RESULTS.md)を試し、[管理対象の作業ツリー](PROJECTS_AND_WORKTREES.md)を比較してみましょう。
