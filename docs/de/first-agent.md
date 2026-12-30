---
slug: first-agent
source: docs/FIRST_AGENT.md
source_sha256: sha256:3d1afa010d5f605055ec618882889b3a803fe875c672d637d53234c821fcd602
---
# Dein erstes Projekt und dein erster Agent

Lass einen Agenten eine Beispiel-README bearbeiten und prüfe die Änderung. Lass den Server nach der [Schnelleinrichtung](../QUICK_SETUP.md) laufen. Installiere die [Anbieter-CLI](PROVIDERS.md) unter dem Benutzerkonto, das ThreadCells ausführt, und melde dich an.

## 1. Test-Repository anlegen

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

## 2. Projekt registrieren und Sitzung starten

Öffne `http://127.0.0.1:9889`. Richte bei einem entfernten Server zuerst den [SSH-Tunnel](REMOTE_ACCESS.md) ein.

1. Wähle unter **Settings → General → Projects** die Option **Register New Project**. Gib einen Namen ein und füge den Pfad aus Schritt 1 ein. Lass die Option zum Anlegen des Verzeichnisses deaktiviert. Klicke auf **Register project**, prüfe den Pfad und bestätige ihn.
2. Wähle **Home → Create Session**. Wähle einen verfügbaren Anbieter und ein passendes [Profil](PROFILES.md). Nutze beispielsweise `developer_terra_medium`, wenn dein Codex-Konto Zugriff auf das zugehörige Modell hat.
3. Wähle unter **Project** das Testprojekt und prüfe den Pfad. Klicke einmal auf **Create Session**, um das Terminal zu starten. Die Aufgabe sendest du im nächsten Schritt.

## 3. Aufgabe senden

Klappe die neue Sitzung unter **Agents → Sessions** auf. Suche auf der Agentenkarte den Eintrag **Isolated managed workspace** und merke dir den Pfad für die Prüfung. Wähle **Open Workflow Composer**, füge den folgenden Auftrag ein und klicke auf **Send task**.

```text
Add a two-line Usage section to README.md. Change only that file.
Leave the change uncommitted. Do not push or deploy.
Run git diff --check and report the working directory and result.
```

Verfolge die Antwort im Terminal. Falls der Agent nicht startet, prüfe **Settings → Providers** und die [verfügbare Kapazität](RESOURCE_MODEL.md). Bleibt die Aufgabe in der Warteschlange, hilft die [Fehlerbehebung](TROUBLESHOOTING.md).

## 4. Ergebnis prüfen

Öffne auf der Agentenkarte **History** und wechsle zum Reiter **History**. Unter **Show details** findest du die Aufgabe und ein eventuell gespeichertes Ergebnis. Vergleiche den Bericht mit den Dateien, bevor du die Sitzung löschst.

Ersetze den Beispielpfad durch den Pfad zum Worktree des Agenten aus Schritt 3. Führe die Befehle auf dem Server aus. Im ursprünglichen Repository aus Schritt 1 sind möglicherweise keine Änderungen zu sehen.

```bash
workspace="/replace/with/the/agent/worktree"
git -C "$workspace" status --short
git -C "$workspace" diff HEAD -- README.md
```

Nur `README.md` sollte geändert sein. Prüfe die Unterschiede, bevor du die Änderung übernimmst. Versuche als Nächstes, [eine Aufgabe zu delegieren](WORKFLOWS_AND_RESULTS.md), und vergleiche die [verwalteten Worktrees](PROJECTS_AND_WORKTREES.md).
