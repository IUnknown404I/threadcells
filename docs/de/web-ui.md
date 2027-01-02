---
slug: web-ui
source: docs/WEB_UI.md
source_sha256: sha256:dd0d8845df9e7183f278a61349a8b59d8d83cfe77ebaa129b8b8c7c7ff6d0a1b
---
# Die Weboberfläche nutzen

Unter **Home** sehen Sie, wo eine Entscheidung ansteht. Über **Agents** geben Sie Anweisungen. In **History** können Sie den Ablauf nachvollziehen. Die Screenshots zeigen Beispieldaten.

Der Ring zeigt den Anteil der aktiven Agenten. Wählen Sie eine Zahl aus, um die zugehörige Liste zu öffnen. Ein aktiver Agent kann gleichzeitig auf Ihre Entscheidung warten und in beiden Gruppen erscheinen.

![Startseite mit Beispielsitzungen und Aktivitätsfiltern](../../web/public/media/screenshots/threadcells-home.webp)

Ohne Sitzungen zeigt die Startseite **Your first task**. Verbinde einen Anbieter, wähle eine Rolle und erstelle eine Sitzung. Für Fragen ohne Dateizugriff kannst du das Projekt überspringen. Öffne die Sitzung unter **Agents** und wähle **Task → Use example → Send task**. Die Antwort erscheint im Terminal, gespeicherte Ergebnisse im Verlauf.

## Eine Sitzung finden oder starten

1. Suchen Sie unter **Home** eine Sitzung oder wählen Sie **Create Session**. Wählen Sie Projekt, Profil, Anbieter und Modell. Für einen Supervisor können Sie getrennte Anbieter für Entwicklung und Review festlegen. Prüfen Sie die [Verbindungen](providers.md).
2. Wählen Sie Sitzungstitel, Projekt, Datum oder Statusübersicht aus, um die Agenten in der Reihenfolge ihrer Erstellung zu sehen. Bei großen Teams kennzeichnen **First** und **Last** den ersten und den letzten hinzugefügten Agenten. Unter **Agents → Sessions** öffnet **Add Agent** ein weiteres Terminal. Gleichnamige Sitzungen haben getrennte Verläufe.
3. Wähle auf der Agentenkarte **Task**, gib deine Anfrage ein und klicke auf **Send task**. Geben Sie dem Agenten unter **Terminal → Workflow Composer** eine Aufgabe. Über **Needs attention** unter **Home** finden Sie Workflows, die auf Ihre Entscheidung warten. Lesen Sie den Grund auf der Agentenkarte und wählen Sie **Continue workflow**.
4. Unter **Agents → Statuses** sehen Sie die Aktivität des Anbieters und den Zustand des Workflows getrennt. Auch ein Agent mit dem Status **Ready** kann einen offenen Workflow haben. Über **Profiles** finden Sie Agenten mit einer bestimmten Rolle.

![Aufgeklappte Beispielsitzung mit drei Agenten](../../web/public/media/screenshots/threadcells-agents.webp)

**Created** gibt die Erstellungszeit der Sitzung an, **Started** die Startzeit des Agenten. Fehlt diese Angabe, zeigt **Last active** die letzte erfasste Aktivität an, sofern vorhanden.

Eine Sitzung kann mehrere Arbeitsverzeichnisse verwenden. Prüfen Sie vor der Durchsicht der Änderungen den Pfad auf der Agentenkarte. Wählen Sie die ID neben **Writer**, um den Agenten mit Schreibrecht zu finden oder seine Details zu öffnen. Bei **Writer unverified** konnte die Konsole das Schreibrecht nicht bestätigen.

## Eine Nachricht senden

Öffnen Sie **Inbox** auf der Karte des Empfängers. Prüfen Sie die Terminal-ID über dem Entwurf. **Enter** fügt eine Zeile ein. Mit **Send** oder **Ctrl/Cmd+Enter** senden Sie die Nachricht. Solange der Agent beschäftigt ist, kann der Status **Pending** bleiben. **Delivered** bestätigt die Zustellung an das Terminal. Ob der Agent fertig ist, sehen Sie an der Aufgabe.

Die Inbox zeigt die letzten 50 Nachrichten mit dem gewählten Status in zeitlicher Reihenfolge. Wenn Sie zum Lesen nach oben scrollen, führt **Jump to latest** zu den neuen Nachrichten. Ältere Aufgaben finden Sie unter **History**.

## Eine Aufgabe oder ein Ergebnis finden

