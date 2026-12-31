---
slug: installation
source: docs/INSTALLATION.md
source_sha256: sha256:9be7a09c1177cef1bd06b8c857672afbb8989b9561402eca7fc47d33d872392f
---

# Instalação

Este guia explica o caminho de instalação local compatível e por que o ThreadCells é instalado a partir de um candidato verificado. Se você quer apenas os comandos, use a [configuração rápida](getting-started.md).

## Prévia para Windows x64

**[Baixar para Windows 11 x64](https://github.com/IUnknown404I/threadcells/releases/download/v1.1.0-beta/ThreadCells-1.1.0-beta-windows-x64-preview-setup.exe)** · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.1.0-beta/ThreadCells-1.1.0-beta-windows-x64-preview-setup.exe.sha256)

Versão prévia sem assinatura digital. Confira a soma antes de executar o instalador. Instale o Git for Windows. Salve o instalador e o arquivo de verificação na mesma pasta.

Abra o PowerShell nessa pasta e execute a verificação. Se ocorrer um erro, pare. A soma confirma que o arquivo corresponde ao da versão, mas não comprova a identidade do editor. Siga a política de segurança do computador.

```powershell
& {
  $file = "ThreadCells-1.1.0-beta-windows-x64-preview-setup.exe"
  $expected = ((Get-Content -LiteralPath "$file.sha256" -Raw -ErrorAction Stop).Trim() -split '\s+')[0]
  $actual = (Get-FileHash -LiteralPath $file -Algorithm SHA256 -ErrorAction Stop).Hash
  if ($expected -notmatch '^[a-f0-9]{64}$' -or $actual -ne $expected) { throw "SHA-256 mismatch" }
  "SHA-256 OK"
}
```

![Instalação do ThreadCells no Windows](../assets/windows-installer.png)

1. Após a verificação, execute o instalador com sua conta do Windows. Escolha o idioma e uma pasta vazia em um disco local. Abra o ThreadCells pelo menu Iniciar. O instalador inclui Python e ConPTY. Não é preciso ter WSL, Docker ou Node.js para abrir o console.
2. Em `http://127.0.0.1:9889`, abra **Configurações → Geral → Projetos**. Cadastre um repositório confiável pelo caminho local completo, como `D:\Projects\Storefront`.
3. Em **Configurações → Provedores**, [conecte](providers.md) Codex, Claude Code, DeepSeek Harness ou DeepSeek API. Para instalar o Codex ou o Harness nessa tela, é preciso ter Node.js e npm. A API direta requer apenas uma chave da DeepSeek e dispensa a CLI.
4. Ao criar uma sessão com `code_supervisor`, escolha o provedor e o modelo de cada função em **Provedores para tarefas delegadas**. O desenvolvedor e o revisor herdam as opções do supervisor até você alterá-las. Eles são iniciados ao receber uma tarefa.
5. Inicie um agente. Os agentes continuam ativos ao fechar o navegador

### Dados e atualizações

- Dados `%LOCALAPPDATA%\ThreadCells\State`
- Antes de atualizar, conclua as tarefas, selecione Stop ThreadCells no menu Iniciar e faça um backup. Atualize na mesma pasta
- Com `/PORTABLE`, os dados ficam em `ThreadCellsData` ao lado de `app`. Nenhum atalho é criado. Inicie com `app\ThreadCells.exe` e pare com `app\ThreadCells.exe --stop`. As árvores de trabalho mantêm os caminhos absolutos.
- A desinstalação preserva o histórico. A limpeza do Linux e o MCP gerenciado para Kimi não estão disponíveis no Windows
- Verifique a VPN com cada provedor. Mantenha o acesso local
- Use uma pasta em disco local e teste primeiro com um repositório de exemplo

## Computador ou servidor Linux

Use Ubuntu ou Debian com uma conta sem privilégios no computador ou servidor

## Pré-requisitos

Instale ou verifique:

- Python 3.11 ou superior e suporte a `venv`;
- Git;
- tmux;
- [Node.js 24 com npm](https://nodejs.org/en/download) e [uv](https://docs.astral.sh/uv/getting-started/installation/) com suporte a `uv venv --relocatable`.
- utilitários POSIX comuns usados pelos scripts de lançamento e serviço;
- Conecte um provedor antes de iniciar um agente. O cliente integrado da DeepSeek API usa uma chave e funciona sem CLI.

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

## Instalação pelo pacote Linux

[Pacote para Linux](https://github.com/IUnknown404I/threadcells/releases/download/v1.1.0-beta/threadcells-1.1.0b0-local.tar.gz) · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.1.0-beta/threadcells-1.1.0b0-local.tar.gz.sha256)

Baixe os dois arquivos em uma pasta vazia. Abra o Bash nessa pasta e execute as verificações. Pare em caso de erro. Se tudo estiver correto, pule a compilação e prossiga para a prévia da instalação no mesmo terminal.

```bash
candidate="$PWD/threadcells-1.1.0b0-local" &&
sha256sum -c threadcells-1.1.0b0-local.tar.gz.sha256 &&
tar -xzf threadcells-1.1.0b0-local.tar.gz &&
python3 "$candidate/scripts/verify_local_candidate.py" --candidate "$candidate"
```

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
