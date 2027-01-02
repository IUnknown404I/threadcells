---
slug: getting-started
source: QUICK_SETUP.md
source_sha256: sha256:9a19bc1b35bcbee5ee6ff28671d3e2cd52978755869478ab0fad8e1d3e346b09
---
# ThreadCells schnell einrichten

[Versionshinweise](https://github.com/IUnknown404I/threadcells/releases/tag/v1.2.2-beta) · Erste Aufgabe · [PDF English](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/threadcells-start-en.pdf) · [PDF Русский](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/threadcells-start-ru.pdf)

## Windows x64 als Vorschau

**[Für Windows 11 x64 herunterladen](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/ThreadCells-1.2.2-beta-windows-x64-preview-setup.exe)** · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/ThreadCells-1.2.2-beta-windows-x64-preview-setup.exe.sha256)

Die Vorschau ist nicht digital signiert. Prüfe vor dem Start die Prüfsumme. Installiere Git for Windows. Lade das Installationsprogramm und die Prüfsummendatei in denselben Ordner.

Vergleiche den SHA-256-Wert von `Get-FileHash` mit dem ersten Wert der Datei `.sha256`. Brich bei Abweichungen ab.

1. Starte nach der Prüfung das Setup mit deinem Windows-Konto. Wähle die Sprache und einen leeren Ordner auf einem lokalen Laufwerk. Öffne ThreadCells im Startmenü. Python und ConPTY sind enthalten. Die Konsole läuft ohne WSL, Docker oder Node.js.
2. Öffne **Einstellungen → Allgemein → Projekte**. Registriere ein vertrauenswürdiges Repository mit dem vollständigen lokalen Pfad, etwa `D:\Projects\Storefront`.
3. [Verbinde](providers.md) unter **Einstellungen → Anbieter** Codex, Claude Code, DeepSeek Harness oder DeepSeek API. Die Installation von Codex oder Harness über diese Seite erfordert Node.js und npm. Für die direkte API genügt ein DeepSeek-Schlüssel.
4. Erstelle eine Sitzung mit einem Supervisor, um Aufgaben zu delegieren. Unter **Anbieter für delegierte Aufgaben** kannst du Anbieter und Modell übernehmen oder für Entwicklung und Review getrennt wählen.
5. Starte einen Agenten und prüfe Aufgaben und Ergebnisse im Verlauf.

ThreadCells öffnet ein eigenes Fenster mit der Microsoft Edge WebView2 Runtime. Ein erneuter Start holt dieses Fenster in den Vordergrund. Wähle beim Schließen **Im Infobereich behalten**, damit die Agenten weiterarbeiten, oder **ThreadCells beenden**, um Server und Terminals zu stoppen. Du kannst die Auswahl speichern.

Prüfe vor dem Stoppen, Neustarten oder Beenden die Anzahl der Agenten und Terminals. Mit Abbrechen können die Agenten weiterarbeiten. Der Verlauf bleibt erhalten. Ungespeicherte Arbeit kann verloren gehen. Unterbrochene Aufgaben müssen eventuell wiederhergestellt werden und starten nicht automatisch neu.

[Windows x64 als Vorschau](installation.md)

## Linux-Rechner oder Linux-Server

Nutze ein normales Benutzerkonto auf einem vertrauenswürdigen Ubuntu- oder Debian-Server. Installiere Python ab 3.11, Git, tmux, [uv](https://docs.astral.sh/uv/getting-started/installation/) und [Node.js 24 mit npm](https://nodejs.org/en/download). Du kannst die Konsole schon vor der Anmeldung bei einem Anbieter ansehen.

## Repository klonen und Server starten

```bash
git clone --branch v1.2.2-beta https://github.com/IUnknown404I/threadcells.git &&
cd threadcells &&
python3 scripts/quickstart.py --check &&
python3 scripts/quickstart.py
```

Die Prüfung meldet fehlende Programme und einen belegten Port, ohne etwas zu installieren. Der letzte Befehl lädt Abhängigkeiten, baut die Oberfläche und das Python-Paket aus dem aktuellen Commit, prüft die Dateien und installiert sie in `.threadcells`. Der Server läuft im Vordergrund. Systemdienste und Firewall-Regeln bleiben unverändert.

Beende zuvor alle anderen ThreadCells-Server, die dasselbe Datenverzeichnis verwenden. Mit `--install-only` endet der Vorgang nach der Installation. Mit `--port 19889` wählst du einen anderen lokalen Port. Die [Installationsanleitung](installation.md) erklärt den manuellen Build und hilft bei Fehlern.

## Konsole öffnen

Öffne auf dem Server `http://127.0.0.1:9889`. Ersetze auf dem Laptop `user@server` durch dein SSH-Ziel. Lass den Tunnel offen, während du dieselbe Adresse im Browser aufrufst.

```bash
ssh -o ExitOnForwardFailure=yes -N -L 127.0.0.1:9889:127.0.0.1:9889 user@server
```

Prüfe den Server in einem zweiten Terminal. Die Antwort sollte HTTP 200 sein.

```bash
curl -fsS http://127.0.0.1:9889/health
```

Die Konsole hat keine allgemeine Anmeldung. Lass den Server nur lokal lauschen. Weitere Möglichkeiten findest du unter [Fernzugriff](remote-access.md).

## Agenten starten und weiterarbeiten

Ordner unter Einstellungen → Projekte verwalten. Die Einstellungen benötigen kein separates Passwort. Sensible Aktionen bei Aufforderung im Windows-Dialog bestätigen.

[Verbinde](providers.md) unter **Einstellungen → Anbieter** eine CLI wie Codex oder Claude Code. Wähle für ein Cloud-Modell oder einen lokalen Server ohne CLI die Option Model API. In einem gemischten Team kannst du für jede Rolle einen eigenen Anbieter wählen. In [Dein erstes Projekt und dein erster Agent](first-agent.md) lässt du eine Beispiel-README ändern und schickst den Diff an einen zweiten Agenten zur Prüfung. Das [Beispiel zur Delegation](../../examples/threadcells-starter/README.md) zeigt, wie ein Supervisor die Arbeit verteilen kann.

Beende den Server mit `Ctrl-C`. Ein erneuter Aufruf von `python3 scripts/quickstart.py` verwendet die installierte Version. Prüfe unter „Agenten“, welche Terminals in tmux weiterlaufen. Datenbank und Verlauf liegen standardmäßig außerhalb des Repositorys. Sichere sie vor dem [Upgrade](upgrading.md).
