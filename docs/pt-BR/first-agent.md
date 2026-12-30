---
slug: first-agent
source: docs/FIRST_AGENT.md
source_sha256: sha256:3d1afa010d5f605055ec618882889b3a803fe875c672d637d53234c821fcd602
---
# Seu primeiro projeto e agente

Peça a um agente que edite um README de exemplo e confira a alteração. Deixe o servidor em execução após o [início rápido](../QUICK_SETUP.md). Instale a [CLI do provedor](PROVIDERS.md) e faça login com a conta que executa o ThreadCells.

## 1. Crie um repositório de teste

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

## 2. Cadastre o projeto e inicie uma sessão

Abra `http://127.0.0.1:9889`. Se o servidor for remoto, estabeleça primeiro o [túnel SSH](REMOTE_ACCESS.md).

1. Em **Settings → General → Projects**, clique em **Register New Project**. Digite um nome, cole o caminho da etapa 1 e deixe desmarcada a opção de criar o diretório. Clique em **Register project**, confira o caminho e confirme.
2. Selecione **Home → Create Session**. Escolha um provedor disponível e um [perfil](PROFILES.md) compatível. Por exemplo, use `developer_terra_medium` se a sua conta do Codex der acesso ao modelo desse perfil.
3. Em **Project**, selecione o projeto de teste e confira o caminho. Clique em **Create Session** uma vez para iniciar o terminal. Você enviará a tarefa na próxima etapa.

## 3. Envie a tarefa

Em **Agents → Sessions**, expanda a nova sessão. Localize **Isolated managed workspace** no cartão do agente e guarde o caminho para a revisão. Clique em **Open Workflow Composer**, cole o pedido abaixo e clique em **Send task**.

```text
Add a two-line Usage section to README.md. Change only that file.
Leave the change uncommitted. Do not push or deploy.
Run git diff --check and report the working directory and result.
```

Acompanhe a resposta no terminal. Se o agente não iniciar, verifique **Settings → Providers** e a [capacidade disponível](RESOURCE_MODEL.md). Se a tarefa permanecer na fila, consulte [Solução de problemas](TROUBLESHOOTING.md).

## 4. Confira o resultado

Abra **History** no cartão do agente e selecione a aba **History**. Clique em **Show details** para ver a tarefa e o resultado salvo, se houver. Antes de excluir a sessão, compare o relatório com os arquivos.

Substitua o caminho de exemplo pelo caminho da árvore de trabalho do agente da etapa 3. Execute os comandos no servidor. O repositório original da etapa 1 pode continuar sem alterações.

```bash
workspace="/replace/with/the/agent/worktree"
git -C "$workspace" status --short
git -C "$workspace" diff HEAD -- README.md
```

Apenas `README.md` deve ter mudado. Revise as diferenças antes de aceitar as alterações. Como segundo exercício, tente [delegar uma tarefa](WORKFLOWS_AND_RESULTS.md) e compare as [árvores de trabalho gerenciadas](PROJECTS_AND_WORKTREES.md).
