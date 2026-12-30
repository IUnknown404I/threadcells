[English](../../README.md) · [Русский](../ru/README.md) · [简体中文](../zh-CN/README.md) · [Español](../es/README.md) · **Português (Brasil)** · [Deutsch](../de/README.md) · [日本語](../ja/README.md)

# ThreadCells

![ThreadCells](../assets/threadcells-logo-horizontal.png)

**Execute agentes de programação como um sistema, não como um amontoado de terminais.**

Execute agentes de programação em um servidor Linux. Cada sessão reúne os terminais, as tarefas e as revisões de um projeto. Quando um agente precisar de uma decisão, abra a sessão para ler a pergunta e responder.

**[Site](https://iunknown404i.github.io/threadcells/pt-BR/)** ·
**[Documentação](https://iunknown404i.github.io/threadcells/pt-BR/docs/)** ·
**[GitHub](https://github.com/IUnknown404I/threadcells)** ·
**[Configuração rápida](getting-started.md)**

![Sessões e decisões pendentes](../../launch-media/output/screenshots/threadcells-home.png)

Os vídeos mostram o console com dados de exemplo. [Encontrar uma revisão no histórico](../../launch-media/output/demo/threadcells-demo.mp4) · [Enviar uma mensagem pelo celular](../../launch-media/output/demo/threadcells-inbox.mp4)

## Iniciar o console

No Ubuntu ou Debian, instale Git, Python 3.11+, uv, Node.js 24 com npm e tmux. Em um clone limpo, execute os comandos como usuário comum.

```bash
python3 scripts/quickstart.py --check
python3 scripts/quickstart.py
```

Abra `http://127.0.0.1:9889`. Para servidores remotos, veja as instruções de SSH em [Início rápido](getting-started.md).

<details>
<summary>Encontrar uma revisão no histórico · Enviar uma mensagem pelo celular</summary>

![Encontrar uma revisão no histórico](../../launch-media/output/demo/threadcells-history.gif)

![Enviar uma mensagem pelo celular](../../launch-media/output/demo/threadcells-inbox.gif)

</details>

## Por que usar o ThreadCells

- Os agentes se coordenam por fluxos de trabalho duráveis do supervisor, sem depender de copiar e colar manualmente.
- Agentes CLI nativos permanecem em terminais `tmux` inspecionáveis, com worktrees gerenciados e autoridade explícita de escrita.
- A pressão do host e limites independentes de capacidade continuam visíveis, enquanto o Housekeeping, ciente do conjunto protegido, limpa logs, caches, lançamentos e resíduos fechados elegíveis do runtime.
- Trabalho ativo, estado ao vivo, lançamentos de recuperação, backups e o histórico durável de sessões, fluxos de trabalho, Inbox e resultados ficam protegidos da limpeza rotineira.
- Resultados duráveis e owner gates explícitos preservam a verdade operacional entre reinicializações e aposentadorias de terminais.
- Alertas globais opcionais do Telegram informam conclusão, falha e atenção do proprietário no nível superior, sem configuração por projeto.

O ThreadCells mantém ativamente a saúde do próprio ambiente de agentes, mas não pode garantir que o host físico, o provedor ou a rede jamais falhem. Um estado desconhecido ou ambíguo é protegido, em vez de ser presumido seguro para exclusão.

| Fluxo de trabalho durável com vários agentes | Housekeeping protegido |
| --- | --- |
| ![Um supervisor, um desenvolvedor e um revisor verificam um exemplo de formulário de pagamento](../../launch-media/output/screenshots/threadcells-session-workflow.png) | ![Limpeza e arquivos protegidos de exemplo](../../launch-media/output/screenshots/threadcells-housekeeping.png) |

[Telegram antes de configurar o bot e o destino](../../launch-media/output/screenshots/threadcells-telegram.png)

Comece por [O que é o ThreadCells?](overview.md), [Configuração rápida](getting-started.md) e [Seu primeiro projeto e agente](first-agent.md). O guia público completo abrange [Instalação](installation.md), [Conceitos centrais](concepts.md), [Notificações do Telegram](telegram-notifications.md), [Acesso remoto](remote-access.md), [Segurança](../../SECURITY.md) e [Operações](operations.md). O leitor integrado em `/docs` serve o mesmo corpus de documentação empacotado e selecionado por allowlist.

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

**`threadcells doctor` altera a minha máquina?** Não. Ele apenas informa se os pré-requisitos locais compatíveis estão presentes.

**Posso acessar a UI remotamente?** Sim, mantendo o ThreadCells somente em loopback. Use um túnel SSH para acesso ocasional ou, após aprovação explícita do proprietário do host para esse limite de acesso, um proxy HTTPS autenticado com Caddy/Authelia. Nunca exponha a porta desprotegida do ThreadCells à Internet pública; consulte [Acesso remoto](remote-access.md).

**Posso instalar a Web UI como um aplicativo?** Sim. A UI de produção inclui um manifest PWA básico e um service worker conservador. Ela continua dependente da rede e nunca armazena em cache APIs operacionais, autorização, terminais, fluxos de trabalho ou Statistics.

**O que devo revisar antes da distribuição?** Considere o manifest do candidato, checksums, SBOM, revisão de dependências, procedência da marca, política de segurança e evidências de lançamento como insumos de revisão, não como autorização para publicar.

## Issues e contribuições

Use as [GitHub Discussions](https://github.com/IUnknown404I/threadcells/discussions) para perguntas, ideias iniciais e configurações da comunidade. Use o backlog selecionado de [GitHub Issues](https://github.com/IUnknown404I/threadcells/issues) para trabalho público confirmado e executável. Leia [CONTRIBUTING.md](../../CONTRIBUTING.md) para os caminhos rápidos, [a política canônica de Issues](issues.md) para elegibilidade e triagem, e [SECURITY.md](../../SECURITY.md) para relatar vulnerabilidades de modo privado.

## Manutenção

Criado e mantido por [Subaev Ruslan](https://github.com/IUnknown404I), com contribuições da comunidade ThreadCells.

## Procedência

O ThreadCells é um downstream independente e não oficial do AWS Labs CLI Agent Orchestrator. Ele não é patrocinado nem endossado pela Amazon Web Services. O trabalho original é licenciado sob a Apache License 2.0; consulte [NOTICE](../../NOTICE), a [procedência](provenance.md) e as [mudanças em relação ao upstream](../CHANGES_FROM_UPSTREAM.md).
