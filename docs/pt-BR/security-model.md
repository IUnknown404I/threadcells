---
slug: security-model
source: docs/SECURITY_MODEL.md
source_sha256: sha256:8603412078f4fa286907f6cb2872744dc05494362ae3615e756e20cba8c88bda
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

### Acesso local

As configurações não exigem senha separada. Confirme ações sensíveis na janela do Windows quando solicitado.

Abra o console local com o mesmo host e porta. Se houver erro 403, verifique o proxy.

Use um PC confiável ou túnel SSH privado. Processos locais podem controlar o ThreadCells. Proteja o acesso remoto com autenticação externa.

### Acesso dos agentes

O ThreadCells inicia agentes sem senha de operador. Entre na conta do provedor antes do primeiro uso. Alterações protegidas em Configurações exigem autorização.

### Provedores e artefatos importados

Adaptadores de provedores são pacotes executáveis confiáveis e exigem revisão do operador. JSON de provedor/perfil é entrada declarativa não confiável: caminhos executáveis, comandos, flags de shell, ambientes, segredos brutos, comandos MCP arbitrários e autoridade curinga não concedida são rejeitados.

Use o login do provedor. A exportação exclui credenciais.

As credenciais de controle por terminal têm escopo para o processo de terminal/provedor. O ThreadCells inicia o servidor tmux de longa duração por meio de um bootstrap sem credenciais, de modo que sua linha de comando de processo persistente não retenha uma credencial de terminal. Essas credenciais continuam sensíveis para processos executados pela mesma conta de runtime confiável.

### Notificações do Telegram

Telegram · `0600`. Os tokens ficam fora do SQLite e não são enviados pela API.

Mensagens de ciclo de vida usam resumos seguros fixos e omitem prompts, saída de terminal, corpos de exceções, caminhos e credenciais. A entrega externa falha de forma aberta para a execução de fluxos de trabalho e é desduplicada de maneira durável; habilitar notificações não reproduz eventos observados enquanto estavam desativadas.

## Sensibilidade dos dados

Proteja dados, backups e chaves de API. Não registre credenciais.

Não coloque segredos do operador/provedor/Telegram em texto simples em repositórios, dumps de ambiente, bundles de suporte, telemetria, armazenamento do navegador, respostas de API ou capturas de tela.

## Operações destrutivas

O Housekeeping é orientado por plano e falha de forma fechada. Recursos desconhecidos, ilegíveis, abertos, ativos, referenciados, com identidade alterada ou metadados incompletos permanecem protegidos. Backups nunca são excluídos automaticamente.

Full Cleanup · Revise a prévia e confirme o plano antes da exclusão. Confirme novamente se houver alterações.

Só o serviço Linux remove caminhos aprovados após verificar o plano e a inatividade. Caminhos arbitrários são rejeitados.

A implantação preserva um runtime de rollback e um backup do banco de dados. Publicação, exposição à rede pública e mudanças destrutivas de histórico continuam sendo decisões separadas do proprietário.

## Responsabilidades do operador

- Atualize o SO, ThreadCells, CLIs dos provedores, proxy reverso e camada de autenticação.
- Revise prompts, perfis, adaptadores e repositórios antes de conceder acesso de escrita.
- Mantenha o usuário de runtime e o ambiente de serviço com privilégios mínimos.
- Faça backup e teste a restauração do estado durável.
- Inspecione diffs/resultados antes de merge, implantação ou publicação.
- Preserve controles de acesso por loopback ou proxy autenticado.
- Verifique o acesso local e confirme que o console não é público.

## Reportar um problema de segurança

Siga [SECURITY.md](../../SECURITY.md). Não inclua credenciais ativas, estado privado ou detalhes públicos de exploração além do que os mantenedores precisam para uma reprodução segura.
