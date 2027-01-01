---
slug: profiles
source: docs/PROFILES.md
source_sha256: sha256:5ba0d5e686209b3425e22884038f7086f5c2172a94f22b84c04e44aa6c3e26e4
---

# Profile

Beim Erstellen einer Sitzung ist `supervisor` vorausgewählt. Beschreiben Sie das Ziel und wie es geprüft werden soll. Der Supervisor plant die Arbeit, verteilt Aufgaben und prüft die Ergebnisse.

## Rolle wählen

Die Tabelle zeigt, welche Werkzeuge den Rollen zur Verfügung stehen. Die Codex-Sandbox für `supervisor` erlaubt Schreibzugriff im Arbeitsbereich. Die Werkzeuge und Anweisungen der Rolle beschränken den Supervisor jedoch auf das Lesen von Dateien und die Koordination. Alle Änderungen delegiert er an `developer` oder `frontend`.

| Profil | Beispielaufgabe | Zugriff |
| --- | --- | --- |
| `supervisor` | Fehlerbehebung und unabhängige Prüfung koordinieren | Lesen und Koordination |
| `developer` | Fehler beheben und Regressionstest ergänzen | Schreibzugriff im Arbeitsbereich |
| `reviewer` | Änderungen auf Fehler und Testlücken prüfen | Nur Lesen |
| `architect` | Migrationsoptionen vergleichen und Umstellung planen | Nur Lesen |
| UX/UI-Designer (`frontend`) | Den Bestellablauf auf dem Smartphone gestalten, auf Wunsch umsetzen und die Tastaturbedienung prüfen | Schreibzugriff im Arbeitsbereich |
| `investigator` | Fehlerursache ermitteln und Schritte zur Reproduktion beschreiben | Nur Lesen |

Beim Erstellen einer Sitzung oder Hinzufügen eines Agenten können Sie für jedes der sechs integrierten Profile Anbieter und Modell wählen. Wählen Sie ein für Ihr Konto verfügbares Modell. Die Werkzeuge des Anbieters bestimmen die möglichen Aktionen.

Vor dem Start beim Anbieter anmelden. Profile lassen sich bereits vor der CLI-Verbindung speichern.

## Profil anpassen

Unter **Einstellungen → Profile** ein Profil erstellen oder eine Rolle als Vorlage wählen. Namen und Rolle festlegen, Rechte und Anweisungen der Rolle prüfen. Eigene Anweisungen ergänzen, Anbieter und Modell wählen und speichern. Beim Sitzungsstart das eigene Profil auswählen.

Der Editor unterstützt Codex, Claude Code, Gemini CLI, Kimi CLI (Linux), DeepSeek API, DeepSeek Harness und gespeicherte Model API-Verbindungen. Andere CLIs benötigen eigene Agenten. Für gemischte Teams die integrierte Koordinatorrolle nutzen. Laufende Agenten behalten ihre Version.

## Import und Export

Prüfen Sie vor dem Import Schema und Datei. Speichern Sie Zugangsdaten separat.

```bash
threadcells profiles schema
threadcells profiles example
threadcells profiles export
threadcells profiles validate /path/to/profile.json
threadcells profiles import /path/to/profile.json
```

[Kapazitätsgrenzen](resource-model.md) · [Abläufe und Ergebnisse](workflows-and-results.md)
