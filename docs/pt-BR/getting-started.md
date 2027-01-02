---
slug: getting-started
source: QUICK_SETUP.md
source_sha256: sha256:4a381b72374cca0484f3b7cb30d0cf51e42d2d2d097957c28def95e406b343d5
---
# Início rápido do ThreadCells

[Notas da versão](https://github.com/IUnknown404I/threadcells/releases/tag/v1.2.3-beta) · Primeira tarefa · [PDF English](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/threadcells-start-en.pdf) · [PDF Русский](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/threadcells-start-ru.pdf)

## Prévia para Windows x64

**[Baixar para Windows 11 x64](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/ThreadCells-1.2.3-beta-windows-x64-preview-setup.exe)** · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/ThreadCells-1.2.3-beta-windows-x64-preview-setup.exe.sha256)

Versão prévia sem assinatura digital. Confira a soma antes de executar o instalador. Instale o Git for Windows. Salve o instalador e o arquivo de verificação na mesma pasta.

Compare o SHA-256 de `Get-FileHash` com o primeiro valor do arquivo `.sha256`. Se forem diferentes, pare.

1. Após a verificação, execute o instalador com sua conta do Windows. Escolha o idioma e uma pasta vazia em um disco local. Abra o ThreadCells pelo menu Iniciar. O instalador inclui Python e ConPTY. Não é preciso ter WSL, Docker ou Node.js para abrir o console.
2. Abra **Configurações → Geral → Projetos**. Cadastre um repositório confiável pelo caminho local completo, como `D:\Projects\Storefront`.
3. Em **Configurações → Provedores**, [conecte](providers.md) Codex, Claude Code, DeepSeek Harness ou DeepSeek API. Para instalar o Codex ou o Harness nessa tela, é preciso ter Node.js e npm. A API direta requer apenas uma chave da DeepSeek e dispensa a CLI.
4. Para delegar tarefas, crie uma sessão com um supervisor. Em **Provedores para tarefas delegadas**, mantenha o provedor e o modelo dele ou escolha outros para desenvolvimento e revisão.
5. Inicie um agente e consulte tarefas e resultados no histórico.

O ThreadCells abre uma janela própria com o Microsoft Edge WebView2 Runtime. Iniciar o programa outra vez traz a mesma janela para a frente. Ao fechar, escolha **Minimizar na bandeja** para manter os agentes ativos ou **Sair do ThreadCells** para encerrar o servidor e os terminais. Você pode salvar essa escolha.

Antes de parar, reiniciar ou sair, confira os agentes e terminais. Cancele para que terminem. O histórico é mantido, mas alterações não salvas podem ser perdidas. Tarefas interrompidas podem exigir recuperação e não são repetidas automaticamente.

[Prévia para Windows x64](installation.md)

## Computador ou servidor Linux

Use uma conta comum em um servidor Ubuntu ou Debian de confiança. Instale Python 3.11 ou posterior, Git, tmux, [uv](https://docs.astral.sh/uv/getting-started/installation/) e [Node.js 24 com npm](https://nodejs.org/en/download). Você pode explorar o console antes de entrar na conta do provedor.

## Clone o repositório e inicie o servidor

```bash
git clone --branch v1.2.3-beta https://github.com/IUnknown404I/threadcells.git &&
cd threadcells &&
python3 scripts/quickstart.py --check &&
python3 scripts/quickstart.py
```

A verificação aponta as ferramentas ausentes e informa se a porta está ocupada, sem instalar nada. O último comando baixa as dependências, compila a interface e o pacote Python a partir do commit atual, verifica os arquivos e os instala em `.threadcells`. O servidor roda em primeiro plano. Os serviços do sistema e as regras do firewall permanecem intactos.

Antes de iniciar, pare qualquer outro servidor ThreadCells que use o mesmo diretório de dados. Acrescente `--install-only` para encerrar após a instalação ou `--port 19889` para usar outra porta local. Consulte [Instalação](installation.md) para compilar manualmente ou resolver problemas.

## Abra o console

No servidor, acesse `http://127.0.0.1:9889`. Em um notebook, substitua `user@server` pelo destino SSH e mantenha esse túnel aberto enquanto usa o mesmo endereço no navegador.

```bash
ssh -o ExitOnForwardFailure=yes -N -L 127.0.0.1:9889:127.0.0.1:9889 user@server
```

Confira o servidor em outro terminal. A resposta esperada é HTTP 200.

```bash
curl -fsS http://127.0.0.1:9889/health
```

O console não tem uma tela geral de login. Mantenha a porta restrita à interface local. Veja outras opções em [Acesso remoto](remote-access.md).

## Execute um agente e retome o trabalho

Gerencie pastas em Configurações → Projetos. As configurações não exigem senha separada. Confirme ações sensíveis na janela do Windows quando solicitado.

Em **Configurações → Provedores**, [conecte](providers.md) uma CLI como Codex ou Claude Code. Para usar um modelo local ou na nuvem sem CLI, escolha Model API. Você pode definir um provedor diferente para cada função. Em [Seu primeiro projeto e agente](first-agent.md), você vai pedir uma alteração em um README de teste e enviar as diferenças a outro agente para revisão. O [exemplo de delegação](../../examples/threadcells-starter/README.md) mostra como um supervisor pode distribuir as tarefas.

Pare o servidor com `Ctrl-C`. Execute `python3 scripts/quickstart.py` novamente para reutilizar a versão instalada. Em Agentes, verifique quais terminais continuam ativos no tmux. Por padrão, o banco de dados e o histórico ficam fora do repositório. Faça uma cópia de segurança antes de [atualizar](upgrading.md).
