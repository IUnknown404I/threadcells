---
slug: first-agent
source: docs/FIRST_AGENT.md
source_sha256: sha256:a7a3cfd2096f3621be520c79ebdeb158984162f3a09a5a93d03f3e0350bd63c3
---
# Dein erstes Projekt und dein erster Agent

Lass einen Agenten eine Beispiel-README bearbeiten und prüfe die Änderung. Lass den Server nach der [Schnelleinrichtung](getting-started.md) laufen. Installiere die [Anbieter-CLI](providers.md) unter dem Benutzerkonto, das ThreadCells ausführt, und melde dich an.

## Test-Repository anlegen

Führe diese Befehle in einem zweiten Terminal auf dem Server aus. Bewahre den absoluten Pfad aus der letzten Zeile auf. Name und E-Mail-Adresse gelten nur für diesen Beispiel-Commit.

```bash
(
  set -e
  project=$(mktemp -d "$HOME/threadcells-first.XXXXXXXX")
  git init -q "$project"
  printf '# First project\n' > "$project/README.md"
  git -C "$project" add README.md
  git -C "$project" -c user.name=Demo -c user.email=demo@example.invalid commit -qm 'First project'
  printf '%s\n' "$project"
)
```

## Projekt registrieren und Sitzung starten

Öffne `http://127.0.0.1:9889`. Richte bei einem entfernten Server zuerst den [SSH-Tunnel](remote-access.md) ein.

1. Wähle unter **Settings → General → Projects** die Option **Register New Project**. Gib einen Namen ein und füge den Pfad ein. Lass die Option zum Anlegen des Verzeichnisses deaktiviert. Klicke auf **Register project**, prüfe den Pfad und bestätige ihn.
2. Wähle **Home → Create Session**. Wähle einen verfügbaren Anbieter und ein passendes [Profil](profiles.md). Nutze beispielsweise `developer_terra_medium`, wenn dein Codex-Konto Zugriff auf das zugehörige Modell hat.
3. Wähle unter **Project** das Testprojekt und prüfe den Pfad. Klicke einmal auf **Create Session**, um das Terminal zu starten. Die Aufgabe sendest du im nächsten Schritt.

## Aufgabe senden

Klappe die neue Sitzung unter **Agents → Sessions** auf, falls sie noch geschlossen ist. Wähle auf der Agentenkarte **Open Workflow Composer**, füge den folgenden Auftrag ein und klicke auf **Send task**.

```text
Add a two-line Usage section to README.md. Change only that file.
Leave the change uncommitted. Do not push or deploy.
Run git diff --check and report the working directory and result.
```

Verfolge die Antwort im Terminal. Falls der Agent nicht startet, prüfe **Settings → Providers** und die [verfügbare Kapazität](resource-model.md). Bleibt die Aufgabe in der Warteschlange, hilft die [Fehlerbehebung](troubleshooting.md).

## Ergebnis prüfen

Öffne auf der Agentenkarte **History** und wechsle zum Reiter **History**. Unter **Show details** findest du die Aufgabe und ein eventuell gespeichertes Ergebnis. Vergleiche den Bericht mit den Dateien, bevor du die Sitzung löschst.

Gehe zurück zur Agentenkarte und wähle **Copy workspace path** neben **Isolated managed workspace**. Ersetze den Beispielpfad und führe die Befehle auf dem Server aus. Im ursprünglichen Repository sind möglicherweise keine Änderungen zu sehen.

```bash
workspace="/replace/with/the/agent/worktree"
git -C "$workspace" status --short
git -C "$workspace" diff HEAD -- README.md
```

Nur `README.md` sollte geändert sein. Prüfe vor der Übernahme, ob du dir den richtigen [verwalteten Worktree](projects-and-worktrees.md) angesehen hast.

## Den Diff an einen zweiten Agenten zur Prüfung schicken

1. Wähle in derselben aktiven Sitzung **Add Agent**. Wähle das Testprojekt, einen verfügbaren Anbieter und ein passendes Profil. Klicke auf **Add** und warte, bis das zweite Terminal bereit ist.
2. Öffne **Inbox** auf der Karte des zweiten Agenten. Prüfe die Terminal-ID. Füge die folgende Anfrage und darunter den geprüften Diff ein. Der zweite Agent hat möglicherweise einen anderen Worktree.
3. Entferne vertrauliche Daten und klicke einmal auf **Send**. **Delivered** bedeutet, dass der Text im Terminal angekommen ist. Lies dort die Antwort und vergleiche sie mit dem Diff.

```text
Review only the README.md diff pasted below. Check that it adds a two-line
Usage section. Report any issue in the terminal. Do not edit files,
run commands or delegate work.
```

Eine Antwort im Terminal ist nicht immer als Ergebnis gespeichert. Wenn ein vollständiges Textergebnis gespeichert ist, öffne **History** beim Agenten oder bei der Sitzung. Wähle im Tab **History** die Option **Show details → Forward result** und einen anderen laufenden Agenten derselben Sitzung. Prüfe den Empfänger und bearbeite den Entwurf in **Inbox**, bevor du auf **Send** klickst. Nur der Text des Entwurfs wird gesendet.

Die Nachricht kommt von dir. Die Schreibrechte bleiben unverändert und es entsteht keine Unteraufgabe. Um eine Aufgabe zu delegieren und das Ergebnis nachzuverfolgen, vergleiche [Assign und Handoff](workflows-and-results.md).
