---
slug: first-agent
source: docs/FIRST_AGENT.md
source_sha256: sha256:927e8084f77cdf41254c101db74cdcc0fa78dc06adac91b4e1891a9f6d5cf338
---
# 最初のプロジェクトとエージェント

[クイックセットアップ](getting-started.md)の後は ThreadCells を起動したまま[プロバイダーを接続](providers.md)します。開発担当にサンプルの README の編集を依頼し、レビュー担当に差分を確認してもらいます。プロバイダーの利用料がかかる場合があります。

[リリースノート](https://github.com/IUnknown404I/threadcells/releases/tag/v1.2.2-beta) · 最初のタスク · [PDF English](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/threadcells-start-en.pdf) · [PDF Русский](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/threadcells-start-ru.pdf)

## 練習用リポジトリを作る

ThreadCells を実行している PC で別のターミナルを開きます。お使いの OS に対応するコマンドだけを実行し、最後の行の絶対パスを控えてください。作成者名とメールアドレスはこのサンプルのコミットだけに使います。

**Windows (PowerShell)**

```powershell
& {
  $project = Join-Path $env:USERPROFILE ("threadcells-first-" + [guid]::NewGuid().ToString("N"))
  git init -q $project
  if ($LASTEXITCODE) { throw "git init failed" }
  $readme = Join-Path $project "README.md"
  Set-Content -LiteralPath $readme -Value "# First project" -Encoding Ascii -ErrorAction Stop
  git -C $project add README.md
  if ($LASTEXITCODE) { throw "git add failed" }
  git -C $project -c user.name=Demo -c user.email=demo@example.invalid commit -qm "First project"
  if ($LASTEXITCODE) { throw "git commit failed" }
  $project
}
```

**Linux (Bash)**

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

## 役割とモデルを選ぶ

編集には `developer`、その後の確認には `reviewer` を使います。アカウントで利用できるモデルを選択してください。DeepSeek では一覧から選びます。DeepSeek のエージェントはシェルコマンドを実行できないため、Git での確認は自分で行います。

`supervisor` でセッションを作成するときに、**委任タスクのプロバイダー** で役割ごとにプロバイダーとモデルを選びます。変更しなければ開発担当とレビュー担当は監督役の設定を引き継ぎ、タスクを割り当てられると起動します。

信頼できるリポジトリだけを登録してください。Codex はリポジトリの設定を読み込み、フックを実行できます。Windows で `approval_policy = "never"` を使う場合、ThreadCells が自動承認するのは、付属のローカル MCP サーバーのうち、エージェントの役割に応じた一部のツール呼び出しだけです。

## プロジェクトを登録してセッションを開始する

`http://127.0.0.1:9889` を開きます。リモートサーバーの場合は先に [SSH トンネル](remote-access.md)を確立します。

1. **Settings → Projects** で **Register New Project** を選択します。名前を入力し、パスを貼り付け、ディレクトリ作成のチェック欄は空のままにします。**Register project** を押し、パスを確認して登録します。
2. **Home → Create Session** を選びます。利用できるプロバイダーと対応する[プロファイル](profiles.md)を選択します。
3. **Project** で練習用のプロジェクトを選び、パスを確認します。**Create Session** を一度押すとターミナルが起動します。タスクは次の手順で送ります。

## タスクを送る

**Agents → Sessions** で新しいセッションが折りたたまれていたら展開します。エージェントのカードで **Task** を押し、以下の依頼文を貼り付けて **Send task** を押します。

```text
Add a two-line Usage section to README.md. Change only that file.
Leave the change uncommitted. Do not push or deploy.
Report what you changed. I will run the Git checks myself.
```

ターミナルで回答を確認します。起動できない場合は **Settings → Providers** と[利用可能な容量](resource-model.md)を確認してください。タスクが待機したままなら[トラブルシューティング](troubleshooting.md)を参照してください。

## 結果を確かめる

エージェントのカードから **History** を開き、**History** タブに切り替えます。**Show details** でタスクと、保存されていればその結果を確認します。セッションを削除する前に報告と実際のファイルを照合してください。

エージェントのカードに戻り、**Isolated managed workspace** の横にある **Copy workspace path** を押します。PowerShell では入力を求められたらパスを貼り付けます。Bash では実行前に例のパスを置き換えます。元のリポジトリには変更が表示されないことがあります。

**Windows (PowerShell)**

```powershell
& {
  $workspace = Read-Host "Workspace path"
  git -C $workspace status --short
  git -C $workspace diff --check
  git -C $workspace diff HEAD -- README.md
}
```

**Linux (Bash)**

```bash
workspace="/replace/with/the/agent/worktree"
git -C "$workspace" status --short
git -C "$workspace" diff --check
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
