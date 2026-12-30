[English](../../README.md) · [Русский](../ru/README.md) · [简体中文](../zh-CN/README.md) · [Español](../es/README.md) · [Português (Brasil)](../pt-BR/README.md) · **Deutsch** · [日本語](../ja/README.md)

# ThreadCells

![ThreadCells](../assets/threadcells-logo-horizontal.png)

**Betreibe Coding-Agenten als System, nicht als Haufen von Terminals**

Betreibe deine Programmieragenten auf einem Linux-Server. In jeder Sitzung findest du Terminals, Aufgaben und Prüfergebnisse zum Projekt. Wenn ein Agent eine Entscheidung braucht, kannst du seine Frage dort lesen und beantworten.

**[Website](https://iunknown404i.github.io/threadcells/de/)** ·
**[Dokumentation](https://iunknown404i.github.io/threadcells/de/docs/)** ·
**[GitHub](https://github.com/IUnknown404I/threadcells)** ·
**[Schnellstart](getting-started.md)**

![Sitzungen und offene Entscheidungen](../../launch-media/output/screenshots/threadcells-home.png)

Die Videos zeigen die Konsole mit Beispieldaten. [Einen Prüfbericht aus dem Verlauf weiterleiten](../../launch-media/output/demo/threadcells-demo.mp4) · [Vom Handy aus eine Nachricht senden](../../launch-media/output/demo/threadcells-inbox.mp4)

## Konsole starten

Installiere unter Ubuntu oder Debian Git, Python 3.11+, uv, Node.js 24 mit npm und tmux. Führe die Befehle als normaler Benutzer in dem Verzeichnis aus, in dem du das Projekt ablegen möchtest.

```bash
git clone https://github.com/IUnknown404I/threadcells.git &&
cd threadcells &&
python3 scripts/quickstart.py --check &&
python3 scripts/quickstart.py
```

Lass das Terminal geöffnet und rufe `http://127.0.0.1:9889` auf. Bei einem entfernten Server richte zuerst den SSH-Tunnel aus dem [Schnellstart](getting-started.md) ein. Dann [gib einem Agenten eine Aufgabe und schicke den Diff an einen zweiten Agenten zur Prüfung](first-agent.md).

<details>
<summary>Einen Prüfbericht aus dem Verlauf weiterleiten · Vom Handy aus eine Nachricht senden</summary>

![Einen Prüfbericht aus dem Verlauf weiterleiten](../../launch-media/output/demo/threadcells-history.gif)

![Vom Handy aus eine Nachricht senden](../../launch-media/output/demo/threadcells-inbox.gif)

</details>

## Warum ThreadCells

- Gib dem Supervisor eine Aufgabe. Er kann die Arbeit auf mehrere Agenten verteilen und einen Reviewer um eine Prüfung bitten.
- Verfolge die Arbeit im tmux-Terminal. Prüfe in Inbox die Zustellung von Nachrichten und suche in History nach einem gespeicherten Prüfbericht über die Aufgabe oder die Terminal-ID.
- Lege getrennte Grenzen für Provider-Aufrufe, Arbeitskontexte und rechenintensive Aufgaben fest. In Housekeeping siehst du vor der Bereinigung, welche Dateien gelöscht werden.
- Lass dich über Telegram informieren, wenn die Hauptaufgabe abgeschlossen ist, fehlschlägt oder deine Entscheidung erfordert.

| Aufgaben und Prüfberichte | Vorschau der Bereinigung |
| --- | --- |
| ![Koordination, Entwicklung und Prüfung eines Beispielformulars für Zahlungen](../../launch-media/output/screenshots/threadcells-session-workflow.png) | ![Bereinigung und geschützte Dateien im Beispiel](../../launch-media/output/screenshots/threadcells-housekeeping.png) |

[Telegram vor der Einrichtung von Bot und Ziel](../../launch-media/output/screenshots/threadcells-telegram.png)

Beginne mit [Was ist ThreadCells?](overview.md), [Schnellstart](getting-started.md) und [Dein erstes Projekt und dein erster Agent](first-agent.md). Der vollständige öffentliche Leitfaden behandelt [Installation](installation.md), [Kernkonzepte](concepts.md), [Telegram-Benachrichtigungen](telegram-notifications.md), [Remotezugriff](remote-access.md), [Sicherheit](../../SECURITY.md) und [Betrieb](operations.md). Unter **Docs** (`/docs`) findest du die Anleitungen für die installierte Version.

Der [Quellcode der öffentlichen Website](../../website/README.md) baut statische Dateien für GitHub Pages oder anderes statisches Hosting. Provider- und Profilkonfiguration befinden sich unter `/settings/providers` und `/settings/profiles`; die Bereinigungsplanung unter `/settings/housekeeping`.

Für einen bewusst kleinen ersten Durchlauf nutze das [sichere Starterbeispiel](../../examples/threadcells-starter/README.md). Es gibt einem Supervisor, Entwickler und Reviewer eine begrenzte Dokumentationsaufgabe; die Agenten werden nicht gebeten, Zugangsdaten zu verwalten, zu veröffentlichen oder Dienste zu ändern.

```mermaid
flowchart LR
  B[Browser] --> T[ThreadCells server]
  T --> M[tmux]
  M --> A[Native CLI agents]
  A --> W[Managed worktrees]
  T --> S[SQLite state]
  T --> R[Provider / Work / Heavy admission]
  A --> D[Durable results and owner gates]
```

## Sicherheits- und Preview-Status

Die technische Vorschau `0.7.0-alpha` unterstützt einen einzelnen Ubuntu/Debian-Linux-Host, Loopback-first-Zugriff und ein Codex-first-Setup. Native Agenten können mächtige Befehle ausführen; Worktrees sind keine Sicherheits-Sandbox. Siehe vor der Bewertung die [Einschränkungen](limitations.md).

Das öffentliche OCI-Paket `ghcr.io/iunknown404i/threadcells-release-bundle` enthält verifizierte Release-Archive und Nachweise. Es ist ein Distributionsartefakt, kein Docker-Image und kein unterstützter Container-Bereitstellungsmodus; siehe den [Release-Prozess](release-process.md).

## FAQ

**Wird ThreadCells bei der Einrichtung öffentlich erreichbar?** Nein. Beim ersten Start lädt das Skript die Abhängigkeiten herunter, baut und prüft die gewählte Version und startet den Server auf `127.0.0.1`.

**Wie prüfe ich meine Umgebung?** Führe nach dem Schnellstart im Projektverzeichnis `.threadcells/venv/bin/threadcells doctor` aus. Der Befehl prüft die Plattform, Python und lokale Programme, ohne etwas zu installieren.

**Kann ich die UI remote aufrufen?** Ja, während ThreadCells nur auf Loopback lauscht. Nutze einen SSH-Tunnel für gelegentlichen Zugriff oder nach ausdrücklicher Genehmigung des Host-Eigentümers für die Zugriffsgrenze einen authentifizierten Caddy/Authelia-HTTPS-Proxy. Lege den rohen ThreadCells-Port niemals im öffentlichen Internet offen; siehe [Remotezugriff](remote-access.md).

**Kann ich die Web UI als App installieren?** Ja. Die Produktions-UI enthält ein grundlegendes PWA-Manifest und einen konservativen Service Worker. Sie bleibt netzwerkabhängig und cached niemals operative APIs, Autorisierung, Terminals, Workflows oder Statistics.

**Was sollte ich vor der Distribution prüfen?** Behandle Kandidatenmanifest, Prüfsummen, SBOM, Abhängigkeitsreview, Branding-Provenienz, Sicherheitsrichtlinie und Release-Nachweise als Grundlage für die Prüfung. Eine Veröffentlichung muss separat freigegeben werden.

## Issues & Mitwirken

Nutze [GitHub Discussions](https://github.com/IUnknown404I/threadcells/discussions) für Fragen, frühe Ideen und Community-Setups. Nutze den kuratierten Backlog in [GitHub Issues](https://github.com/IUnknown404I/threadcells/issues) für bestätigte, umsetzbare öffentliche Projektarbeit. Lies [den Leitfaden für Mitwirkende](contributing.md) für die schnellen Wege, [die kanonische Issue-Richtlinie](issues.md) für Eignung und Triage und [SECURITY.md](../../SECURITY.md) für die private Meldung von Schwachstellen.

## Maintainer

Erstellt und gepflegt von [Subaev Ruslan](https://github.com/IUnknown404I), mit Beiträgen der ThreadCells-Community.

## Provenienz

ThreadCells ist ein unabhängiger, inoffizieller Downstream des AWS Labs CLI Agent Orchestrator. Es wird nicht von Amazon Web Services gesponsert oder unterstützt. Die ursprüngliche Upstream-Arbeit ist unter der Apache License 2.0 lizenziert; siehe [NOTICE](../../NOTICE), [Provenienz](provenance.md) und [Änderungen gegenüber Upstream](../CHANGES_FROM_UPSTREAM.md).
