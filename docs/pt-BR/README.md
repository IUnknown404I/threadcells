[English](../../README.md) · [Русский](../ru/README.md) · [简体中文](../zh-CN/README.md) · [Español](../es/README.md) · **Português (Brasil)** · [Deutsch](../de/README.md) · [日本語](../ja/README.md)

# ThreadCells

![ThreadCells](../assets/threadcells-logo-horizontal.png)

**Execute agentes de programação como um sistema, não como um amontoado de terminais**

Execute agentes em um PC com Windows (prévia x64), em um computador Linux ou em um servidor Linux. Cada sessão reúne os terminais, as tarefas e as revisões de um projeto. Quando um agente precisar de uma decisão, abra a sessão para ler a pergunta e responder.

**[Site](https://iunknown404i.github.io/threadcells/pt-BR/)** ·
**[Documentação](https://iunknown404i.github.io/threadcells/pt-BR/docs/)** ·
**[GitHub](https://github.com/IUnknown404I/threadcells)** ·
**[Configuração rápida](getting-started.md)**

**v1.2.2-beta** · **[Baixar para Windows 11 x64](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/ThreadCells-1.2.2-beta-windows-x64-preview-setup.exe)** · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/ThreadCells-1.2.2-beta-windows-x64-preview-setup.exe.sha256) · [Pacote para Linux](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/threadcells-1.2.2b0-local.tar.gz) · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/threadcells-1.2.2b0-local.tar.gz.sha256)

[Notas da versão](https://github.com/IUnknown404I/threadcells/releases/tag/v1.2.2-beta) · Primeira tarefa · [PDF English](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/threadcells-start-en.pdf) · [PDF Русский](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/threadcells-start-ru.pdf)

Versão prévia sem assinatura digital. Confira a soma antes de executar o instalador. Para agentes e scripts de instalação · [downloads.json](../../downloads.json)

![Sessões e decisões pendentes](../../launch-media/output/screenshots/threadcells-home.png)

Os vídeos mostram o console com dados de exemplo. [Encaminhar uma revisão pelo histórico](../../launch-media/output/demo/threadcells-demo.mp4) · [Enviar uma mensagem pelo celular](../../launch-media/output/demo/threadcells-inbox.mp4)

## Iniciar o console

**[Instalação do ThreadCells no Windows](installation.md)**

Instale o Git for Windows. Salve o instalador e o arquivo de verificação na mesma pasta. Compare o SHA-256 de `Get-FileHash` com o primeiro valor do arquivo `.sha256`. Se forem diferentes, pare.

Após a verificação, execute o instalador com sua conta do Windows. Escolha o idioma e uma pasta vazia em um disco local. Abra o ThreadCells pelo menu Iniciar. O instalador inclui Python e ConPTY. Não é preciso ter WSL, Docker ou Node.js para abrir o console.

![Instalação do ThreadCells no Windows](../assets/windows-installer.png)

Abra o ThreadCells pelo menu Iniciar. Ao abrir de novo, você volta à mesma janela. O aplicativo usa WebView2 e um terminal nativo. Minimize para a bandeja do sistema. Pelo ícone você pode reiniciar o servidor ou sair do aplicativo. Em Configurações → Sobre você vê a versão atual e o link do GitHub quando há uma atualização. Você decide quando instalar.

Na raiz do repositório, um agente pode executar `python scripts/download_release.py windows` ou `python3 scripts/download_release.py linux`. O script confere o SHA-256, salva o arquivo e exibe o caminho em JSON. Ele não inicia o instalador.

**Settings → [Provedores](providers.md)**. Para assinaturas compatíveis, entre pela CLI oficial. Sem CLI, escolha Model API com ID do modelo e chave de API cobrada à parte ou use Ollama, LM Studio ou um servidor Chat Completions local com ferramentas. Informe a URL base, como `http://127.0.0.1:11434/v1`. O teste não envia arquivos do projeto. Escolha o modelo salvo por função ao iniciar.

Para delegar tarefas, crie uma sessão com um supervisor. Em **Provedores para tarefas delegadas**, mantenha o provedor e o modelo dele ou escolha outros para desenvolvimento e revisão.

![Conexões de provedores](../assets/provider-connections.png)

**Linux · Ubuntu / Debian**

No Ubuntu ou Debian, instale Git, Python 3.11+, uv, Node.js 24 com npm e tmux. Como usuário comum, execute estes comandos no diretório em que deseja guardar o projeto.

```bash
git clone --branch v1.2.2-beta https://github.com/IUnknown404I/threadcells.git &&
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
  T --> M[ConPTY on Windows or tmux on Linux]
  M --> A[CLI and API agents]
  A --> W[Managed worktrees]
  T --> S[SQLite state]
  T --> R[Provider / Work / Heavy admission]
  A --> D[Durable results and owner gates]
```

## Segurança e status da versão de prévia

Mantenha o console na interface local. Os agentes podem executar comandos com as permissões da sua conta. Uma árvore de trabalho Git não os isola do sistema. Consulte as [limitações](limitations.md) antes de começar.

O pacote OCI público `ghcr.io/iunknown404i/threadcells-release-bundle` contém arquivos de lançamento verificados e suas evidências. Ele é um artefato de distribuição, não uma imagem Docker nem um modo de implantação em contêiner compatível; consulte o [processo de lançamento](release-process.md).

## Perguntas frequentes

**A instalação expõe o servidor à internet?** Não. Na primeira execução, o script baixa as dependências, compila e verifica a versão selecionada e inicia o servidor em `127.0.0.1`.

**Como verifico o ambiente?** No Windows, abra **Configurações → Provedores** e verifique a conexão que pretende usar. No Linux, após a configuração rápida, execute `.threadcells/venv/bin/threadcells doctor` no diretório do projeto para verificar o Python e os comandos locais.

**Posso acessar a UI remotamente?** Sim, mantendo o ThreadCells somente em loopback. Use um túnel SSH para acesso ocasional ou, após aprovação explícita do proprietário do host para esse limite de acesso, um proxy HTTPS autenticado com Caddy/Authelia. Nunca exponha a porta desprotegida do ThreadCells à Internet pública; consulte [Acesso remoto](remote-access.md).

**Posso instalar a Web UI como um aplicativo?** Sim. A UI de produção inclui um manifest PWA básico e um service worker conservador. Ela continua dependente da rede e nunca armazena em cache APIs operacionais, autorização, terminais, fluxos de trabalho ou Statistics.

**O que devo revisar antes da distribuição?** Considere o manifest do candidato, checksums, SBOM, revisão de dependências, procedência da marca, política de segurança e evidências de lançamento como insumos de revisão, não como autorização para publicar.

## Issues e contribuições

Use as [GitHub Discussions](https://github.com/IUnknown404I/threadcells/discussions) para perguntas, ideias iniciais e configurações da comunidade. Use o backlog selecionado de [GitHub Issues](https://github.com/IUnknown404I/threadcells/issues) para trabalho público confirmado e executável. Leia [o guia de contribuição](contributing.md) para os caminhos rápidos, [a política canônica de Issues](issues.md) para elegibilidade e triagem, e [SECURITY.md](../../SECURITY.md) para relatar vulnerabilidades de modo privado.

## Manutenção

Criado e mantido por [Subaev Ruslan](https://github.com/IUnknown404I), com contribuições da comunidade ThreadCells.

## Procedência

O ThreadCells é um downstream independente e não oficial do AWS Labs CLI Agent Orchestrator. Ele não é patrocinado nem endossado pela Amazon Web Services. O trabalho original é licenciado sob a Apache License 2.0; consulte [NOTICE](../../NOTICE), a [procedência](provenance.md) e as [mudanças em relação ao upstream](../CHANGES_FROM_UPSTREAM.md).
