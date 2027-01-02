---
slug: installation
source: docs/INSTALLATION.md
source_sha256: sha256:7de7b2084c2032ab480d63d69d0b47f620235ccbe860997f4000d7b9a883921b
---

# Installation

Dieser Leitfaden erklärt den unterstützten lokalen Installationsweg und weshalb ThreadCells aus einem verifizierten Kandidaten installiert wird. Wenn du nur die Befehle möchtest, nutze den [Schnellstart](getting-started.md).

## Windows x64 als Vorschau

**[Für Windows 11 x64 herunterladen](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/ThreadCells-1.2.3-beta-windows-x64-preview-setup.exe)** · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/ThreadCells-1.2.3-beta-windows-x64-preview-setup.exe.sha256)

Die Vorschau ist nicht digital signiert. Prüfe vor dem Start die Prüfsumme. Installiere Git for Windows. Lade das Installationsprogramm und die Prüfsummendatei in denselben Ordner.

Öffne PowerShell in diesem Ordner und führe die Prüfung aus. Brich bei Fehlern ab. Eine übereinstimmende Prüfsumme bestätigt die Integrität der Datei, aber nicht die Identität des Herausgebers. Beachte die Sicherheitsrichtlinien deines Geräts.

```powershell
& {
  $file = "ThreadCells-1.2.3-beta-windows-x64-preview-setup.exe"
  $expected = ((Get-Content -LiteralPath "$file.sha256" -Raw -ErrorAction Stop).Trim() -split '\s+')[0]
  $actual = (Get-FileHash -LiteralPath $file -Algorithm SHA256 -ErrorAction Stop).Hash
  if ($expected -notmatch '^[a-f0-9]{64}$' -or $actual -ne $expected) { throw "SHA-256 mismatch" }
  "SHA-256 OK"
}
```

![ThreadCells unter Windows installieren](../assets/windows-installer.png)

1. Starte nach der Prüfung das Setup mit deinem Windows-Konto. Wähle die Sprache und einen leeren Ordner auf einem lokalen Laufwerk. Öffne ThreadCells im Startmenü. Python und ConPTY sind enthalten. Die Konsole läuft ohne WSL, Docker oder Node.js.
2. Öffne **Einstellungen → Allgemein → Projekte**. Registriere ein vertrauenswürdiges Repository mit dem vollständigen lokalen Pfad, etwa `D:\Projects\Storefront`.
3. [Verbinde](providers.md) unter **Einstellungen → Anbieter** Codex, Claude Code, DeepSeek Harness oder DeepSeek API. Die Installation von Codex oder Harness über diese Seite erfordert Node.js und npm. Für die direkte API genügt ein DeepSeek-Schlüssel.
4. Erstelle eine Sitzung mit einem Supervisor, um Aufgaben zu delegieren. Unter **Anbieter für delegierte Aufgaben** kannst du Anbieter und Modell übernehmen oder für Entwicklung und Review getrennt wählen.
5. Starte einen Agenten und prüfe Aufgaben und Ergebnisse im Verlauf.

ThreadCells öffnet ein eigenes Fenster mit der Microsoft Edge WebView2 Runtime. Ein erneuter Start holt dieses Fenster in den Vordergrund. Wähle beim Schließen **Im Infobereich behalten**, damit die Agenten weiterarbeiten, oder **ThreadCells beenden**, um Server und Terminals zu stoppen. Du kannst die Auswahl speichern.

Über das Zahnrad oder einen Rechtsklick auf das Symbol im Infobereich kannst du den Server starten, stoppen oder neu starten und die Konsole im Browser öffnen. In den App-Einstellungen findest du das Verhalten beim Schließen, Sprache, Benachrichtigungen und Startoptionen. Falls die Konsole nicht lädt, prüfe die WebView2 Runtime und öffne die Protokolle in den Einstellungen.

### Daten und Updates

