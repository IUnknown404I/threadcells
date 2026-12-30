---
slug: web-ui
source: docs/WEB_UI.md
source_sha256: sha256:000a60d735e512a1615b79a9565f3547c098d5f7ee70894045dbccbefc3a11a7
---
# Como usar a interface web

Em **Home**, veja o que precisa da sua atenção. Abra **Agents** para dar instruções e **History** para conferir o que aconteceu. As capturas de tela usam dados de exemplo.

![Página inicial com exemplos de sessões e filtros de atividade](/media/screenshots/threadcells-home.webp)

## Como encontrar ou iniciar uma sessão

1. Em **Home**, procure uma sessão pelo nome ou selecione **Create Session**. Escolha o projeto, o provedor e o perfil do agente. Verifique se a CLI do provedor está pronta.
2. O cartão da sessão mostra os totais por status. Expanda o cartão para ver **First** e **Last**, o primeiro e o último agente adicionados. A lista segue a ordem de criação. Em **Agents → Sessions**, **Add Agent** adiciona um terminal à sessão ativa selecionada. Duas sessões com o mesmo nome mantêm históricos separados.
3. Abra **Terminal → Workflow Composer** para passar uma tarefa ao agente. Selecione **Needs attention** em **Home** para encontrar fluxos que aguardam sua decisão. Leia o motivo no cartão do agente e use **Continue workflow**.
4. Em **Agents → Statuses**, confira separadamente a atividade do provedor e o estado do fluxo. Um agente com status **Ready** ainda pode ter um fluxo aberto. Em **Profiles**, encontre os agentes com uma função específica.

![Exemplo de uma sessão expandida com três agentes](/media/screenshots/threadcells-agents.webp)

## Como enviar uma mensagem

Abra **Inbox** no cartão do destinatário. Confira o ID do terminal acima do rascunho. **Enter** insere uma linha. Use **Send** ou **Ctrl/Cmd+Enter** para enviar. A mensagem pode ficar com o status **Pending** enquanto o agente estiver ocupado. **Delivered** confirma a entrega ao terminal. Consulte a tarefa para verificar se o agente concluiu o trabalho.

A Inbox mostra as últimas 50 mensagens com o status selecionado, da mais antiga à mais recente. Se você rolar para cima para ler, **Jump to latest** volta às novas mensagens. Para consultar tarefas anteriores, use **History**.

## Como encontrar uma tarefa ou um resultado

Abra **History** em uma sessão para consultar todos os agentes ou no cartão de um agente para ver apenas o terminal dele. **Current Queue** mostra o trabalho em andamento, as entregas pendentes e os motivos de espera. A aba **History** mostra os eventos anteriores, começando pelos mais recentes.

![Pesquisa de tarefas delegadas em uma sessão de exemplo](/media/screenshots/threadcells-history.webp)

- Digite até 200 caracteres. A busca ignora maiúsculas e minúsculas e verifica o início da tarefa (até 1.200 caracteres), o resumo do resultado (até 500), o tipo de tarefa e os IDs dos terminais. O texto completo dos relatórios e os logs dos terminais ficam de fora.
- Selecione **Delegated task** para acompanhar uma tarefa delegada. **Load more history** continua a mesma pesquisa. Atualize a lista para incluir mudanças posteriores. **Clear filters** restaura a visão completa da sessão ou do terminal.
- Use **Show details** para conferir o fluxo, as tentativas de entrega e o resultado salvo. **Copy result text** copia o relatório quando disponível. Na Inbox, a ação de copiar um resultado coloca o JSON estruturado na área de transferência.

Com **Assign**, o agente principal pode continuar trabalhando. Com **Handoff**, ele aguarda o resultado do agente que recebeu a tarefa. **Acknowledged** indica que o agente principal confirmou a incorporação do resultado. Ler ou copiar o relatório mantém o status inalterado. Consulte [Fluxos de trabalho e resultados](WORKFLOWS_AND_RESULTS.md).

**Output** mostra o texto salvo do terminal. Após uma limpeza, o log antigo pode ficar indisponível mesmo que a sessão continue na lista. Antes de excluí-la, confira o nome, o status, as tarefas pendentes e os detalhes da confirmação.

## Outras seções

- **Flows** agenda tarefas recorrentes. Acompanhe cada execução em **Agents**. [Statistics](STATISTICS.md) exibe o consumo quando o provedor disponibiliza os dados.
- Em **Docs**, pesquise nos guias incluídos nesta versão. Em **Settings → General**, escolha o fuso horário para datas e horas que incluem o deslocamento em relação a UTC. A preferência vale para o navegador atual.
- **Settings** reúne provedores, perfis, limites e [notificações do Telegram](TELEGRAM_NOTIFICATIONS.md). A [autorização do operador](OPERATOR_AUTHORIZATION.md) protege alterações sensíveis. Confira a prévia em Housekeeping. Full Cleanup pode remover versões usadas para reversão.

## No celular ou com o teclado

Em telas estreitas, as seis seções ficam em duas linhas e os cartões de agentes em uma coluna. No histórico, use as setas para mudar de aba e **Esc** para fechar o painel. No computador, **Alt+1** a **Alt+6** abrem as seções em ordem.

O aplicativo web instalado também precisa de conexão com o servidor. O console não tem uma tela geral de login. Mantenha o servidor na interface local de loopback e siga as orientações de [Acesso remoto](REMOTE_ACCESS.md) para se conectar de outro dispositivo.
