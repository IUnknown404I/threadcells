---
slug: web-ui
source: docs/WEB_UI.md
source_sha256: sha256:000a60d735e512a1615b79a9565f3547c098d5f7ee70894045dbccbefc3a11a7
---
# Die Weboberfläche nutzen

Unter **Home** sehen Sie, wo eine Entscheidung ansteht. Über **Agents** geben Sie Anweisungen. In **History** können Sie den Ablauf nachvollziehen. Die Screenshots zeigen Beispieldaten.

![Startseite mit Beispielsitzungen und Aktivitätsfiltern](/media/screenshots/threadcells-home.webp)

## Eine Sitzung finden oder starten

1. Suchen Sie unter **Home** nach einem Sitzungsnamen oder wählen Sie **Create Session**. Legen Sie Projekt, Anbieter und Agentenprofil fest. Prüfen Sie, ob die CLI des Anbieters einsatzbereit ist.
2. Die Sitzungskarte zeigt die Anzahl je Status. Klappen Sie sie auf, um unter **First** und **Last** den ersten und den letzten hinzugefügten Agenten zu sehen. Die Liste folgt der Erstellungsreihenfolge. Unter **Agents → Sessions** fügt **Add Agent** der ausgewählten aktiven Sitzung ein Terminal hinzu. Gleichnamige Sitzungen haben getrennte Verläufe.
3. Geben Sie dem Agenten unter **Terminal → Workflow Composer** eine Aufgabe. Über **Needs attention** unter **Home** finden Sie Workflows, die auf Ihre Entscheidung warten. Lesen Sie den Grund auf der Agentenkarte und wählen Sie **Continue workflow**.
4. Unter **Agents → Statuses** sehen Sie die Aktivität des Anbieters und den Zustand des Workflows getrennt. Auch ein Agent mit dem Status **Ready** kann einen offenen Workflow haben. Über **Profiles** finden Sie Agenten mit einer bestimmten Rolle.

![Aufgeklappte Beispielsitzung mit drei Agenten](/media/screenshots/threadcells-agents.webp)

## Eine Nachricht senden

Öffnen Sie **Inbox** auf der Karte des Empfängers. Prüfen Sie die Terminal-ID über dem Entwurf. **Enter** fügt eine Zeile ein. Mit **Send** oder **Ctrl/Cmd+Enter** senden Sie die Nachricht. Solange der Agent beschäftigt ist, kann der Status **Pending** bleiben. **Delivered** bestätigt die Zustellung an das Terminal. Ob der Agent fertig ist, sehen Sie an der Aufgabe.

Die Inbox zeigt die letzten 50 Nachrichten mit dem gewählten Status in zeitlicher Reihenfolge. Wenn Sie zum Lesen nach oben scrollen, führt **Jump to latest** zu den neuen Nachrichten. Ältere Aufgaben finden Sie unter **History**.

## Eine Aufgabe oder ein Ergebnis finden

Öffnen Sie **History** an einer Sitzung, um alle Agenten der Sitzung zu sehen, oder direkt an einem Agenten für dessen Terminal. **Current Queue** zeigt laufende Aufgaben, ausstehende Zustellungen und Gründe für Wartezeiten. Unter **History** stehen die jüngsten Ereignisse oben.

![Suche nach delegierten Aufgaben in einer Beispielsitzung](/media/screenshots/threadcells-history.webp)

- Geben Sie bis zu 200 Zeichen ein. Die Suche ignoriert Groß- und Kleinschreibung. Sie erfasst Aufgabenvorschauen (bis zu 1.200 Zeichen), Ergebniszusammenfassungen (bis zu 500), Aufgabentypen und Terminal-IDs. Vollständige Berichte und Terminalprotokolle bleiben außen vor.
- Mit **Delegated task** verfolgen Sie eine Übergabe. **Load more history** setzt dieselbe Suche fort. Aktualisieren Sie die Ansicht für spätere Änderungen. **Clear filters** zeigt wieder den gesamten Verlauf der Sitzung oder des Terminals.
- **Show details** zeigt den Workflow, Zustellversuche und das gespeicherte Ergebnis. **Copy result text** kopiert den Bericht, falls vorhanden. In der Inbox kopiert die entsprechende Aktion das Ergebnis als strukturiertes JSON.

Bei **Assign** kann der übergeordnete Agent weiterarbeiten. Bei **Handoff** wartet er auf das Ergebnis des beauftragten Agenten. **Acknowledged** bedeutet, dass der übergeordnete Agent die Übernahme des Ergebnisses bestätigt hat. Lesen und Kopieren ändern diesen Status nicht. Siehe [Workflows und Ergebnisse](WORKFLOWS_AND_RESULTS.md).

Unter **Output** sehen Sie den gespeicherten Terminaltext. Nach einer Bereinigung kann das Protokoll fehlen, obwohl die Sitzung noch aufgeführt ist. Prüfen Sie vor dem Löschen den Sitzungsnamen, den Status, ausstehende Aufgaben und die Angaben im Bestätigungsdialog.

## Weitere Bereiche

- Unter **Flows** planen Sie wiederkehrende Aufgaben. Verfolgen Sie die einzelnen Läufe unter **Agents**. [Statistics](STATISTICS.md) zeigt den Verbrauch, sofern der Anbieter ihn meldet.
- **Docs** durchsucht die Anleitungen dieser Version. Unter **Settings → General** wählen Sie die Zeitzone für Zeitstempel mit UTC-Versatz. Die Einstellung gilt für den aktuellen Browser.
- Unter **Settings** verwalten Sie Anbieter, Profile, Kapazitäten und [Telegram-Benachrichtigungen](TELEGRAM_NOTIFICATIONS.md). Die [Autorisierung für Betreiber](OPERATOR_AUTHORIZATION.md) schützt sensible Änderungen. Prüfen Sie die Vorschau unter Housekeeping. Full Cleanup kann frühere Versionen für ein Rollback entfernen.

## Auf dem Smartphone und mit der Tastatur

Auf schmalen Displays verteilen sich die sechs Bereiche auf zwei Zeilen. Agentenkarten stehen untereinander. Im Verlauf wechseln Sie mit den Pfeiltasten die Registerkarte und schließen das Fenster mit **Esc**. Am Computer öffnen **Alt+1** bis **Alt+6** die Bereiche in der Reihenfolge der Navigation.

Auch die installierte Web-App braucht eine Serververbindung. Die Konsole hat keine allgemeine Anmeldeseite. Binden Sie den Server an die Loopback-Schnittstelle und folgen Sie für andere Geräte der Anleitung zum [Fernzugriff](REMOTE_ACCESS.md).
