---
slug: limitations
source: docs/LIMITATIONS.md
source_sha256: sha256:2746df94642ce8915613dff9c69acc5068bf59441bf2568ee1b02861eff7b08a
---
# Aktuelle Einschränkungen

Starte Agenten auf einem Windows-PC (x64-Vorschau), einem Linux-Rechner oder einem Linux-Server.

## Plattform und Umfang

- ThreadCells läuft unter Ubuntu und Debian. Die unsignierte Vorschau für Windows 11 x64 verwendet ConPTY und lokale Festplatten. Verwaltetes MCP für Kimi und die privilegierte Linux-Bereinigung sind unter Windows nicht verfügbar.
- Beim Schließen des Browsers laufen die Agenten weiter. Das Beenden von ThreadCells unter Windows stoppt ihre Prozesse. Der Verlauf bleibt erhalten. Offene Aufgaben starten nicht automatisch neu.
- Eine lokale Control Plane und SQLite-Datenbank koordinieren eine überschaubare Flotte auf einem Host.
- Kapazitätsgrenzen verringern Contention, schaffen jedoch keine harten CPU-/Speicher-Container und garantieren keinen Durchsatz.
- Sehr große Installationen über mehrere Hosts, mit hoher Verfügbarkeit oder horizontaler Skalierung liegen außerhalb des aktuellen Vertrags.

## Vertrauen und Isolation

- Native Agents werden mit dem Betriebssystemzugriff des Laufzeitbenutzers ausgeführt.
- Worktrees isolieren Git-Checkouts, nicht Dateisystem- oder Netzwerksicherheit.
- Provider-Adapter sind vertrauenswürdige ausführbare Pakete.
- Das System ist nicht für feindselige Mandantentrennung oder nicht vertrauenswürdige öffentliche Registrierung ausgelegt.

## Webzugriff

- Die gewöhnliche UI verfügt über keinen eingebauten allgemeinen Benutzer-Login.
- Der Server muss auf Loopback beschränkt bleiben, sofern er nicht durch einen externen authentifizierten HTTPS-Proxy geschützt ist.
- Nur auf einem vertrauenswürdigen PC oder per SSH-Tunnel nutzen. Lokale Prozesse können ThreadCells steuern. Fernzugriff extern absichern.
- Die installierbare PWA ist netzwerkabhängig und stellt keine Offline-Agentensteuerung bereit.

## Provider und Telemetrie

- DeepSeek API und DeepSeek Harness verwenden denselben API-Schlüssel und können keine Shell-Befehle ausführen. Dateiänderungen erfordern ein Entwickler- oder Worker-Profil mit Schreibrecht sowie einen beschreibbaren Arbeitsbereich.
- Die Verfügbarkeit eingebauter Adapter hängt von CLI-Installation, Kompatibilität und Providerauthentifizierung ab.
- Einige Provider können den Authentifizierungszustand nicht nicht-interaktiv melden.
- Nutzungsfelder sind nur vorhanden, wenn der Provider wahrheitsgemäße Telemetrie liefert.
- Statistics ist operative Telemetrie, keine Abrechnung; historische Unbekannte bleiben unbekannt.

## Wiederherstellung und Automatisierung

- Die Wiederherstellung gleicht dauerhaften Zustand mit externen tmux-/Provider-Prozessen ab, kann jedoch einen nicht idempotenten externen Befehl nicht umkehrbar machen.
- Backups und Wiederherstellung erfordern Operator-Disziplin und sollten eingeübt werden.
- Housekeeping lässt mehrdeutige Artefakte absichtlich bestehen.
- Full Cleanup ist maximal nachweislich sichere Freigabe und keine Garantie, dass jede große Datei entbehrlich ist. Es erfordert, dass alle Agenten untätig sind, kann mehrdeutige Tools/Backups/Worktrees aufbewahren und lässt nach erfolgreicher Bereinigung inaktiver Releases absichtlich keinen lokalen Release-Rollback zurück.
- Automatisierung für Veröffentlichung und Remote-Releases gehört absichtlich nicht zum gewöhnlichen lokalen Deployment.

Evaluieren Sie ThreadCells zuerst auf nicht kritischen Repositories, bewahren Sie verifizierte Backups auf und prüfen Sie die Agentenausgabe vor folgenreichen Maßnahmen.
