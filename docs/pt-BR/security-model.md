---
slug: security-model
source: docs/SECURITY_MODEL.md
source_sha256: sha256:02f8670da48a89831da327d72fe629554fde754103a2eae8cee1437e63ea3c9e
---

# Modelo de segurança

O ThreadCells destina-se a um único host Linux confiável operado por uma pessoa ou uma pequena equipe de confiança. Ele coordena poderosos agentes de programação nativos; não é um sandbox para usuários, prompts, repositórios ou plugins de provedores hostis.

## Limites práticos de confiança

### Host e usuário de runtime

Qualquer coisa que possa ser lida ou executada pela conta do sistema operacional do ThreadCells pode ficar acessível a um agente nativo. Use uma conta dedicada, permissões mínimas de sistema de arquivos, instalações de provedores revisadas e repositórios adequados para automação.

Os worktrees gerenciados separam escritores, mas não os contêm. Não forneça à conta de runtime credenciais nem acesso ao host de que um agente não precisa.

### Acesso pela Web

A UI comum e a Docs empacotada não implementam login geral de usuários. Faça bind em `127.0.0.1`. Use um túnel SSH para acesso ocasional ou Caddy mais Authelia para uma URL HTTPS autenticada. Nunca exponha publicamente a porta bruta do ThreadCells.

Uma PWA instalada mantém o mesmo limite de confiança de rede. Seu service worker não pode fornecer estado operacional offline e não armazena em cache APIs, terminais, autorização, fluxos de trabalho, resultados ou Statistics.

### Autorização do operador

Mutações sensíveis do plano de controle usam um verificador de operador separado, provisionado por um principal distinto do sistema operacional. O comprimento mínimo exato do segredo é cinco caracteres; valores aleatórios mais longos são recomendados.

O ThreadCells guarda um verificador scrypt com salt e registros de auditoria. Proteja o arquivo e as pastas superiores contra alterações pela conta do serviço. A sessão de cinco minutos usa um cookie `HttpOnly`, `SameSite=Strict`.

Esse limite protege as mutações configuradas. Ele não transforma toda a Web UI em uma aplicação autenticada multiusuário.

### Acesso dos agentes

O ThreadCells inicia agentes sem senha de operador. Entre na conta do provedor antes do primeiro uso. Alterações protegidas em Configurações exigem autorização.

### Provedores e artefatos importados

Adaptadores de provedores são pacotes executáveis confiáveis e exigem revisão do operador. JSON de provedor/perfil é entrada declarativa não confiável: caminhos executáveis, comandos, flags de shell, ambientes, segredos brutos, comandos MCP arbitrários e autoridade curinga não concedida são rejeitados.

Use o login do provedor. A exportação exclui credenciais.

As credenciais de controle por terminal têm escopo para o processo de terminal/provedor. O ThreadCells inicia o servidor tmux de longa duração por meio de um bootstrap sem credenciais, de modo que sua linha de comando de processo persistente não retenha uma credencial de terminal. Essas credenciais continuam sensíveis para processos executados pela mesma conta de runtime confiável.

### Notificações do Telegram

A entrega pelo Telegram é opcional, desativada por padrão, global à instalação e independente da configuração do projeto. Seu token de bot é uma configuração Web somente para escrita, armazenada fora do SQLite na raiz privada de estado do ThreadCells como um arquivo regular `0600` de propriedade do runtime. APIs de leitura expõem apenas o estado seguro da configuração. A autorização do operador protege atualizações e ações explícitas de conexão/teste.

Mensagens de ciclo de vida usam resumos seguros fixos e omitem prompts, saída de terminal, corpos de exceções, caminhos e credenciais. A entrega externa falha de forma aberta para a execução de fluxos de trabalho e é desduplicada de maneira durável; habilitar notificações não reproduz eventos observados enquanto estavam desativadas.

## Sensibilidade dos dados

Trate o banco de dados SQLite, logs de terminal, prompts, resultados, anexos, worktrees gerenciados, backups, verificador do operador e histórico de rollout nativo do provedor como sensíveis. Eles podem conter código proprietário ou conteúdo fornecido pelo usuário, mesmo quando o próprio ThreadCells evita registrar credenciais.

Não coloque segredos do operador/provedor/Telegram em texto simples em repositórios, dumps de ambiente, bundles de suporte, telemetria, armazenamento do navegador, respostas de API ou capturas de tela.

## Operações destrutivas

O Housekeeping é orientado por plano e falha de forma fechada. Recursos desconhecidos, ilegíveis, abertos, ativos, referenciados, com identidade alterada ou metadados incompletos permanecem protegidos. Backups nunca são excluídos automaticamente.

O Full Cleanup é um modo de retenção mais agressivo dentro da mesma autoridade de Housekeeping, não um subsistema de exclusão separado. Ele reutiliza a sessão de operador no servidor e a confirmação de ação permanente, não aceita nenhum caminho de sistema de arquivos selecionado pelo chamador, serializa com a admissão de inicialização/provedor/Heavy e revalida um ciclo de vida totalmente ocioso imediatamente antes da mutação. A release ativa, o estado do SQLite, a autoridade de continuação de agentes Ready, as credenciais/estado do provedor, a autoridade atual de código-fonte/ferramentas e os recursos ambíguos permanecem protegidos. Releases locais inativas comprovadas de rollback são removidas intencionalmente somente por essa operação explícita.

A exclusão baseada em caminhos é limitada ao root helper ativado por socket. Ele reautentica a mesma autoridade do operador, aceita somente um ID de plano canônico exato, exige que o processo do plano de controle mantenha todos os limites de admissão e bloqueia as identidades dos diretórios em quarentena contra substituição pelo usuário de runtime antes da exclusão relativa a descritores. A API sem privilégios não oferece nenhuma operação de caminho arbitrário nem um fallback mais fraco.

A implantação preserva um runtime de rollback e um backup do banco de dados. Publicação, exposição à rede pública e mudanças destrutivas de histórico continuam sendo decisões separadas do proprietário.

## Responsabilidades do operador

- Atualize o SO, ThreadCells, CLIs dos provedores, proxy reverso e camada de autenticação.
- Revise prompts, perfis, adaptadores e repositórios antes de conceder acesso de escrita.
- Mantenha o usuário de runtime e o ambiente de serviço com privilégios mínimos.
- Faça backup e teste a restauração do estado durável.
- Inspecione diffs/resultados antes de merge, implantação ou publicação.
- Preserve controles de acesso por loopback ou proxy autenticado.
- Gire as credenciais dos provedores e substitua o verificador do operador por um processo administrativo seguro.

## Reportar um problema de segurança

Siga [SECURITY.md](../../SECURITY.md). Não inclua credenciais ativas, estado privado ou detalhes públicos de exploração além do que os mantenedores precisam para uma reprodução segura.
