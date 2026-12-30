---
slug: installation
source: docs/INSTALLATION.md
source_sha256: sha256:9862fd6564417fc837d5752bc6d83850dc5b14c06fa726bcd51bc6665f0c5d0d
---

# Instalação

Este guia explica o caminho de instalação local compatível e por que o ThreadCells é instalado a partir de um candidato verificado. Se você quer apenas os comandos, use a [configuração rápida](getting-started.md).

## Referência compatível

A prévia técnica atual oferece suporte a um único host Linux Ubuntu/Debian. O ThreadCells pressupõe uma conta de operador confiável e um checkout Git local. Outras distribuições Linux podem funcionar, mas não são a referência compatível; macOS e Windows podem acessar a Web UI remotamente, mas não são hosts ThreadCells compatíveis.

## Pré-requisitos

Instale ou verifique:

- Python 3.11 ou superior e suporte a `venv`;
- Git;
- tmux;
- [Node.js 24 com npm](https://nodejs.org/en/download) e [uv](https://docs.astral.sh/uv/getting-started/installation/) com suporte a `uv venv --relocatable`.
- utilitários POSIX comuns usados pelos scripts de lançamento e serviço;
- A CLI do provedor só é necessária para iniciar agentes. Faça login com a conta que executará o ThreadCells.

Verifique os comandos importantes:

```bash
python3 --version
git --version
tmux -V
uv --version
node --version
npm --version
```

O ThreadCells pode registrar adaptadores cujas CLIs não estejam presentes. Isso não é uma falha de instalação; somente os provedores que você pretende iniciar precisam estar prontos. Consulte [Provedores](providers.md).

## Onde o estado fica

Por padrão, o estado operacional fica em:

```text
~/.aws/cli-agent-orchestrator/
```

O nome histórico do diretório é mantido por compatibilidade. Ele pode conter o banco de dados SQLite, logs, worktrees gerenciados, contexto de agente, anexos, artefatos de provedor e outros estados de runtime. Defina `CAO_HOME_DIR` antes da primeira inicialização para escolher outro local absoluto.

O aplicativo instalado e seu estado de runtime são diferentes:

- o **candidato/instalação** contém código versionado e recursos Web estáticos;
- a **raiz de estado** contém o banco de dados, dados mutáveis do operador e arquivos secretos opcionais e restritos pertencentes ao ThreadCells, como o token de bot do Telegram;
- as CLIs de provedores podem manter suas próprias credenciais e histórico de implantação em outros locais.

Faça backup do estado mutável antes de substituir uma instalação. Nunca faça commit no Git do estado de runtime nem das credenciais de provedores.

## Por que usar um candidato local?

Um candidato é um diretório com formato de lançamento, compilado de uma revisão exata do código-fonte. Seu manifest e checksums permitem verificar o que será executado antes de modificar uma instalação. A preparação e a promoção podem preservar o candidato anterior para rollback.

Essa disciplina é mais deliberada que executar diretamente de um checkout que muda, mas impede que a Web UI, o código Python, a documentação e a identidade da compilação venham silenciosamente de revisões diferentes.

## Compile o candidato

Execute estes comandos em um repositório sem alterações locais. `--fetch` permite que npm e uv baixem as dependências de compilação. Omita a opção para compilar sem conexão se ambos os caches estiverem prontos. A instalação ainda poderá baixar pacotes Python nas versões definidas para execução.

```bash
output="$PWD/threadcells-candidate/$(git rev-parse HEAD)"
python3 scripts/build_local_candidate.py --fetch --output "$output"
candidate=$(find "$output" -maxdepth 1 -type d -name 'threadcells-*-local' -print -quit)
python3 scripts/verify_local_candidate.py --candidate "$candidate"
```

Resultado esperado: o verificador aceita o manifest, os checksums, a documentação empacotada e os arquivos do aplicativo. Não instale um candidato cuja verificação falhe.

## Visualize e instale

Escolha um prefixo absoluto que a conta de runtime possa executar. O prefixo local ao repositório abaixo é conveniente para avaliação:

```bash
"$candidate/scripts/install-threadcells.sh" --source "$candidate" --prefix "$PWD/.threadcells" --dry-run
"$candidate/scripts/install-threadcells.sh" --source "$candidate" --prefix "$PWD/.threadcells"
```

A simulação vem intencionalmente primeiro. Revise a origem e o destino e, então, execute a instalação real.

## Verifique a CLI instalada

```bash
"$PWD/.threadcells/venv/bin/threadcells" info
"$PWD/.threadcells/venv/bin/threadcells" doctor
```

`doctor` verifica as ferramentas locais e também avisa se o Codex estiver ausente. Mesmo assim, você pode abrir o console. Execute `providers list` depois de iniciar o servidor.

## Inicie localmente

```bash
export PATH="$PWD/.threadcells/venv/bin:$PATH"
export THREADCELLS_MCP_SERVER_COMMAND="$PWD/.threadcells/venv/bin/threadcells-mcp-server"
threadcells-server --host 127.0.0.1 --port 9889
```

Em outro shell:

```bash
curl -fsS http://127.0.0.1:9889/health
"$PWD/.threadcells/venv/bin/threadcells" providers list
```

Abra `http://127.0.0.1:9889`. Verifique Settings → About e confirme que a versão e a revisão correspondem ao candidato que você verificou.

Na instalação manual, mantenha o processo em primeiro plano. [Implantação](deployment.md) explica como trocar a versão em um servidor já configurado. O início rápido não instala serviços do sistema.

## Falhas iniciais

- **`python3 -m venv` falha:** instale o pacote venv do Python da distribuição.
- **`tmux` ausente:** instale-o antes de iniciar agentes; a persistência de terminais depende dele.
- **Não é possível compilar os recursos Web:** use a referência compatível de Node/npm, instale as dependências fixadas e compile o candidato novamente.
- **O provedor informa CLI not installed:** instale o comando canônico desse provedor para o usuário de runtime ou escolha um provedor já preparado.
- **O provedor está instalado mas não autenticado:** conclua o fluxo de login do provedor como usuário de runtime e repita a verificação prévia.
- **A porta 9889 está ocupada:** pare o processo local conflitante ou escolha outra porta de loopback e use-a de forma consistente.
- **O navegador de outra máquina não consegue conectar:** isso é normal para um listener de loopback. Use [Acesso remoto](remote-access.md).

## Limites de remoção

Remover um prefixo de instalação não remove com segurança o estado operacional, credenciais de provedor, repositórios Git, worktrees, backups nem definições de serviço. Pare o ThreadCells, crie um backup verificado e identifique cada uma dessas categorias separadamente. Use Housekeeping para artefatos de runtime elegíveis; não exclua recursivamente a raiz de estado como atalho para desinstalar.

Depois, siga [Seu primeiro projeto e agente](first-agent.md).
