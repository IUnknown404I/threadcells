---
slug: backup-and-restore
source: docs/BACKUP_AND_RESTORE.md
source_sha256: sha256:b01a5cfedfc8f15f83d2cd047ed5d4af80470ff6b0d5a3e71b2751c50fb1a2c9
---
# Backup und Wiederherstellung

Ein nützliches ThreadCells-Backup bewahrt den dauerhaften Koordinationszustand und die Konfiguration, die zu seiner Interpretation nötig ist. Installierter Code und Build-Caches sind gewöhnlich neu erstellbar; Datenbank, operator-eigene Konfiguration und provider-native Nachweise möglicherweise nicht.

## Was wichtig ist

Sichern Sie, soweit zutreffend:

- die ThreadCells-SQLite-Datenbank und ihre zugehörigen SQLite-Dateien;
- Konfiguration und Service-Umgebung, ausgenommen Klartext-Geheimnisse in Ad-hoc-Archiven;
- Datenverzeichnis, Sicherungen und API-Schlüssel schützen. Keine Zugangsdaten protokollieren.
- die Telegram-Bot-Token-Datei, falls konfiguriert, als separat verschlüsselte Zugangsdaten mit erhaltener Inhaberschaft und Modus;
- Agent-Kontext, Anhänge und Logs, die Ihre Aufbewahrungsrichtlinie erfordert;
- Metadaten verwalteter Worktrees und Releases, die zur Interpretation aktiver Arbeit nötig sind;
- die exakten Manifest-/Identitätsdaten des aktiven und des Rollback-Kandidaten;
- externen Provider-Zustand nur nach dessen eigener unterstützter Backup-Richtlinie.

Git-Repositories sollten bereits über ihre eigene Backup-/Remote-Strategie verfügen. Ein ThreadCells-Datenbankbackup ersetzt nicht die Sicherung von Commits.

## Was neu erstellt werden kann

Heruntergeladene Web-Abhängigkeiten, Browser-Revisionen, Package-Caches, temporäre Build-Verzeichnisse und geprüfte Kandidateninhalte lassen sich normalerweise aus Source und Lockfiles neu erzeugen. Vergrößern Sie nicht jedes Backup um Caches, nur weil sie unter Laufzeitpfaden existieren.

## Konsistente Backup-Sequenz

1. Aktive Source-/Kandidatenidentität und aktuellen Servicezustand aufzeichnen.
2. Während des Snapshot-Fensters keine neuen Sitzungen oder Mutationen starten.
3. Den kanonischen Datenbank-Backup-Mechanismus verwenden, statt eine laufende SQLite-Datei blind zu kopieren.
4. SQLite-Integrität auf dem Backup prüfen.
5. Konfiguration und Telegram-Token mit bestehenden Berechtigungen kopieren.
6. Prüfsummen aufzeichnen und das Archiv außerhalb des Live-State-Roots speichern.
7. Testen, ob der vorgesehene Recovery-Prinzipal das Backup auflisten und lesen kann.

Nur auf einem vertrauenswürdigen PC oder per SSH-Tunnel nutzen. Lokale Prozesse können ThreadCells steuern. Fernzugriff extern absichern.

## Prüfung

Prüfen Sie mindestens die kopierte SQLite-Datenbank:

```bash
sqlite3 /path/to/backup.db 'PRAGMA integrity_check;'
```

`ok` · Prüfsumme der Sicherung prüfen.

Ein ungetestetes Backup ist nur eine Hypothese. Üben Sie die Wiederherstellung regelmäßig in einen isolierten Pfad und auf einen lokalen Port.

## Wiederherstellungsreihenfolge

1. Ziel-ThreadCells-Dienst stoppen oder isolieren.
2. Aktuellen fehlgeschlagenen Zustand für forensisches Rollback bewahren.
3. Den exakten kompatiblen Kandidaten installieren oder auswählen.
4. Datenbank und veränderlichen Zustand mit der erwarteten Inhaberschaft des Laufzeitkontos wiederherstellen.
5. Service-Konfiguration wiederherstellen.
6. Falls vorhanden, privates Telegram-Token wiederherstellen (`$CAO_HOME_DIR/secrets/telegram-bot-token`, `0600`).
7. Integritätsprüfungen vor dem Start ausführen.
8. Auf Loopback starten und Health/Build-Identität prüfen.
9. Aktive Workflows, Ergebnisse, Terminals, Projekte, Provider-Preflight und Statistics prüfen, bevor Arbeit wiederholt wird.

Stellen Sie nicht nur die Datenbank wieder her, während Code oder Service-Umgebung nicht übereinstimmen oder veraltet sind. Nehmen Sie nicht an, dass tmux-/Provider-Prozesse konsistent überlebt haben; gleichen Sie jeden Live-Prozess mit dem dauerhaften Sitzungszustand ab.

## Recovery-Validierung

Prüfen Sie nach der Wiederherstellung:

- Settings → About stimmt mit dem vorgesehenen Kandidaten überein;
- `/health` ist erfolgreich;
- Projekte und Sitzungshistorie sind vorhanden;
- zugestellte Ergebnisse bleiben zuordenbar;
- Provider-Verfügbarkeit entspricht der tatsächlichen Installation des wiederhergestellten Laufzeitbenutzers;
- Lokalen Zugriff prüfen und öffentlichen Zugriff ausschließen.
- Telegram meldet den erwarteten sicheren Konfigurationszustand und besteht, falls wiederhergestellt, explizite Verbindungs- und Testnachrichtenprüfungen vor der Aktivierung;
- Statistics-Summen werden ohne Duplizierung erneut abgespielt;
- aktive/Rollback-Releases bleiben korrekt identifiziert.

Backups sind vor automatischem Housekeeping geschützt. Wenden Sie eine separate, geprüfte Aufbewahrungsrichtlinie auf Backup-Speicher an.

Full Cleanup ersetzt keine Backup-Aufbewahrung. Es schützt die kanonische Datenbank und jedes Backup, dessen Entbehrlichkeit nicht nachgewiesen ist, entfernt aber absichtlich jedes inaktive lokale Release und jeden Rollback, der durch vertrauenswürdige Release-Metadaten dargestellt wird. Vergewissern Sie sich vor der Autorisierung, dass jeder benötigte Wiederherstellungspunkt außerhalb der lokalen Release-Menge existiert und auf Integrität geprüft wurde. Danach muss der Operator damit rechnen, dass lokaler Rollback nicht verfügbar ist, bis ein weiteres verifiziertes Release bereitgestellt wird.
