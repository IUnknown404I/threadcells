---
slug: getting-started
source: QUICK_SETUP.md
source_sha256: sha256:5d93785692bca55bee1af1a4742f96bedcd3f45e1d21359397f3dd5d8b3a79a2
---
# Início rápido do ThreadCells

Use uma conta comum em um servidor Ubuntu ou Debian de confiança. Instale Python 3.11 ou posterior, Git, tmux, [uv](https://docs.astral.sh/uv/getting-started/installation/) e [Node.js 24 com npm](https://nodejs.org/en/download). Você pode explorar o console antes de entrar na conta do provedor.

## Clone o repositório e inicie o servidor

```bash
git clone https://github.com/IUnknown404I/threadcells.git &&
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

Instale a [CLI do provedor](providers.md) e entre com a conta que executa o ThreadCells. Em [Seu primeiro projeto e agente](first-agent.md), você vai pedir uma alteração em um README de teste e enviar as diferenças a outro agente para revisão. O [exemplo de delegação](../../examples/threadcells-starter/README.md) mostra como um supervisor pode distribuir as tarefas.

Pare o servidor com `Ctrl-C`. Execute `python3 scripts/quickstart.py` novamente para reutilizar a versão instalada. Em Agentes, verifique quais terminais continuam ativos no tmux. Por padrão, o banco de dados e o histórico ficam fora do repositório. Faça uma cópia de segurança antes de [atualizar](upgrading.md).
