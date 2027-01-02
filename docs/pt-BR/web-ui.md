---
slug: web-ui
source: docs/WEB_UI.md
source_sha256: sha256:dd0d8845df9e7183f278a61349a8b59d8d83cfe77ebaa129b8b8c7c7ff6d0a1b
---
# Como usar a interface web

Em **Home**, veja o que precisa da sua atenção. Abra **Agents** para dar instruções e **History** para conferir o que aconteceu. As capturas de tela usam dados de exemplo.

O anel mostra a proporção de agentes ativos. Selecione um número para abrir a lista correspondente. Um agente ativo pode estar aguardando sua decisão e aparecer nos dois grupos.

![Página inicial com exemplos de sessões e filtros de atividade](../../web/public/media/screenshots/threadcells-home.webp)

Se ainda não houver sessões, siga **Your first task** na página inicial. Conecte um provedor, escolha uma função e crie uma sessão. Para uma pergunta sem acesso a arquivos, você pode pular o projeto. Em **Agents**, expanda a sessão e escolha **Task → Use example → Send task**. A resposta aparece no terminal e os resultados salvos ficam no histórico.

## Como encontrar ou iniciar uma sessão

1. Em **Home**, encontre uma sessão ou escolha **Create Session**. Selecione projeto, perfil, provedor e modelo. Com um supervisor, você pode indicar provedores diferentes para desenvolvimento e revisão. Verifique as [conexões](providers.md).
2. Selecione o título da sessão, o projeto, a data ou o resumo de status para ver os agentes em ordem de criação. Em equipes grandes, **First** e **Last** indicam o primeiro e o último agente adicionados. Use **Add Agent** em **Agents → Sessions** para abrir outro terminal. Sessões com o mesmo nome mantêm históricos separados.
3. No cartão do agente, escolha **Task**, digite o pedido e clique em **Send task**. Abra **Terminal → Workflow Composer** para passar uma tarefa ao agente. Selecione **Needs attention** em **Home** para encontrar fluxos que aguardam sua decisão. Leia o motivo no cartão do agente e use **Continue workflow**.
4. Em **Agents → Statuses**, confira separadamente a atividade do provedor e o estado do fluxo. Um agente com status **Ready** ainda pode ter um fluxo aberto. Em **Profiles**, encontre os agentes com uma função específica.

![Exemplo de uma sessão expandida com três agentes](../../web/public/media/screenshots/threadcells-agents.webp)

**Created** indica quando a sessão foi criada e **Started**, quando o agente foi iniciado. Se esse horário estiver ausente, **Last active** mostra a última atividade registrada, quando disponível.

Uma sessão pode usar várias pastas de trabalho. Antes de revisar as alterações, confira o caminho no cartão do agente. Selecione o ID ao lado de **Writer** para localizar o agente com permissão de escrita ou abrir os detalhes dele. **Writer unverified** indica que o console não conseguiu confirmar quem pode escrever.

## Como enviar uma mensagem

Abra **Inbox** no cartão do destinatário. Confira o ID do terminal acima do rascunho. **Enter** insere uma linha. Use **Send** ou **Ctrl/Cmd+Enter** para enviar. A mensagem pode ficar com o status **Pending** enquanto o agente estiver ocupado. **Delivered** confirma a entrega ao terminal. Consulte a tarefa para verificar se o agente concluiu o trabalho.

A Inbox mostra as últimas 50 mensagens com o status selecionado, da mais antiga à mais recente. Se você rolar para cima para ler, **Jump to latest** volta às novas mensagens. Para consultar tarefas anteriores, use **History**.

## Como encontrar uma tarefa ou um resultado

Abra **History** em uma sessão para consultar todos os agentes ou no cartão de um agente para ver apenas o terminal dele. **Current Queue** mostra o trabalho em andamento, as entregas pendentes e os motivos de espera. A aba **History** mostra os eventos anteriores, começando pelos mais recentes.

![Pesquisa de tarefas delegadas em uma sessão de exemplo](../../web/public/media/screenshots/threadcells-history.webp)

- Digite até 200 caracteres. A busca ignora maiúsculas e minúsculas e verifica o início da tarefa (até 1.200 caracteres), o resumo do resultado (até 500), o tipo de tarefa e os IDs dos terminais. O texto completo dos relatórios e os logs dos terminais ficam de fora.
- Selecione **Delegated task** para acompanhar uma tarefa delegada. **Load more history** continua a mesma pesquisa. Atualize a lista para incluir mudanças posteriores. **Clear filters** restaura a visão completa da sessão ou do terminal.
- Use **Show details** para conferir o fluxo, as tentativas de entrega e o resultado salvo. **Copy result text** copia o relatório quando disponível. Na Inbox, a ação de copiar um resultado coloca o JSON estruturado na área de transferência.

Com **Assign**, o agente principal pode continuar trabalhando. Com **Handoff**, ele aguarda o resultado do agente que recebeu a tarefa. **Acknowledged** indica que o agente principal confirmou a incorporação do resultado. Ler ou copiar o relatório mantém o status inalterado. Consulte [Fluxos de trabalho e resultados](workflows-and-results.md).

**Output** mostra o texto salvo do terminal. Após uma limpeza, o log antigo pode ficar indisponível mesmo que a sessão continue na lista. Antes de excluí-la, confira o nome, o status, as tarefas pendentes e os detalhes da confirmação.

## Encaminhar um resultado de texto salvo

Abra **History** no agente de origem ou na sessão. Na guia **History**, selecione **Show details**. Se a tarefa terminou com um resultado de texto salvo, clique em **Forward result** e escolha outro agente em execução na mesma sessão. Confira o destinatário em **Inbox**, edite o rascunho, remova os dados privados e clique em **Send**. Se a resposta estiver apenas no terminal, abra **Inbox** do destinatário e cole o trecho necessário.

O destinatário recebe uma mensagem sua. Os arquivos, as permissões de escrita e a responsabilidade pela tarefa permanecem os mesmos. Experimente o [exercício de revisão com dois agentes](first-agent.md).

## Outras seções

- **Flows** agenda tarefas recorrentes. Acompanhe cada execução em **Agents**. [Statistics](statistics.md) exibe o consumo quando o provedor disponibiliza os dados.
- Ao criar um fluxo, escolha o projeto, o modelo e o nível de raciocínio disponível. Projetos Git precisam de um commit e uma árvore de trabalho limpa. Se mover o projeto, recrie o fluxo. No Windows, escolha a pasta pelo Explorador.
- Em **Docs**, pesquise nos guias incluídos nesta versão. Em **Settings → General**, escolha o fuso horário para datas e horas que incluem o deslocamento em relação a UTC. A preferência vale para o navegador atual.
- Gerencie pastas em Configurações → Projetos. [Acesso local](operator-authorization.md) · [Telegram](telegram-notifications.md). Revise a prévia e confirme o plano antes da exclusão. Confirme novamente se houver alterações.

## No celular ou com o teclado

Em telas estreitas, as seis seções ficam em duas linhas e os cartões de agentes em uma coluna. No histórico, use as setas para mudar de aba e **Esc** para fechar o painel. No computador, **Alt+1** a **Alt+6** abrem as seções em ordem.

O aplicativo web instalado também precisa de conexão com o servidor. O console não tem uma tela geral de login. Mantenha o servidor na interface local de loopback e siga as orientações de [Acesso remoto](remote-access.md) para se conectar de outro dispositivo.