Öffnen Sie **History** an einer Sitzung, um alle Agenten der Sitzung zu sehen, oder direkt an einem Agenten für dessen Terminal. **Current Queue** zeigt laufende Aufgaben, ausstehende Zustellungen und Gründe für Wartezeiten. Unter **History** stehen die jüngsten Ereignisse oben.

![Suche nach delegierten Aufgaben in einer Beispielsitzung](../../web/public/media/screenshots/threadcells-history.webp)

- Geben Sie bis zu 200 Zeichen ein. Die Suche ignoriert Groß- und Kleinschreibung. Sie erfasst Aufgabenvorschauen (bis zu 1.200 Zeichen), Ergebniszusammenfassungen (bis zu 500), Aufgabentypen und Terminal-IDs. Vollständige Berichte und Terminalprotokolle bleiben außen vor.
- Mit **Delegated task** verfolgen Sie eine Übergabe. **Load more history** setzt dieselbe Suche fort. Aktualisieren Sie die Ansicht für spätere Änderungen. **Clear filters** zeigt wieder den gesamten Verlauf der Sitzung oder des Terminals.
- **Show details** zeigt den Workflow, Zustellversuche und das gespeicherte Ergebnis. **Copy result text** kopiert den Bericht, falls vorhanden. In der Inbox kopiert die entsprechende Aktion das Ergebnis als strukturiertes JSON.

Bei **Assign** kann der übergeordnete Agent weiterarbeiten. Bei **Handoff** wartet er auf das Ergebnis des beauftragten Agenten. **Acknowledged** bedeutet, dass der übergeordnete Agent die Übernahme des Ergebnisses bestätigt hat. Lesen und Kopieren ändern diesen Status nicht. Siehe [Workflows und Ergebnisse](workflows-and-results.md).

Unter **Output** sehen Sie den gespeicherten Terminaltext. Nach einer Bereinigung kann das Protokoll fehlen, obwohl die Sitzung noch aufgeführt ist. Prüfen Sie vor dem Löschen den Sitzungsnamen, den Status, ausstehende Aufgaben und die Angaben im Bestätigungsdialog.

## Gespeichertes Textergebnis weiterleiten

Öffne **History** beim ursprünglichen Agenten oder bei der Sitzung. Wähle im Tab **History** die Option **Show details**. Ist ein vollständiges Textergebnis gespeichert, wähle **Forward result** und einen anderen laufenden Agenten derselben Sitzung. Prüfe in **Inbox** den Empfänger, bearbeite den Entwurf, entferne vertrauliche Daten und klicke auf **Send**. Steht die Antwort nur im Terminal, öffne **Inbox** beim Empfänger und füge den benötigten Ausschnitt ein.

Der Empfänger erhält eine Nachricht von dir. Dateien, Schreibrechte und Zuständigkeit für die Aufgabe bleiben unverändert. Probiere die [Review-Übung mit zwei Agenten](first-agent.md) aus.

## Weitere Bereiche

- Unter **Flows** planen Sie wiederkehrende Aufgaben. Verfolgen Sie die einzelnen Läufe unter **Agents**. [Statistics](statistics.md) zeigt den Verbrauch, sofern der Anbieter ihn meldet.
- Wähle beim Erstellen Projekt, Modell und verfügbare Denkstufe. Git-Projekte benötigen einen Commit und einen sauberen Arbeitsbaum. Erstelle den Ablauf nach einem Umzug neu. In Windows kannst du den Projektordner im Explorer wählen.
- **Docs** durchsucht die Anleitungen dieser Version. Unter **Settings → General** wählen Sie die Zeitzone für Zeitstempel mit UTC-Versatz. Die Einstellung gilt für den aktuellen Browser.
- Ordner unter Einstellungen → Projekte verwalten. [Lokaler Zugriff](operator-authorization.md) · [Telegram](telegram-notifications.md). Vor dem Löschen die Vorschau prüfen und den genauen Plan bestätigen. Neue Pläne erneut bestätigen.

## Auf dem Smartphone und mit der Tastatur

Auf schmalen Displays verteilen sich die sechs Bereiche auf zwei Zeilen. Agentenkarten stehen untereinander. Im Verlauf wechseln Sie mit den Pfeiltasten die Registerkarte und schließen das Fenster mit **Esc**. Am Computer öffnen **Alt+1** bis **Alt+6** die Bereiche in der Reihenfolge der Navigation.

Auch die installierte Web-App braucht eine Serververbindung. Die Konsole hat keine allgemeine Anmeldeseite. Binden Sie den Server an die Loopback-Schnittstelle und folgen Sie für andere Geräte der Anleitung zum [Fernzugriff](remote-access.md).
