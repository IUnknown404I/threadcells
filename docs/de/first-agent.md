---
slug: first-agent
source: docs/FIRST_AGENT.md
source_sha256: sha256:927e8084f77cdf41254c101db74cdcc0fa78dc06adac91b4e1891a9f6d5cf338
---
# Dein erstes Projekt und dein erster Agent

Lass ThreadCells nach dem [Schnellstart](getting-started.md) laufen und [verbinde einen Anbieter](providers.md). Lass einen Entwickler die Beispiel-README bearbeiten und anschließend einen Reviewer die Änderungen prüfen. Beim Anbieter können Kosten entstehen.

[Versionshinweise](https://github.com/IUnknown404I/threadcells/releases/tag/v1.2.2-beta) · Erste Aufgabe · [PDF English](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/threadcells-start-en.pdf) · [PDF Русский](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/threadcells-start-ru.pdf)

## Test-Repository anlegen

Öffne ein zweites Terminal auf dem Rechner, auf dem ThreadCells läuft. Führe nur den Block für dein System aus und notiere den absoluten Pfad aus der letzten Zeile. Name und E-Mail-Adresse gelten nur für diesen Beispiel-Commit.

**Windows (PowerShell)**

```powershell
& {
  $project = Join-Path $env:USERPROFILE ("threadcells-first-" + [guid]::NewGuid().ToString("N"))
  git init -q $project
  if ($LASTEXITCODE) { throw "git init failed" }
  $readme = Join-Path $project "README.md"
  Set-Content -LiteralPath $readme -Value "# First project" -Encoding Ascii -ErrorAction Stop
  git -C $project add README.md
  if ($LASTEXITCODE) { throw "git add failed" }
  git -C $project -c user.name=Demo -c user.email=demo@example.invalid commit -qm "First project"
  if ($LASTEXITCODE) { throw "git commit failed" }
  $project
}
```

**Linux (Bash)**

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

## Rolle und Modell auswählen

Nutze `developer` zum Bearbeiten und anschließend `reviewer` zum Prüfen. Wähle ein Modell, auf das dein Konto Zugriff hat. Bei DeepSeek wählst du es aus der Liste. DeepSeek-Agenten können keine Shell-Befehle ausführen. Führe die Git-Prüfung selbst aus.

Beim Erstellen einer Sitzung mit `supervisor` kannst du unter **Anbieter für delegierte Aufgaben** je Rolle Anbieter und Modell wählen. Entwicklung und Review übernehmen zunächst die Auswahl der Koordination und starten erst bei einer Zuweisung.

Registriere nur vertrauenswürdige Repositories. Codex kann deren Einstellungen laden und Hooks ausführen. Unter Windows genehmigt ThreadCells bei `approval_policy = "never"` nur ausgewählte Werkzeuge des mitgelieferten lokalen MCP-Servers automatisch, abhängig von der Rolle des Agenten.

## Projekt registrieren und Sitzung starten

Öffne `http://127.0.0.1:9889`. Richte bei einem entfernten Server zuerst den [SSH-Tunnel](remote-access.md) ein.

1. Wähle unter **Settings → Projects** die Option **Register New Project**. Gib einen Namen ein und füge den Pfad ein. Lass die Option zum Anlegen des Verzeichnisses deaktiviert. Klicke auf **Register project**, prüfe den Pfad und bestätige ihn.
2. Wähle **Home → Create Session**. Wähle einen verfügbaren Anbieter und ein passendes [Profil](profiles.md).
3. Wähle unter **Project** das Testprojekt und prüfe den Pfad. Klicke einmal auf **Create Session**, um das Terminal zu starten. Die Aufgabe sendest du im nächsten Schritt.

## Aufgabe senden

Klappe die neue Sitzung unter **Agents → Sessions** auf, falls sie noch geschlossen ist. Wähle auf der Agentenkarte **Task**, füge den folgenden Auftrag ein und klicke auf **Send task**.

```text
Add a two-line Usage section to README.md. Change only that file.
Leave the change uncommitted. Do not push or deploy.
Report what you changed. I will run the Git checks myself.
```

Verfolge die Antwort im Terminal. Falls der Agent nicht startet, prüfe **Settings → Providers** und die [verfügbare Kapazität](resource-model.md). Bleibt die Aufgabe in der Warteschlange, hilft die [Fehlerbehebung](troubleshooting.md).

## Ergebnis prüfen

Öffne auf der Agentenkarte **History** und wechsle zum Reiter **History**. Unter **Show details** findest du die Aufgabe und ein eventuell gespeichertes Ergebnis. Vergleiche den Bericht mit den Dateien, bevor du die Sitzung löschst.

Gehe zurück zur Agentenkarte und wähle **Copy workspace path** neben **Isolated managed workspace**. Füge in PowerShell den Pfad auf Nachfrage ein. Ersetze in Bash vor dem Ausführen den Beispielpfad. Im ursprünglichen Repository sind möglicherweise keine Änderungen zu sehen.

**Windows (PowerShell)**

```powershell
& {
  $workspace = Read-Host "Workspace path"
  git -C $workspace status --short
  git -C $workspace diff --check
  git -C $workspace diff HEAD -- README.md
}
```

**Linux (Bash)**

```bash
workspace="/replace/with/the/agent/worktree"
git -C "$workspace" status --short
git -C "$workspace" diff --check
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
