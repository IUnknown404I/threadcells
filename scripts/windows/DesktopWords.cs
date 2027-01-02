using System;
using System.Collections.Generic;

internal sealed partial class DesktopWindow {
    // Keep the same language order as DesktopSettings.T.
    static readonly Dictionary<string, string> words = new Dictionary<string, string> {
        {"starting", "Starting local server|Запускаем локальный сервер|Lokaler Server startet|Iniciando servidor local|Iniciando servidor local|正在启动本地服务器|ローカルサーバーを起動中"},
        {"loading", "Opening workspace|Открываем рабочее пространство|Arbeitsbereich wird geöffnet|Abriendo espacio de trabajo|Abrindo espaço de trabalho|正在打开工作区|ワークスペースを開いています"},
        {"stopping", "Stopping server|Останавливаем сервер|Server wird beendet|Deteniendo servidor|Parando servidor|正在停止服务器|サーバーを停止中"},
        {"running", "Server running|Сервер работает|Server läuft|Servidor activo|Servidor ativo|服务器运行中|サーバー稼働中"},
        {"stopped", "Server stopped|Сервер остановлен|Server angehalten|Servidor detenido|Servidor parado|服务器已停止|サーバー停止中"},
        {"error", "Server unavailable|Сервер недоступен|Server nicht verfügbar|Servidor no disponible|Servidor indisponível|服务器不可用|サーバーに接続できません"},
        {"view", "Couldn’t open the workspace|Не удалось открыть консоль|Arbeitsbereich nicht verfügbar|No se pudo abrir la consola|Falha ao abrir o console|无法打开工作区|ワークスペースを開けません"},
        {"web", "Check Microsoft Edge WebView2 Runtime or continue in your browser|Проверьте Microsoft Edge WebView2 Runtime или продолжите в браузере|WebView2 Runtime prüfen oder im Browser fortfahren|Comprueba WebView2 Runtime o usa el navegador|Verifique o WebView2 Runtime ou use o navegador|请检查 WebView2 Runtime 或使用浏览器|WebView2 Runtime を確認するか、ブラウザーを使用してください"},
        {"problem", "Check the server log and try again|Проверьте журнал сервера и повторите попытку|Protokoll prüfen und erneut versuchen|Revisa los registros y vuelve a intentarlo|Verifique os registros e tente novamente|请检查服务器日志并重试|ログを確認して再試行してください"},
        {"git", "Install Git for Windows and try again|Установите Git для Windows и повторите попытку|Git für Windows installieren und erneut versuchen|Instala Git para Windows e inténtalo de nuevo|Instale Git para Windows e tente novamente|请安装 Git for Windows 并重试|Git for Windows をインストールして再試行してください"},
        {"open", "Open ThreadCells|Открыть ThreadCells|ThreadCells öffnen|Abrir ThreadCells|Abrir ThreadCells|打开 ThreadCells|ThreadCells を開く"},
        {"start", "Start server|Запустить сервер|Server starten|Iniciar servidor|Iniciar servidor|启动服务器|サーバーを起動"},
        {"stop", "Stop server|Остановить сервер|Server anhalten|Detener servidor|Parar servidor|停止服务器|サーバーを停止"},
        {"restart", "Restart server|Перезапустить сервер|Server neu starten|Reiniciar servidor|Reiniciar servidor|重启服务器|サーバーを再起動"},
        {"settings", "App settings|Настройки приложения|App-Einstellungen|Ajustes de la aplicación|Configurações do aplicativo|应用设置|アプリ設定"},
        {"browser", "Open in browser|Открыть в браузере|Im Browser öffnen|Abrir en navegador|Abrir no navegador|在浏览器中打开|ブラウザーで開く"},
        {"retry", "Try again|Повторить|Erneut versuchen|Reintentar|Tentar novamente|重试|再試行"},
        {"logs", "View logs|Открыть журналы|Protokolle öffnen|Ver registros|Abrir registros|查看日志|ログを開く"},
        {"quit", "Quit ThreadCells|Выйти из ThreadCells|ThreadCells beenden|Salir de ThreadCells|Sair do ThreadCells|退出 ThreadCells|ThreadCells を終了"},
        {"close", "Close ThreadCells?|Закрыть ThreadCells?|ThreadCells schließen?|¿Cerrar ThreadCells?|Fechar ThreadCells?|关闭 ThreadCells？|ThreadCells を閉じますか？"},
        {"tray", "Keep running in tray|Свернуть в трей|Im Infobereich behalten|Minimizar a la bandeja|Minimizar na bandeja|最小化到托盘|トレイに格納"},
        {"explain", "Agents keep working in the tray. Quitting stops the server and closes all terminals.|В трее агенты продолжат работу. При выходе сервер остановится и все терминалы закроются.|Im Infobereich laufen Agenten weiter. Beenden stoppt Server und Terminals.|Los agentes siguen activos en la bandeja. Salir detiene el servidor y los terminales.|Na bandeja os agentes continuam ativos. Sair encerra o servidor e os terminais.|最小化到托盘后智能体继续运行。退出将停止服务器并关闭所有终端。|トレイではエージェントが動作を続けます。終了するとサーバーと端末が停止します。"},
        {"remember", "Remember my choice|Запомнить выбор|Auswahl merken|Recordar mi elección|Lembrar escolha|记住选择|選択を保存"},
        {"cancel", "Cancel|Отмена|Abbrechen|Cancelar|Cancelar|取消|キャンセル"},
        {"agents", "Active agents|Активные агенты|Aktive Agenten|Agentes activos|Agentes ativos|活动智能体|稼働中のエージェント"},
        {"terminals", "Open terminals|Открытые терминалы|Offene Terminals|Terminales abiertos|Terminais abertos|已打开的终端|使用中の端末"},
        {"recovery", "Awaiting recovery|Ожидают восстановления|Wiederherstellung ausstehend|Pendientes de recuperación|Aguardando recuperação|等待恢复|復旧待ち"},
        {"idleStop", "Scheduled tasks pause while the server is off.|Пока сервер выключен, сценарии по расписанию не запускаются|Zeitpläne pausieren, solange der Server aus ist.|Las tareas programadas se pausan con el servidor apagado.|Os agendamentos ficam pausados com o servidor desligado.|服务器停止时，计划任务会暂停。|サーバーの停止中はスケジュールが一時停止します。"},
        {"warning", "All terminals will close. Agents won’t resume automatically. Saved history stays, but unfinished work may be lost. Cancel to let agents finish.|Терминалы закроются. Агенты не возобновят работу автоматически. История сохранится, но незавершённую работу можно потерять. Нажмите «Отмена», чтобы дождаться завершения задач|Alle Terminals werden geschlossen. Agenten starten nicht automatisch neu. Ungespeicherte Arbeit kann verloren gehen.|Se cerrarán los terminales. Los agentes no se reanudarán automáticamente. Puedes perder trabajo sin guardar.|Os terminais serão fechados. Os agentes não retomam automaticamente. O trabalho não salvo pode ser perdido.|终端将关闭，智能体不会自动恢复。未保存的工作可能丢失。|端末は閉じ、エージェントは自動再開しません。未保存の作業は失われる可能性があります。"},
        {"unknown", "Couldn’t check active tasks|Не удалось проверить активные задачи|Aktive Aufgaben unbekannt|No se pudieron comprobar las tareas|Falha ao verificar tarefas|无法检查活动任务|実行中のタスクを確認できません"},
        {"attention", "An agent needs your attention|Агент ждёт вашего решения|Ein Agent benötigt Ihre Hilfe|Un agente necesita tu atención|Um agente precisa da sua atenção|智能体需要您的处理|エージェントが応答を待っています"},
        {"done", "Task completed|Задача выполнена|Aufgabe abgeschlossen|Tarea completada|Tarefa concluída|任务已完成|タスク完了"},
        {"back", "Back|Назад|Zurück|Atrás|Voltar|后退|戻る"},
        {"forward", "Forward|Вперёд|Vorwärts|Adelante|Avançar|前进|進む"},
        {"reload", "Reload|Обновить|Neu laden|Recargar|Recarregar|刷新|再読み込み"}
    };

    string LabelFor(string key) {
        var w = words[key].Split('|');
        return settings.T(w[0], w[1], w[2], w[3], w[4], w[5], w[6]);
    }
}