- Daten `%LOCALAPPDATA%\ThreadCells\State`
- Schließe vor dem Update alle Aufgaben ab, beende ThreadCells wie oben beschrieben und sichere Daten und Projekte. Installiere das Update im bisherigen Ordner.
- Bei `/PORTABLE` bleiben die Daten in `ThreadCellsData` neben `app`. Es gibt keine Verknüpfungen. Starte mit `app\ThreadCells.exe` und beende mit `app\ThreadCells.exe --stop`. Die Worktree-Pfade bleiben absolut.
- Unter Einstellungen → Info siehst du deine Version und bei einem Update den Link zu GitHub. Du entscheidest, wann du es installierst.
- Öffne **Uninstall.exe** im Installationsordner. Standardmäßig bleiben Daten erhalten. Bestätigst du die optionale Löschung, entfallen Verlauf, Einstellungen und verwaltete Arbeitsverzeichnisse samt ungespeicherten Änderungen. Externe Projekte und separate Sicherungen bleiben erhalten. Die stille Deinstallation behält die Daten (`/S`)
- Prüfe das VPN für jeden Anbieter. Halte die Konsole lokal
- Wähle einen lokalen Ordner und teste zuerst ein Beispielprojekt

## Linux-Rechner oder Linux-Server

Nutze Ubuntu oder Debian mit einem normalen Benutzerkonto auf deinem Rechner oder Server

## Voraussetzungen

Installiere oder prüfe:

- Python 3.11 oder neuer und `venv`-Unterstützung;
- Git;
- tmux;
- [Node.js 24 mit npm](https://nodejs.org/en/download) und [uv](https://docs.astral.sh/uv/getting-started/installation/) mit Unterstützung für `uv venv --relocatable`.
- gängige POSIX-Dienstprogramme, die von den Release- und Dienstskripten verwendet werden;
- Verbinde vor dem ersten Start eines Agenten einen Anbieter. Für den integrierten DeepSeek-API-Client genügt ein Schlüssel, eine CLI ist nicht erforderlich.

Prüfe die wichtigen Befehle:

```bash
python3 --version
git --version
tmux -V
uv --version
node --version
npm --version
```

ThreadCells kann Adapter registrieren, deren CLIs fehlen. Das ist kein Installationsfehler; nur Provider, die du starten möchtest, müssen bereit sein. Siehe [Provider](providers.md).

## Wo der Zustand liegt

Standardmäßig liegt der operative Zustand unter:

```text
~/.aws/cli-agent-orchestrator/
```

Der historische Verzeichnisname bleibt aus Kompatibilitätsgründen erhalten. Er kann die SQLite-Datenbank, Logs, verwaltete Worktrees, Agentenkontext, Anhänge, Provider-Artefakte und weiteren Laufzeitzustand enthalten. Setze `CAO_HOME_DIR` vor dem ersten Start, um einen anderen absoluten Ort zu wählen.

Die installierte Anwendung und ihr Laufzeitzustand sind verschieden:

- der **Kandidat/die Installation** enthält versionierten Code und statische Web-Assets;
- das **Zustands-Root** enthält die Datenbank, veränderliche Betreiber-Daten und optionale restriktive, ThreadCells-eigene Secret-Dateien wie das Telegram-Bot-Token;
- Provider-CLIs können ihre eigenen Zugangsdaten und Rollout-Historie an anderer Stelle speichern.

Erstelle vor dem Ersetzen einer Installation ein Backup des veränderlichen Zustands. Committe niemals Laufzeitzustand oder Provider-Zugangsdaten.

## Warum ein lokaler Kandidat?

Ein Kandidat ist ein Release-förmiges Verzeichnis, das aus genau einer Source-Revision gebaut wurde. Sein Manifest und seine Prüfsummen lassen dich verifizieren, was laufen wird, bevor eine Installation verändert wird. Staging und Promotion können den alten Kandidaten dann für ein Rollback bewahren.

Diese Disziplin ist bewusster als direkt aus einem sich ändernden Checkout auszuführen, verhindert aber, dass Web UI, Python-Code, Docs und Build-Identität stillschweigend aus unterschiedlichen Revisionen stammen.

## Linux-Archiv installieren

[Linux-Archiv](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/threadcells-1.2.3b0-local.tar.gz) · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/threadcells-1.2.3b0-local.tar.gz.sha256)

Lade beide Dateien in einen leeren Ordner herunter. Öffne dort Bash und führe die Prüfungen aus. Brich bei Fehlern ab. Bei Erfolg überspringst du den Build und fährst in derselben Shell mit der Installationsvorschau fort.

```bash
candidate="$PWD/threadcells-1.2.3b0-local" &&
sha256sum -c threadcells-1.2.3b0-local.tar.gz.sha256 &&
tar -xzf threadcells-1.2.3b0-local.tar.gz &&
python3 "$candidate/scripts/verify_local_candidate.py" --candidate "$candidate"
```

## Kandidaten bauen

