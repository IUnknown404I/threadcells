[English](../../README.md) · [Русский](../ru/README.md) · [简体中文](../zh-CN/README.md) · [Español](../es/README.md) · **Português (Brasil)** · [Deutsch](../de/README.md) · [日本語](../ja/README.md)

# ThreadCells

![ThreadCells](../assets/threadcells-logo-horizontal.png)

**Execute agentes de programação como um sistema, não como um amontoado de terminais**

Execute agentes de programação em um servidor Linux. Cada sessão reúne os terminais, as tarefas e as revisões de um projeto. Quando um agente precisar de uma decisão, abra a sessão para ler a pergunta e responder.

**[Site](https://iunknown404i.github.io/threadcells/pt-BR/)** ·
**[Documentação](https://iunknown404i.github.io/threadcells/pt-BR/docs/)** ·
**[GitHub](https://github.com/IUnknown404I/threadcells)** ·
**[Configuração rápida](getting-started.md)**

![Sessões e decisões pendentes](../../launch-media/output/screenshots/threadcells-home.png)

Os vídeos mostram o console com dados de exemplo. [Encaminhar uma revisão pelo histórico](../../launch-media/output/demo/threadcells-demo.mp4) · [Enviar uma mensagem pelo celular](../../launch-media/output/demo/threadcells-inbox.mp4)

## Iniciar o console

No Ubuntu ou Debian, instale Git, Python 3.11+, uv, Node.js 24 com npm e tmux. Como usuário comum, execute estes comandos no diretório em que deseja guardar o projeto.

```bash
git clone https://github.com/IUnknown404I/threadcells.git &&
cd threadcells &&
python3 scripts/quickstart.py --check &&
python3 scripts/quickstart.py
```

Mantenha o terminal aberto e acesse `http://127.0.0.1:9889`. Se o servidor for remoto, configure antes o túnel SSH descrito em [Início rápido](getting-started.md). Depois [peça uma mudança a um agente e envie as diferenças a outro para revisão](first-agent.md).

<details>
<summary>Encaminhar uma revisão pelo histórico · Enviar uma mensagem pelo celular</summary>

![Encaminhar uma revisão pelo histórico](../../launch-media/output/demo/threadcells-history.gif)

![Enviar uma mensagem pelo celular](../../launch-media/output/demo/threadcells-inbox.gif)

</details>

## Por que usar o ThreadCells

- Dê uma tarefa ao supervisor. Ele pode dividir o trabalho entre vários agentes e pedir a um revisor que confira as alterações.
- Acompanhe o progresso no terminal tmux. Confira a entrega das mensagens em Inbox e procure uma revisão salva em History pela tarefa ou pelo ID do terminal.
- Defina limites separados para execuções do provedor, contextos de trabalho e tarefas pesadas. Veja em Housekeeping quais arquivos serão removidos antes de iniciar a limpeza.
- Receba avisos pelo Telegram quando a tarefa principal terminar, falhar ou precisar de uma decisão sua.

| Tarefas e revisões | Prévia da limpeza |
| --- | --- |
| ![Um supervisor, um desenvolvedor e um revisor verificam um exemplo de formulário de pagamento](../../launch-media/output/screenshots/threadcells-session-workflow.png) | ![Limpeza e arquivos protegidos de exemplo](../../launch-media/output/screenshots/threadcells-housekeeping.png) |

[Telegram antes de configurar o bot e o destino](../../launch-media/output/screenshots/threadcells-telegram.png)

Comece por [O que é o ThreadCells?](overview.md), [Configuração rápida](getting-started.md) e [Seu primeiro projeto e agente](first-agent.md). O guia público completo abrange [Instalação](installation.md), [Conceitos centrais](concepts.md), [Notificações do Telegram](telegram-notifications.md), [Acesso remoto](remote-access.md), [Segurança](../../SECURITY.md) e [Operações](operations.md). Abra **Docs** (`/docs`) no console para ler os guias da versão instalada.

O [código-fonte do site público](../../website/README.md) é compilado em arquivos estáticos para o GitHub Pages ou outra hospedagem estática. As configurações de provedores e perfis ficam em `/settings/providers` e `/settings/profiles`; o planejamento de limpeza fica em `/settings/housekeeping`.

Para uma primeira execução deliberadamente pequena, use o [exemplo inicial seguro](../../examples/threadcells-starter/README.md). Ele atribui a um supervisor, desenvolvedor e revisor uma tarefa de documentação delimitada; não pede que os agentes manipulem credenciais, publiquem ou alterem serviços.

```mermaid
flowchart LR
  B[Browser] --> T[ThreadCells server]
  T --> M[tmux]
  M --> A[Native CLI agents]
  A --> W[Managed worktrees]
  T --> S[SQLite state]
  T --> R[Provider / Work / Heavy admission]
  A --> D[Durable results and owner gates]
```

## Segurança e status da versão de prévia

A prévia técnica `0.7.0-alpha` oferece suporte a um único host Linux Ubuntu/Debian, acesso por loopback como padrão e uma configuração voltada primeiro ao Codex. Agentes nativos podem executar comandos poderosos; worktrees não são um sandbox de segurança. Consulte as [limitações](limitations.md) antes de avaliar.

O pacote OCI público `ghcr.io/iunknown404i/threadcells-release-bundle` contém arquivos de lançamento verificados e suas evidências. Ele é um artefato de distribuição, não uma imagem Docker nem um modo de implantação em contêiner compatível; consulte o [processo de lançamento](release-process.md).

## Perguntas frequentes

**A instalação expõe o servidor à internet?** Não. Na primeira execução, o script baixa as dependências, compila e verifica a versão selecionada e inicia o servidor em `127.0.0.1`.

**Como verifico o ambiente?** Após a configuração rápida, execute `.threadcells/venv/bin/threadcells doctor` no diretório do projeto. O comando verifica a plataforma, o Python e os comandos locais sem instalar nada.

**Posso acessar a UI remotamente?** Sim, mantendo o ThreadCells somente em loopback. Use um túnel SSH para acesso ocasional ou, após aprovação explícita do proprietário do host para esse limite de acesso, um proxy HTTPS autenticado com Caddy/Authelia. Nunca exponha a porta desprotegida do ThreadCells à Internet pública; consulte [Acesso remoto](remote-access.md).

**Posso instalar a Web UI como um aplicativo?** Sim. A UI de produção inclui um manifest PWA básico e um service worker conservador. Ela continua dependente da rede e nunca armazena em cache APIs operacionais, autorização, terminais, fluxos de trabalho ou Statistics.

**O que devo revisar antes da distribuição?** Considere o manifest do candidato, checksums, SBOM, revisão de dependências, procedência da marca, política de segurança e evidências de lançamento como insumos de revisão, não como autorização para publicar.

## Issues e contribuições

Use as [GitHub Discussions](https://github.com/IUnknown404I/threadcells/discussions) para perguntas, ideias iniciais e configurações da comunidade. Use o backlog selecionado de [GitHub Issues](https://github.com/IUnknown404I/threadcells/issues) para trabalho público confirmado e executável. Leia [o guia de contribuição](contributing.md) para os caminhos rápidos, [a política canônica de Issues](issues.md) para elegibilidade e triagem, e [SECURITY.md](../../SECURITY.md) para relatar vulnerabilidades de modo privado.

## Manutenção

Criado e mantido por [Subaev Ruslan](https://github.com/IUnknown404I), com contribuições da comunidade ThreadCells.

## Procedência

O ThreadCells é um downstream independente e não oficial do AWS Labs CLI Agent Orchestrator. Ele não é patrocinado nem endossado pela Amazon Web Services. O trabalho original é licenciado sob a Apache License 2.0; consulte [NOTICE](../../NOTICE), a [procedência](provenance.md) e as [mudanças em relação ao upstream](../CHANGES_FROM_UPSTREAM.md).
