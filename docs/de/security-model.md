---
slug: security-model
source: docs/SECURITY_MODEL.md
source_sha256: sha256:8603412078f4fa286907f6cb2872744dc05494362ae3615e756e20cba8c88bda
---
# Sicherheitsmodell

ThreadCells ist für einen vertrauenswürdigen Linux-Host vorgesehen, der von einer Person oder einem kleinen vertrauenswürdigen Team betrieben wird. Es koordiniert leistungsfähige native Coding-Agents; es ist keine Sandbox für feindselige Benutzer, Prompts, Repositories oder Provider-Plugins.

## Praktische Vertrauensgrenzen

### Host und Laufzeitbenutzer

Alles, was das Betriebssystemkonto von ThreadCells lesen oder ausführen kann, kann für einen nativen Agenten erreichbar sein. Verwenden Sie ein dediziertes Konto, minimale Dateisystemberechtigungen, überprüfte Provider-Installationen und für Automatisierung geeignete Repositories.

Verwaltete Worktrees trennen Schreibende, schirmen sie jedoch nicht ab. Geben Sie dem Laufzeitkonto weder Zugangsdaten noch Host-Zugriff, die ein Agent nicht benötigt.

### Webzugriff

Die gewöhnliche UI und die paketierten Docs implementieren keinen allgemeinen Benutzer-Login. Binden Sie an `127.0.0.1`. Verwenden Sie für gelegentlichen Zugriff einen SSH-Tunnel oder Caddy zusammen mit Authelia für eine authentifizierte HTTPS-URL. Legen Sie den ungeschützten ThreadCells-Port niemals öffentlich offen.

Eine installierte PWA behält dieselbe Netzwerkvertrauensgrenze bei. Ihr Service Worker kann keinen Offline-Betriebszustand bereitstellen und speichert keine APIs, Terminals, Autorisierung, Workflows, Ergebnisse oder Statistics im Cache.

### Lokaler Zugriff

Die Einstellungen benötigen kein separates Passwort. Sensible Aktionen bei Aufforderung im Windows-Dialog bestätigen.

Die Konsole lokal öffnen und denselben Host und Port verwenden. Bei Fehler 403 die Proxy-Einstellungen prüfen.

Nur auf einem vertrauenswürdigen PC oder per SSH-Tunnel nutzen. Lokale Prozesse können ThreadCells steuern. Fernzugriff extern absichern.

### Agentenzugriff

ThreadCells startet Agenten ohne Operatorpasswort. Melden Sie sich vor dem ersten Start beim Anbieter an. Geschützte Änderungen in den Einstellungen erfordern weiterhin eine Autorisierung.

### Provider und importierte Artefakte

Provider-Adapter sind vertrauenswürdige ausführbare Pakete und erfordern eine Operatorprüfung. Provider-/Profil-JSON ist nicht vertrauenswürdige deklarative Eingabe: ausführbare Pfade, Befehle, Shell-Flags, Umgebungen, rohe Geheimnisse, beliebige MCP-Befehle und nicht gewährte Wildcard-Autorität werden abgelehnt.

Verwenden Sie die Anmeldung des Anbieters. Exporte enthalten keine Zugangsdaten.

Terminalbezogene Control-Credentials sind auf den Terminal-/Provider-Prozess begrenzt. ThreadCells startet den langlebigen tmux-Server über einen credential-freien Bootstrap, sodass seine persistente Prozesskommandozeile keine Terminal-Credentials enthält. Diese Credentials bleiben für Prozesse sensibel, die unter demselben vertrauenswürdigen Laufzeitkonto laufen.

### Telegram-Benachrichtigungen

Telegram · `0600`. Token werden außerhalb von SQLite gespeichert und nicht über die API ausgegeben.

Lebenszyklusmeldungen verwenden feste sichere Zusammenfassungen und lassen Prompts, Terminalausgaben, Exception-Bodies, Pfade und Credentials weg. Die externe Zustellung ist für die Workflow-Ausführung fail-open und dauerhaft dedupliziert; das Aktivieren von Benachrichtigungen spielt keine Ereignisse erneut ab, die im deaktivierten Zustand beobachtet wurden.

## Datensensibilität

Datenverzeichnis, Sicherungen und API-Schlüssel schützen. Keine Zugangsdaten protokollieren.

Legen Sie keine Klartext-Operator-/Provider-/Telegram-Geheimnisse in Repositories, Umgebungs-Dumps, Support-Bundles, Telemetrie, Browserspeicher, API-Antworten oder Screenshots ab.

## Destruktive Vorgänge

Housekeeping erfolgt planbasiert und schlägt geschlossen fehl. Unbekannte, nicht lesbare, geöffnete, aktive, referenzierte, identitätsveränderte oder mit unvollständigen Metadaten versehene Ressourcen bleiben geschützt. Backups werden niemals automatisch gelöscht.

Full Cleanup · Vor dem Löschen die Vorschau prüfen und den genauen Plan bestätigen. Neue Pläne erneut bestätigen.

Nur der Linux-Dienst löscht genehmigte Pfade nach Prüfung von Plan und Leerlauf. Freie Pfadangaben sind gesperrt.

Das Deployment bewahrt eine Rollback-Laufzeitumgebung und ein Datenbank-Backup. Veröffentlichung, öffentliche Netzwerkfreigabe und destruktive Verlaufsänderungen bleiben separate Owner-Entscheidungen.

## Verantwortlichkeiten des Operators

- Patchen Sie das Betriebssystem, ThreadCells, Provider-CLIs, Reverse Proxy und Authentifizierungsschicht.
- Prüfen Sie Prompts, Profile, Adapter und Repositories, bevor Sie Schreibzugriff gewähren.
- Halten Sie Laufzeitbenutzer und Dienstumgebung minimal privilegiert.
- Sichern Sie den dauerhaften Zustand und testen Sie dessen Wiederherstellung.
- Prüfen Sie Diffs/Ergebnisse vor Merge, Deployment oder Veröffentlichung.
- Bewahren Sie Loopback- oder authentifizierte-Proxy-Zugriffskontrollen.
- Lokalen Zugriff prüfen und öffentlichen Zugriff ausschließen.

## Sicherheitsproblem melden

Folgen Sie [SECURITY.md](../../SECURITY.md). Nehmen Sie keine aktiven Credentials, keinen privaten Zustand und keine öffentlichen Exploit-Details auf, die über das hinausgehen, was Maintainer für eine sichere Reproduktion benötigen.
