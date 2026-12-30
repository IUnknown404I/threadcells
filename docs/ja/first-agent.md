---
slug: first-agent
source: docs/FIRST_AGENT.md
source_sha256: sha256:a7a3cfd2096f3621be520c79ebdeb158984162f3a09a5a93d03f3e0350bd63c3
---
# 最初のプロジェクトとエージェント

エージェントにサンプルの README を編集してもらい、変更を自分で確認します。[クイックスタート](getting-started.md)の後もサーバーは起動したままにしてください。ThreadCells を実行するユーザーで[プロバイダー CLI](providers.md) をインストールし、ログインします。

## 練習用リポジトリを作る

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

## プロジェクトを登録してセッションを開始する

`http://127.0.0.1:9889` を開きます。リモートサーバーの場合は先に [SSH トンネル](remote-access.md)を確立します。

1. **Settings → General → Projects** で **Register New Project** を選択します。名前を入力し、パスを貼り付け、ディレクトリ作成のチェック欄は空のままにします。**Register project** を押し、パスを確認して登録します。
2. **Home → Create Session** を選びます。利用できるプロバイダーと対応する[プロファイル](profiles.md)を選択します。例えば、使用するモデルが Codex アカウントで利用できる場合は `developer_terra_medium` を選べます。
3. **Project** で練習用のプロジェクトを選び、パスを確認します。**Create Session** を一度押すとターミナルが起動します。タスクは次の手順で送ります。

## タスクを送る

**Agents → Sessions** で新しいセッションが折りたたまれていたら展開します。エージェントのカードで **Open Workflow Composer** を押し、以下の依頼文を貼り付けて **Send task** を押します。

```text
Add a two-line Usage section to README.md. Change only that file.
Leave the change uncommitted. Do not push or deploy.
Run git diff --check and report the working directory and result.
```

ターミナルで回答を確認します。起動できない場合は **Settings → Providers** と[利用可能な容量](resource-model.md)を確認してください。タスクが待機したままなら[トラブルシューティング](troubleshooting.md)を参照してください。

## 結果を確かめる

エージェントのカードから **History** を開き、**History** タブに切り替えます。**Show details** でタスクと、保存されていればその結果を確認します。セッションを削除する前に報告と実際のファイルを照合してください。

エージェントのカードに戻り、**Isolated managed workspace** の横にある **Copy workspace path** を押します。例のパスをコピーしたパスに置き換え、サーバーで次のコマンドを実行します。元のリポジトリには変更が表示されないことがあります。

```bash
workspace="/replace/with/the/agent/worktree"
git -C "$workspace" status --short
git -C "$workspace" diff HEAD -- README.md
```

変更されたファイルが `README.md` だけであることを確かめます。変更を取り込む前に、正しい[管理対象の作業ツリー](projects-and-worktrees.md)を確認しているか確かめてください。

## 別のエージェントに差分を送ってレビューを受ける

1. 同じ実行中のセッションで **Add Agent** を選びます。練習用プロジェクト、利用可能なプロバイダー、対応するプロファイルを選び、**Add** を押して 2 つ目のターミナルの準備ができるまで待ちます。
2. 2 番目のエージェントのカードで **Inbox** を開き、ターミナル ID を確認します。次の依頼文を貼り付け、その下に確認済みの差分を追加します。エージェントごとに作業ツリーが異なる場合があります。
3. 非公開の情報を削除して **Send** を 1 回押します。**Delivered** はメッセージがターミナルに届いたことを示します。そのターミナルで回答を読み、差分と照らし合わせます。

```text
Review only the README.md diff pasted below. Check that it adds a two-line
Usage section. Report any issue in the terminal. Do not edit files,
run commands or delegate work.
```

ターミナルの通常の回答は結果として保存されないことがあります。完了したタスクのテキスト結果が保存されている場合は、エージェントまたはセッションの **History** を開きます。**History** タブの **Show details → Forward result** から、同じセッションで実行中の別のエージェントを選びます。**Inbox** で宛先を確認し、下書きを編集してから **Send** を押します。下書きのテキストだけが送信されます。

送信者はあなたです。書き込み権限は変わらず、子タスクも作成されません。親から子にタスクを委任して結果を追跡するには、[Assign と Handoff](workflows-and-results.md) の違いを確認してください。
