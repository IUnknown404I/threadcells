---
slug: first-agent
source: docs/FIRST_AGENT.md
source_sha256: sha256:927e8084f77cdf41254c101db74cdcc0fa78dc06adac91b4e1891a9f6d5cf338
---
# Seu primeiro projeto e agente

Após a [configuração rápida](getting-started.md), mantenha o ThreadCells em execução e [conecte um provedor](providers.md). Peça ao desenvolvedor que edite um README de exemplo e ao revisor que confira as alterações. O provedor pode cobrar pelas solicitações.

[Notas da versão](https://github.com/IUnknown404I/threadcells/releases/tag/v1.2.2-beta) · Primeira tarefa · [PDF English](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/threadcells-start-en.pdf) · [PDF Русский](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/threadcells-start-ru.pdf)

## Crie um repositório de teste

Abra outro terminal no computador que executa o ThreadCells. Execute apenas o bloco do seu sistema e guarde o caminho absoluto que aparece na última linha. O nome e o e-mail do autor valem apenas para este commit de exemplo.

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

## Escolha a função e o modelo

Use `developer` para editar o arquivo e `reviewer` para revisá-lo depois. Escolha um modelo disponível na sua conta. Na DeepSeek, selecione um modelo da lista. Os agentes da DeepSeek não executam comandos de shell, então você fará a verificação com Git.

Ao criar uma sessão com `supervisor`, escolha o provedor e o modelo de cada função em **Provedores para tarefas delegadas**. O desenvolvedor e o revisor herdam as opções do supervisor até você alterá-las. Eles são iniciados ao receber uma tarefa.

Cadastre apenas repositórios em que você confia. O Codex pode carregar as configurações deles e executar hooks. No Windows, com `approval_policy = "never"`, o ThreadCells só aprova automaticamente o uso de algumas ferramentas do servidor MCP local integrado, conforme a função do agente.

## Cadastre o projeto e inicie uma sessão

Abra `http://127.0.0.1:9889`. Se o servidor for remoto, estabeleça primeiro o [túnel SSH](remote-access.md).

1. Em **Settings → Projects**, clique em **Register New Project**. Digite um nome, cole o caminho e deixe desmarcada a opção de criar o diretório. Clique em **Register project**, confira o caminho e confirme.
2. Selecione **Home → Create Session**. Escolha um provedor disponível e um [perfil](profiles.md) compatível.
3. Em **Project**, selecione o projeto de teste e confira o caminho. Clique em **Create Session** uma vez para iniciar o terminal. Você enviará a tarefa na próxima etapa.

## Envie a tarefa

Em **Agents → Sessions**, expanda a nova sessão se ela ainda estiver recolhida. No cartão do agente, clique em **Task**, cole o pedido abaixo e clique em **Send task**.

```text
Add a two-line Usage section to README.md. Change only that file.
Leave the change uncommitted. Do not push or deploy.
Report what you changed. I will run the Git checks myself.
```

Acompanhe a resposta no terminal. Se o agente não iniciar, verifique **Settings → Providers** e a [capacidade disponível](resource-model.md). Se a tarefa permanecer na fila, consulte [Solução de problemas](troubleshooting.md).

## Confira o resultado

Abra **History** no cartão do agente e selecione a aba **History**. Clique em **Show details** para ver a tarefa e o resultado salvo, se houver. Antes de excluir a sessão, compare o relatório com os arquivos.

Volte ao cartão do agente e clique em **Copy workspace path** ao lado de **Isolated managed workspace**. No PowerShell, cole o caminho quando solicitado. No Bash, substitua o caminho de exemplo antes de executar os comandos. O repositório original pode continuar sem alterações.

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

Apenas `README.md` deve ter mudado. Antes de aceitar as alterações, confirme se você revisou a [árvore de trabalho gerenciada](projects-and-worktrees.md) correta.

## Envie as diferenças a outro agente para revisão

1. Na mesma sessão ativa, selecione **Add Agent**. Escolha o projeto de teste, um provedor disponível e um perfil compatível. Clique em **Add** e aguarde até que o segundo terminal esteja pronto.
2. Abra **Inbox** no cartão do segundo agente e confira o ID do terminal. Cole o pedido abaixo e acrescente as diferenças que acabou de conferir. O outro agente pode usar uma árvore de trabalho diferente.
3. Remova os dados privados e clique em **Send** uma única vez. **Delivered** indica que a mensagem chegou ao terminal. Leia a resposta nesse terminal e compare com as diferenças.

```text
Review only the README.md diff pasted below. Check that it adds a two-line
Usage section. Report any issue in the terminal. Do not edit files,
run commands or delegate work.
```

Uma resposta no terminal pode não ficar salva como resultado. Se a tarefa terminou com um resultado de texto salvo, abra **History** do agente ou da sessão. Na guia **History**, selecione **Show details → Forward result** e escolha outro agente em execução na mesma sessão. Confira o destinatário e edite o rascunho em **Inbox** antes de clicar em **Send**. Só o texto do rascunho será enviado.

A mensagem é enviada em seu nome. As permissões de escrita continuam iguais e nenhuma subtarefa é criada. Para delegar uma tarefa e acompanhar o resultado, compare [Assign e Handoff](workflows-and-results.md).
