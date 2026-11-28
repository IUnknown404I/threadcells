---
slug: profiles
source: docs/PROFILES.md
source_sha256: sha256:c23e1a8f1490933f05ed80ecf0b194b299fc60d957e19a24d5f216067ffbd32b
---

# Profile

Ein Profil ist eine wiederverwendbare Startrichtlinie für einen Agenten. Es beantwortet: Welcher Anbieter und welches Modell sollen laufen, wie viel Reasoning soll es verwenden, welche Rolle und Anweisungen soll es erhalten und welche Fähigkeiten oder Autorität sind erlaubt?

Die meisten Nutzer sollten mit einem integrierten Profil beginnen und dessen aufgelöste Vorschau prüfen. Für die normale Nutzung müssen Sie kein Roh-JSON verfassen.

## Was ein Profil steuert

Ein aufgelöstes Profil kann Folgendes enthalten:

- Anbieterkonfiguration, Modell und Reasoning-Aufwand;
- eine Rolle wie Supervisor, Entwickler, Reviewer oder Spezialist;
- Anweisungen und Skill-Referenzen;
- erlaubte Tools und MCP-Fähigkeiten;
- Timeouts und Ausführungsverhalten;
- Einschränkungen der Writer- oder Owner-Autorität;
- ob es resident bleiben oder abgegrenzte Arbeit abschließen soll.

Modellleistung und Orchestrierungsrolle sind getrennt. Ein starkes Modell ist nicht automatisch ein Supervisor, und der Name eines Profils bestimmt nicht, wie Kapazität verrechnet wird.

## Integrierte Profile

ThreadCells liefert unveränderliche Profile für häufige Rollen, einschließlich alltäglicher und stärkerer Supervisors, Entwickler, Reviewer, Architektur- und Strategiearbeit, Frontend-/UI-Arbeit sowie eines eng gefassten, vom Owner autorisierten XHigh-Ausführers.

Beispiele:

- `supervisor_terra_medium`: der standardmäßige fortlaufende Orchestrator für gewöhnliche und mittelriskante Workflows; er zerlegt, delegiert, prüft, akzeptiert und integriert.
- `supervisor_sol_medium`: der auf Orchestrierung ausgerichtete Supervisor für riskante, modulübergreifende, architektursensitive oder lebenszyklussensitive Workflows.
- `developer_terra_medium`: routinemäßige, abgegrenzte Implementierung mit geringer Mehrdeutigkeit.
- `developer_terra_high`: wichtige Produktarbeit, schwierige abgegrenzte Defekte und Refactorings sowie öffentliche semantische Qualität.
- `developer_sol_medium`: reasoning-intensive, subsystemübergreifende Arbeit und Arbeit an subtilen Invarianten.
- `reviewer_sol_high`: unabhängige Überprüfung für riskante oder integrierte Änderungen.
- `critical_sol_xhigh_owner`: ein außergewöhnliches Owner-Ausführerprofil mit separater Autoritätsgrenze.

Zum Anpassen eines integrierten Profils können Sie es duplizieren. Ein Paketupdate kann eine neue Revision unter derselben ID aktivieren. Bereits erstellte Startprotokolle behalten die verwendete Revision.

Die Profile Terra, Sol und Luna verwenden GPT-6.1 Terra, GPT-6.2 Sol bzw. GPT-6 Luna. Das Profil `critical_sol_xhigh_owner` verwendet unter der bisherigen ID GPT-6.2 Astra mit einmaliger Freigabe durch den Eigentümer. Benannte Codex-Reviewer erhalten nur Lesezugriff in der Shell. Reguläre benannte Entwicklerprofile dürfen im Arbeitsverzeichnis schreiben.

## Ein Profil auswählen

Verwenden Sie das am wenigsten spezialisierte Profil, das die Aufgabe zuverlässig verantworten kann:

| Aufgabe | Ausgangspunkt |
| --- | --- |
| Kleine abgegrenzte Codeänderung | developer |
| Unabhängige Akzeptanzprüfung | reviewer |
| Mehrere abhängige Arbeitsstränge | supervisor |
| Architektur- oder Migrationsentwurf | Architektur-/Strategie-Spezialist |
| Produkt-UI-Implementierung | Frontend- oder UI/UX-Spezialist |
| Kritische Frontier-Owner-Ausführung | nur Owner-autorisierte XHigh |

Mehr Reasoning und weitergehende Autorität kosten Kapazität und erhöhen die Folgen. Sie sollten die Aufgabe widerspiegeln und nicht zum Standard werden.

Ein Sol-Supervisor impliziert keinen Sol-Entwickler. Er soll routinemäßige Implementierung weiterhin an Terra-Entwickler weiterleiten und `developer_sol_medium` für Arbeiten reservieren, deren Korrektheit von subtiler systemübergreifender Analyse abhängt.

## Wiederholung und Eskalation

ThreadCells klassifiziert fehlgeschlagene Implementierungsversuche, bevor ein weiterer Agent ausgewählt wird:

| Fehlerklasse | Kanonische Reaktion |
| --- | --- |
| `OPERATIONAL_FAILURE` | Eine Wiederholung auf derselben Stufe kann sinnvoll sein. |
| `MECHANICAL_INCOMPLETE` | Eine abgegrenzte Korrektur auf derselben Stufe zulassen. |
| `SEMANTIC_QUALITY_FAILURE` | Implementierungsstufe eskalieren; niemals einen dritten semantischen Versuch auf derselben Stufe durchführen. |
| `BOUNDARY_COMPLEXITY_UNDERESTIMATED` | Einen stärkeren Entwickler auswählen. |
| `CRITICAL_SYSTEMIC_BOUNDARY` | Owner-autorisierten `critical_sol_xhigh_owner` verwenden. |