Führe die Befehle in einem Checkout ohne lokale Änderungen aus. Mit `--fetch` können npm und uv die Build-Abhängigkeiten herunterladen. Sind beide Caches gefüllt, kannst du diese Option für einen Offline-Build weglassen. Die Installation kann weiterhin Python-Pakete in den festgelegten Versionen herunterladen.

```bash
output="$PWD/threadcells-candidate/$(git rev-parse HEAD)"
python3 scripts/build_local_candidate.py --fetch --output "$output"
candidate=$(find "$output" -maxdepth 1 -type d -name 'threadcells-*-local' -print -quit)
python3 scripts/verify_local_candidate.py --candidate "$candidate"
```

Erwartetes Ergebnis: Der Verifizierer akzeptiert Manifest, Prüfsummen, paketierte Dokumentation und Anwendungsdateien. Installiere keinen Kandidaten, der die Verifizierung nicht besteht.

## Vorschau und Installation

Wähle ein absolutes Präfix, das das Laufzeitkonto ausführen kann. Das Repository-lokale Präfix unten ist für eine Evaluierung praktisch:

```bash
"$candidate/scripts/install-threadcells.sh" --source "$candidate" --prefix "$PWD/.threadcells" --dry-run
"$candidate/scripts/install-threadcells.sh" --source "$candidate" --prefix "$PWD/.threadcells"
```

Der Probelauf kommt absichtlich zuerst. Prüfe Quelle und Ziel, führe dann die tatsächliche Installation aus.

## Installierte CLI verifizieren

```bash
"$PWD/.threadcells/venv/bin/threadcells" info
"$PWD/.threadcells/venv/bin/threadcells" doctor
```

`doctor` prüft die lokalen Werkzeuge und meldet auch eine fehlende Codex-CLI. Du kannst die Konsole trotzdem öffnen. Führe `providers list` nach dem Serverstart aus.

## Lokal starten

```bash
export PATH="$PWD/.threadcells/venv/bin:$PATH"
export THREADCELLS_MCP_SERVER_COMMAND="$PWD/.threadcells/venv/bin/threadcells-mcp-server"
threadcells-server --host 127.0.0.1 --port 9889
```

In einer weiteren Shell:

```bash
curl -fsS http://127.0.0.1:9889/health
"$PWD/.threadcells/venv/bin/threadcells" providers list
```

Öffne `http://127.0.0.1:9889`. Prüfe Settings → About und bestätige, dass Version und Revision dem verifizierten Kandidaten entsprechen.

Lass bei der manuellen Installation den Prozess im Vordergrund laufen. [Deployment](deployment.md) beschreibt den Versionswechsel auf einem bereits eingerichteten Host. Der Schnellstart richtet keine Systemdienste ein.

## Anfangsfehler

- **`python3 -m venv` schlägt fehl:** Installiere das Python-venv-Paket der Distribution.
- **`tmux` fehlt:** Installiere es vor dem Starten von Agenten; die Terminal-Persistenz hängt davon ab.
- **Web-Assets lassen sich nicht bauen:** Nutze die unterstützte Node/npm-Basis, installiere gesperrte Abhängigkeiten und baue den Kandidaten neu.
- **Provider meldet CLI not installed:** Installiere den kanonischen Befehl dieses Providers für den Laufzeitbenutzer oder wähle einen bereits bereiten Provider.
- **Provider ist installiert, aber nicht authentifiziert:** Durchlaufe den eigenen Login-Flow des Providers als Laufzeitbenutzer und wiederhole dann den Preflight.
- **Port 9889 ist belegt:** Stoppe den konkurrierenden lokalen Prozess oder wähle einen anderen Loopback-Port und nutze ihn konsistent.
- **Browser auf einem anderen Rechner kann nicht verbinden:** Das ist bei einem Loopback-Listener erwartet. Nutze [Remotezugriff](remote-access.md).

## Grenzen der Entfernung

Das Entfernen eines Installationspräfixes entfernt nicht sicher den operativen Zustand, Provider-Zugangsdaten, Git-Repositories, Worktrees, Backups oder Dienstdefinitionen. Stoppe ThreadCells, erstelle ein verifiziertes Backup und identifiziere jede dieser Kategorien getrennt. Nutze Housekeeping für berechtigte Laufzeitartefakte; lösche das Zustands-Root nicht rekursiv als Abkürzung zur Deinstallation.

Als Nächstes: [Dein erstes Projekt und dein erster Agent](first-agent.md).
