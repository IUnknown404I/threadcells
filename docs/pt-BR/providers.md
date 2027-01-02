---
slug: providers
source: docs/PROVIDERS.md
source_sha256: sha256:5c5c0fc6dfd230243fc54ca7eca6fa66238d6dcb6a21df3a7d2f9ac18e427f0f
---

# Provedores

Abra **Settings → Providers** e escolha uma conexão. Codex, Claude Code e DeepSeek Harness executam uma CLI no computador do ThreadCells. O cliente integrado da [DeepSeek API](https://api-docs.deepseek.com/) se conecta diretamente à DeepSeek sem precisar de uma CLI.

[Acesso local](operator-authorization.md) · As configurações não exigem senha separada. Confirme ações sensíveis na janela do Windows quando solicitado.

Para assinaturas compatíveis, entre pela CLI oficial. Sem CLI, escolha Model API com ID do modelo e chave de API cobrada à parte ou use Ollama, LM Studio ou um servidor Chat Completions local com ferramentas. Informe a URL base, como `http://127.0.0.1:11434/v1`. O teste não envia arquivos do projeto. Escolha o modelo salvo por função ao iniciar.

Pesquise pelo produto ou pela empresa. ChatGPT encontra o Codex e Google encontra o Gemini CLI. As conexões verificadas aparecem primeiro. Se a CLI não informar o status do login, confira a conta no terminal. Para OpenRouter ou Ollama, escolha OpenCode e informe o ID completo do modelo exibido por `opencode models`. As sessões gerenciadas do Kimi CLI exigem Linux. Para novas instalações do Amazon Q, escolha Kiro CLI.

![Configuração de provedores do ThreadCells](../assets/provider-connections.png)

## Antigravity CLI (Preview)

Instale a [Google Antigravity CLI](https://antigravity.google/docs/cli/) no computador do ThreadCells e execute `agy login`. Verifique a conexão em Provedores. Uma sessão temporária de [ACP](https://antigravity.google/docs/ide/extensions/acp/) carrega modelos e níveis de raciocínio sem enviar tarefas. Atualize a lista após 15 minutos ou ao trocar de conta. A seleção é verificada antes da primeira tarefa.

Comece com um projeto de teste. O adaptador solicita isolamento e o modo Plan para perfis de leitura. A proteção depende do sistema e das configurações da CLI. Ações que exigem aprovação manual são recusadas. A sessão interrompida não é retomada automaticamente.

## Instalação da CLI e login

Em sistemas compatíveis, **Install from official source** baixa uma versão específica para uma pasta privada do ThreadCells. Para instalar Codex ou Harness por esse método, você precisa do Node.js e do npm. Se a CLI já estiver no `PATH`, use a mesma conta do sistema que executa o ThreadCells.

Para [Codex](https://developers.openai.com/codex/cli/) ou [Claude Code](https://code.claude.com/docs/en/setup), abra a janela de login se estiver disponível. Caso contrário, execute o comando indicado no computador do ThreadCells, geralmente `codex login` ([guia de login](https://developers.openai.com/codex/auth/)) ou `claude auth login`. Depois, selecione **Check connection**. O Claude Code solicita confirmação para ações que exigem aprovação.

## Conexões e permissões da DeepSeek

A versão preliminar do [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (`deepseek_harness`) exige o pacote `@deepseek-ai/dsh` na versão `0.4.0-rc.2`. O adaptador integrado `deepseek_api` funciona sem o Harness.

As duas conexões usam a mesma [chave de API da DeepSeek](https://platform.deepseek.com/api_keys). Ao salvar a chave ou selecionar **Check key and balance**, o ThreadCells consulta os modelos disponíveis e o saldo, quando informado. Nenhuma mensagem de chat é enviada. A chave salva não volta a ser exibida. A substituição ou remoção vale para as duas conexões nas próximas inicializações.

O ThreadCells mantém o resultado da verificação da DeepSeek por cinco minutos. Se o status voltar a **Not checked**, verifique de novo para atualizar a lista de modelos.

No Windows, a DPAPI protege a chave local. No Linux, ela fica em um arquivo com permissões `0600`. Uma chave definida em `THREADCELLS_DEEPSEEK_API_KEY` ou `DEEPSEEK_API_KEY` tem prioridade e deve ser alterada no ambiente do servidor.

As duas conexões da DeepSeek não oferecem acesso ao shell. Só os agentes com a função `developer` ou `worker`, permissão de escrita e acesso a `fs_write` podem editar arquivos na própria árvore de trabalho.

## Provedor e modelo por função

Ao criar uma sessão ou adicionar um agente, escolha o provedor e o modelo para qualquer um dos seis perfis integrados. Use um modelo disponível na sua conta. As ferramentas do provedor determinam as ações disponíveis.

Ao criar uma sessão de supervisor, abra **Providers for delegated tasks**. Por exemplo, use Codex para coordenar, DeepSeek API para desenvolver e Claude Code para revisar. As funções sem ajustes herdam o provedor e o modelo do supervisor. Os agentes são iniciados quando o trabalho é delegado.

Para Codex e Claude Code, informe um ID de modelo da sua conta ou use o padrão da CLI. Para DeepSeek, escolha um modelo da lista. Após uma alteração, verifique a conexão e atualize a lista no formulário. Uma conexão pronta não garante acesso a todos os modelos. O modelo e o nível de raciocínio valem para o novo agente. Para mudar, inicie outro agente. Salve suas preferências em Settings → Profiles. O O ThreadCells consulta os modelos e níveis de raciocínio do Codex CLI. Se a consulta falhar, indica que os dados vêm do cache local. Modelos compatíveis do Claude Code e DeepSeek também permitem escolher o nível. Níveis mais altos podem aumentar o tempo e o custo.

A lista de modelos usa as configurações locais da CLI, o cache e os nomes alternativos aceitos. O acesso depende do plano. Se a lista estiver vazia, mantenha o padrão da CLI ou digite o identificador exato exibido por ela. Para Model API, selecione uma conexão salva. Se você a excluir, substitua a conexão em cada perfil afetado antes da próxima execução.

## Provedores integrados

Abra **Other providers and adapter settings** para ver a lista completa. A tabela identifica os comandos das CLIs externas. As verificações de terminal a seguir se aplicam às instalações no `PATH`.

| Provedor | CLI ou cliente integrado |
| --- | --- |
| Amazon Q Developer | `q` |
| Claude Code | `claude` |
| Codex | `codex` |
| DeepSeek API | Cliente HTTP integrado |
| Model API | Cliente HTTP integrado |
| DeepSeek Harness | `dsh` |
| Antigravity CLI | `agy` |
| Gemini CLI | `gemini` |
| GitHub Copilot CLI | `copilot` |
| Kimi CLI | `kimi` |
| Kiro CLI | `kiro-cli` |
| OpenCode CLI | `opencode` |

## Matriz de compatibilidade

Esta matriz descreve o contrato do adaptador nesta versão, não uma promessa de que toda versão de CLI externa ou conta está pronta em determinado host. **Compatível** significa que o adaptador implementa a capacidade diretamente, **Condicional** significa que o comportamento depende da CLI do provedor ou do modo de sessão, e **Não informado** significa que o ThreadCells não inventa os dados.

| Provedor | Iniciar/cancelar | Retomada e persistência | Conclusão estruturada | Telemetria de uso | Controles de modelo/raciocínio | Sonda de prontidão |
| --- | --- | --- | --- | --- | --- | --- |
| Codex | Compatível | Retomada condicional; persistência compatível | Condicional | Campos de token nativos do provedor compatíveis | Compatível | Comando, versão e autenticação |
| Claude Code | Compatível | Condicional | Condicional | Campos nativos do provedor condicionais | Modelo e níveis de raciocínio disponíveis | Comando, versão e autenticação |
| DeepSeek API | Compatível | Sem suporte | Condicional | Condicional | Modelo e níveis de raciocínio disponíveis | Verificação da chave |
| Model API | Compatível | Sem suporte | Condicional | Condicional | Conexão salva | Teste de chamada de ferramenta ao salvar |
| DeepSeek Harness | Compatível | Sem suporte | Condicional | Condicional | Modelo e níveis de raciocínio disponíveis | Versão do DSH e verificação da chave |
| Amazon Q Developer | Compatível | Condicional | Condicional | Não informado | Condicional | Comando e versão; autenticação não verificada |
| Antigravity CLI | Condicional | Não | Condicional | Não informado | Modelos e raciocínio | Versão e acesso a modelos |
| Gemini CLI | Compatível | Condicional | Condicional | Não informado | Condicional | Comando e versão; autenticação não verificada |
| GitHub Copilot CLI | Compatível | Condicional | Condicional | Não informado | Condicional | Comando e versão; autenticação não verificada |
| Kimi CLI | Compatível | Condicional | Condicional | Não informado | Condicional | Comando e versão; autenticação não verificada |
| Kiro CLI | Compatível | Condicional | Condicional | Não informado | Condicional | Comando e versão; autenticação não verificada |
| OpenCode CLI | Compatível | Condicional | Condicional | Não informado | Condicional | Comando e versão; autenticação não verificada |

Codex é o provedor de referência e de aceitação de releases. Outros adaptadores integrados continuam utilizáveis quando sua pré-verificação pública permite iniciar, mas o comportamento nativo do provedor e a autenticação podem variar. A visualização de capacidades ao vivo em Settings é a autoridade para uma compilação instalada.

Os testes simulam respostas dos modelos para verificar a atribuição de funções sem consumir créditos. Eles não confirmam o acesso a um modelo nem o saldo de uma conta real.

## Rótulos de disponibilidade

O ThreadCells normaliza a pré-verificação em cinco estados voltados ao operador:

- **Pronto** (`INSTALLED_AND_READY`): instalado, compatível e autenticado quando a autenticação pode ser verificada.
- **Autenticação necessária** (`INSTALLED_NOT_AUTHENTICATED`): o comando existe, mas o provedor informa que é necessário fazer login.
- **Instalada, mas não saudável** (`INSTALLED_BUT_UNHEALTHY`): instalada, porém incompatível ou falhando na verificação de integridade/versão.
- **CLI não instalada** (`NOT_INSTALLED`): o executável canônico não foi encontrado para o usuário de runtime do ThreadCells.
- **Prontidão não verificada** (`UNKNOWN`): instalada e não comprovadamente indisponível, mas o provedor não consegue verificar de modo não interativo a autenticação ou prontidão com segurança.

Um provedor não verificado pode continuar iniciável quando seu comando está instalado e compatível e a única incógnita é o estado de autenticação. Uma inicialização ainda pode falhar com um prompt de login nativo do provedor; inspecione o terminal e conclua a autenticação do provedor fora do ThreadCells.

## Verifique a visão do usuário de runtime

### Windows (PowerShell)

Abra o PowerShell com a mesma conta do Windows que executa o ThreadCells. Confira o caminho, a versão e o estado de login da CLI. Para o Codex, execute os comandos a seguir.

```powershell
& {
  $codex = Get-Command codex -CommandType Application -ErrorAction Stop
  $codex.Source
  & $codex.Source --version
  & $codex.Source login status
}
```

O ThreadCells inicia o executável nativo diretamente. Se o Codex foi instalado pelo npm, o ThreadCells localiza o executável no pacote ao lado de `codex.cmd`. Um alias no terminal não basta. O MCP gerenciado para o Kimi requer Linux.

### Linux (Bash)

Os provedores disponíveis dependem da conta que executa o ThreadCells. Após o início rápido, mantenha o servidor em execução e abra outro terminal no repositório clonado com a mesma conta. Confira os provedores e as ferramentas locais com a CLI instalada.

```bash
"$PWD/.threadcells/venv/bin/threadcells" providers list
"$PWD/.threadcells/venv/bin/threadcells" doctor
```

Em seguida, como usuário de runtime, verifique o binário esperado e sua versão. Para Codex:

```bash
command -v codex
bash -lc 'command -v codex'
codex --version
codex login status
```

Se os caminhos forem diferentes ou a segunda verificação falhar, deixe a CLI disponível no shell de login do Bash usado pelo tmux. Abra outro terminal e repita as duas verificações antes de iniciar um agente.

Use o comando de status do próprio provedor quando ele existir. Não copie diretórios pessoais de credenciais de provedores para a conta de serviço. Autentique essa conta usando o fluxo compatível do provedor.

## Capacidades são específicas de cada provedor

Os adaptadores declaram se retomada, conclusão estruturada, seleção de modelo, controle de raciocínio, persistência de sessão e uso são compatíveis, condicionais ou não compatíveis. O ThreadCells não simula um recurso não compatível.

Codex é o adaptador de referência e fornece telemetria cumulativa de uso exata para campos de token compatíveis. Claude Code suporta algumas capacidades de uso e conclusão condicionalmente. Outros adaptadores podem não informar uso; seus campos em Statistics permanecem indisponíveis em vez de estimados.

## Configuração e segredos

A configuração do provedor é declarativa. Ela pode selecionar um adaptador instalado e configurações pertencentes ao adaptador, mas não pode importar caminho de binário, comando de shell, argumentos, variáveis de ambiente, senhas, tokens ou credenciais brutas.

`secret_refs` opacos podem nomear um segredo resolvido por código confiável do adaptador. As respostas públicas de listagem e exportação omitem ou ocultam seus valores. Pacotes de adaptadores de provedores são código confiável executável e devem ser instalados e revisados pelo operador do host.

## Solução de problemas

### O provedor mostra CLI não instalada

No Windows, use `Get-Command` no PowerShell. No Linux, use `command -v` no Bash. Confira o `PATH` da conta que executa o ThreadCells. Reinicie o ThreadCells após mudar o caminho de busca.

### Instalada, mas autenticação necessária

Execute o fluxo oficial de login do provedor como usuário de runtime. A pré-verificação do ThreadCells nunca autentica em seu nome nem habilita configurações de desvio de permissões.

### Prontidão não verificada

O comando existe, mas não tem uma sonda de prontidão não interativa segura. Verifique a versão e faça um pequeno teste nativo do provedor. Uma inicialização do ThreadCells pode ser a primeira verificação definitiva de prontidão.

### Instalada, mas não saudável

Leia o motivo seguro da pré-verificação. Causas comuns são falha no comando de versão, uma versão conhecida como incompatível ou um executável que encerra inesperadamente. Atualize ou repare a CLI externa; não edite o registro de adaptadores para marcá-la como pronta.

### A inicialização falha apesar de Pronto

Abra a saída do terminal. As credenciais podem ter expirado após a pré-verificação, um modelo selecionado pode estar indisponível ou a integridade do serviço do provedor pode ter mudado.

Para detalhes avançados de integração, consulte [Criação de adaptadores de provedores](provider-adapters.md). Para saber o que um perfil de inicialização controla, consulte [Perfis](profiles.md).