Der normale Eskalationspfad lautet `developer_terra_medium` → `developer_terra_high` → `developer_sol_medium`. XHigh bleibt wirklich kritischer systemischer Autorität vorbehalten, etwa Sicherheit, Exactly-once-Concurrency, destruktivem Housekeeping, Migrationen oder gefährlicher Wiederherstellung. Bestehende Tests sind notwendige Nachweise, beweisen für sich allein jedoch keine semantische Qualität.

## Aufgelöste Vorschau

Settings → Profiles zeigt sowohl das gespeicherte Artefakt als auch seine **aufgelöste Vorschau**. Verwenden Sie die Vorschau vor dem Start, um nach Anwendung von Standards und Referenzen den tatsächlichen Anbieter, das Modell, Reasoning, Rolle, Tools, Autorität, Timeouts und Anweisungen zu prüfen.

Neue Starts erfassen diese aufgelöste Revision atomar. Wenn Sie das benutzerdefinierte Profil später bearbeiten, entsteht eine weitere unveränderliche Revision; die historische Bedeutung einer bestehenden Sitzung wird nicht umgeschrieben.

Alte Sitzungen, die vor Revisions-Snapshots erstellt wurden, können `legacy/unavailable snapshot` zeigen. ThreadCells erfindet keine vergangene Konfiguration.

## Ein benutzerdefiniertes Profil erstellen

Der sicherste Weg ist:

1. Öffnen Sie Settings → Profiles.
2. Wählen Sie das nächstgelegene integrierte Profil.
3. Duplizieren Sie es.
4. Geben Sie der Kopie einen eindeutigen rollenbasierten Namen.
5. Ändern Sie die kleinstmögliche Zahl an Feldern.
6. Prüfen Sie die aufgelöste Vorschau.
7. Verwenden Sie es für einen abgegrenzten Teststart, bevor Sie die Arbeit ausweiten.

Benutzerdefinierte Änderungen erzeugen Revisionen. Ein von der Historie referenziertes Profil wird deaktiviert, statt destruktiv gelöscht zu werden.

## Spezialisierte und Owner-Autorität

Nicht vertrauenswürdige Importe können keine Owner-Ausführer-, XHigh-, uneingeschränkte oder `danger-full-access`-Autorität erzeugen. Ein authentifizierter Operator darf eine privilegierte benutzerdefinierte Revision nur über die geschützte Control Plane erstellen, und der Server benötigt beim Start weiterhin den anwendbaren Einmal-Owner-Grant.

Das integrierte Profil `critical_sol_xhigh_owner` kann in beiden Web-Startabläufen ausgewählt werden: beim Erstellen einer Sitzung oder beim Hinzufügen eines Agenten zu einer bestehenden Sitzung. Beide zeigen den Block zur außergewöhnlichen Autorität und verlangen eine ausdrückliche Bestätigung sowie die kurzlebige Operator-Entsperrung, bevor eine normale Start-Capability geprägt und verbraucht wird. Add Agent begrenzt diese Capability auf die bestehende Sitzung und das kanonisch geerbte/Projekt-Arbeitsverzeichnis. Der lokale CLI bietet dieselbe Autoritätsklasse über `--owner-xhigh` und interaktive Bestätigung. Keiner dieser Wege erzeugt eine wiederverwendbare API-Umgehung oder autorisiert andere Profile, Child-Terminals oder unabhängige Settings-Änderungen.

## Profile und Kapazität

Ein Top-Level-Supervisor oder eine Owner-Sitzung verbraucht Kapazität für residente Supervisors. Ein delegiertes Child verbraucht einen Work-Context-Slot. Anbieterausführung und schwere Ausführung werden separat nach Aktivität verrechnet, nicht nur, weil ein Profil `supervisor` oder `reviewer` im Namen trägt.

Lesen Sie [Kapazitäts- und Ressourcenmodell](RESOURCE_MODEL.md), bevor Sie die Parallelität für leistungsfähige Profile erhöhen.

## Erweiterter Import und Export

Die CLI stellt das aktuelle Schema und Beispiele bereit:

```bash
threadcells profiles schema
threadcells profiles example
threadcells profiles export
threadcells profiles validate /path/to/profile.json
threadcells profiles import /path/to/profile.json
```

Validieren Sie vor dem Import. Importe verwenden dieselbe Dienstvalidierung wie die UI und können keine ausführbaren MCP-Befehle einführen. Sie können auf installierte Anbieterkonfigurationen und registrierte Capability-Identifier verweisen.

Bearbeiten Sie keine Datenbankzeilen von Hand und kopieren Sie keine privaten Anweisungen, Dateisystempfade, Anmeldedaten oder internen Owner-Zustand in ein öffentliches Profilartefakt.

## Häufige Fehler

- Ein Profil allein nach seinem Modellnamen auswählen.
- Einem alltäglichen Worker Owner-Autorität geben.
- Ein benutzerdefiniertes Profil ohne Prüfung der aufgelösten Vorschau bearbeiten.
- Erwarten, dass eine Bearbeitung bereits laufende Sitzungen verändert.
- Rohwerte von Geheimnissen statt freigegebener Referenzen importieren.
- Ein Profil mit Anbieterinstallation verwechseln; die ausgewählte CLI muss weiterhin bereit sein.

Weiter geht es mit [Workflows und dauerhaften Ergebnissen](WORKFLOWS_AND_RESULTS.md), um zu erfahren, wie Supervisor- und Worker-Profile zusammenarbeiten.
