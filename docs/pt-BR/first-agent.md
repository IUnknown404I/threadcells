---
slug: first-agent
source: docs/FIRST_AGENT.md
source_sha256: sha256:a7a3cfd2096f3621be520c79ebdeb158984162f3a09a5a93d03f3e0350bd63c3
---
# Seu primeiro projeto e agente

Peça a um agente que edite um README de exemplo e confira a alteração. Deixe o servidor em execução após o [início rápido](getting-started.md). Instale a [CLI do provedor](providers.md) e faça login com a conta que executa o ThreadCells.

## Crie um repositório de teste

Execute os comandos abaixo em outro terminal do servidor. Guarde o caminho absoluto que aparece na última linha. O nome e o e-mail do autor valem apenas para este commit de exemplo.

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

## Cadastre o projeto e inicie uma sessão

Abra `http://127.0.0.1:9889`. Se o servidor for remoto, estabeleça primeiro o [túnel SSH](remote-access.md).

1. Em **Settings → General → Projects**, clique em **Register New Project**. Digite um nome, cole o caminho e deixe desmarcada a opção de criar o diretório. Clique em **Register project**, confira o caminho e confirme.
2. Selecione **Home → Create Session**. Escolha um provedor disponível e um [perfil](profiles.md) compatível. Por exemplo, use `developer_terra_medium` se a sua conta do Codex der acesso ao modelo desse perfil.
3. Em **Project**, selecione o projeto de teste e confira o caminho. Clique em **Create Session** uma vez para iniciar o terminal. Você enviará a tarefa na próxima etapa.

## Envie a tarefa

Em **Agents → Sessions**, expanda a nova sessão se ela ainda estiver recolhida. No cartão do agente, clique em **Open Workflow Composer**, cole o pedido abaixo e clique em **Send task**.

```text
Add a two-line Usage section to README.md. Change only that file.
Leave the change uncommitted. Do not push or deploy.
Run git diff --check and report the working directory and result.
```

Acompanhe a resposta no terminal. Se o agente não iniciar, verifique **Settings → Providers** e a [capacidade disponível](resource-model.md). Se a tarefa permanecer na fila, consulte [Solução de problemas](troubleshooting.md).

## Confira o resultado

Abra **History** no cartão do agente e selecione a aba **History**. Clique em **Show details** para ver a tarefa e o resultado salvo, se houver. Antes de excluir a sessão, compare o relatório com os arquivos.

Volte ao cartão do agente e clique em **Copy workspace path** ao lado de **Isolated managed workspace**. Substitua o caminho de exemplo e execute os comandos no servidor. O repositório original pode continuar sem alterações.

```bash
workspace="/replace/with/the/agent/worktree"
git -C "$workspace" status --short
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
