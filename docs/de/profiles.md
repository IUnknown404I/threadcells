---
slug: profiles
source: docs/PROFILES.md
source_sha256: sha256:781f4982d9b1c254c2ba3d806cf713b53697398f49e61d527cc56625f8e8a0f6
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
| `frontend` | Barrierefreies Formular für Desktop und Mobilgeräte erstellen | Schreibzugriff im Arbeitsbereich |
| `investigator` | Fehlerursache ermitteln und Schritte zur Reproduktion beschreiben | Nur Lesen |

Beim Erstellen einer Sitzung oder Hinzufügen eines Agenten können Sie für jedes der sechs integrierten Profile Anbieter und Modell wählen. Wählen Sie ein für Ihr Konto verfügbares Modell. Die Werkzeuge des Anbieters bestimmen die möglichen Aktionen.

ThreadCells startet Agenten ohne Operatorpasswort. Melden Sie sich vor dem ersten Start beim Anbieter an. Geschützte Änderungen in den Einstellungen erfordern weiterhin eine Autorisierung.

## Profil anpassen

Duplizieren Sie unter **Einstellungen → Profile** ein integriertes Profil. Benennen Sie die Kopie, passen Sie die Anweisungen an und prüfen Sie Werkzeuge und Rechte in der Vorschau. Starten Sie eine kleine Testaufgabe.

Jeder Start speichert die Profilversion. Bestehende Sitzungen behalten ihre Einstellungen. Frühere Profil-IDs ohne Sonderrechte bleiben kompatibel.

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
