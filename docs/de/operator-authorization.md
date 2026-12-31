---
slug: operator-authorization
source: docs/OPERATOR_AUTHORIZATION.md
source_sha256: sha256:88a2eb3b00bb6f98e0d137f930a92e27e061f6fb9905eb1db876dac092d88dab
---

# Operatorautorisierung

Die Operatorautorisierung schützt sensible Control-Plane-Änderungen in Settings. Sie ist vom Zugriff auf die gewöhnliche Web-UI getrennt: Das Durchsuchen von Agenten, Terminals, Dokumenten und Statistiken erfordert nicht das Operatorgeheimnis.

Diese Funktion ist keine Remote-Benutzerauthentifizierung. Halten Sie ThreadCells nur auf Loopback und folgen Sie [Remotezugriff](remote-access.md), wenn ein anderes Gerät Zugriff benötigt.

## Funktionsweise

ThreadCells speichert einen aus dem Geheimnis abgeleiteten Prüfwert. Der Server prüft ihn beim Entsperren der geschützten Einstellungen. Das richtige Geheimnis eröffnet eine kurze Operatorsitzung. Danach werden Änderungen wieder gesperrt.

```text
Verifier configured
      ↓
Settings shows Locked
      ↓ enter operator secret
Unlock operator changes
      ↓
Short-lived authenticated session
      ↓ expires
Locked again
```

Die Mindestlänge des Operatorgeheimnisses beträgt genau **5 Zeichen**. Vier Zeichen werden abgelehnt. Ein längeres, zufällig generiertes Geheimnis wird dringend empfohlen.

## Einen Verifier unter Linux erstellen

Führen Sie den eigenständigen Befehl als administrativer Benutzer aus einem beliebigen lesbaren Arbeitsverzeichnis aus:

```bash
threadcells operator create-verifier --output /etc/threadcells/operator-verifier.json
```

Der Befehl fragt ohne Echo des Geheimnisses ab und schreibt nur den gesalzenen KDF-Verifier. Schützen Sie das enthaltende Verzeichnis vor Änderungen durch das ThreadCells-Dienstkonto und erlauben Sie diesem Konto gleichzeitig, die Datei zu lesen. Eine geeignete Anordnung ist:

```bash
sudo chown root:threadcells /etc/threadcells
sudo chmod 0750 /etc/threadcells
sudo chown root:threadcells /etc/threadcells/operator-verifier.json
sudo chmod 0640 /etc/threadcells/operator-verifier.json
```

Passen Sie den Gruppennamen an das von Ihrer Installation verwendete Dienstkonto an. Jedes Elternverzeichnis im Pfad muss ebenfalls vertrauenswürdig sein: ThreadCells lehnt einen Verifier ab, der über ein dienstkontoeigenes oder für Gruppe/alle beschreibbares Verzeichnis erreicht wird.

Legen Sie das Geheimnis oder Verifier-JSON nicht im Repository, in der Datenbank, in Logs, im Browserspeicher, in Telemetrie oder in einer API-Anfrage außerhalb der Entsperroperation ab.

## Optionaler Operatorzugriff unter Windows

Die Desktop-Installation richtet keinen Operatorzugriff ein. Projekte, normale Agenten und die Konsole funktionieren ohne Verifier. Starten Sie App und Server mit einem Standardkonto.

Für geschützte Einstellungen erstellt die Systemadministration den Verifier mit einer vertrauenswürdig installierten ThreadCells-CLI. Das Ziel muss ein vorhandenes, geschütztes Verzeichnis auf einem lokalen Festplattenlaufwerk sein, etwa `%ProgramFiles%\ThreadCells`. Der Befehl für PowerShell lautet wie folgt.

```powershell
threadcells operator create-verifier --output "$env:ProgramFiles\ThreadCells\operator-verifier.json"
```

Prüfen Sie Datei und übergeordnete Ordner unter **Eigenschaften → Sicherheit → Erweitert**. Nur SYSTEM, die Administratorengruppe oder TrustedInstaller dürfen Eigentümer sein und Änderungen, Ersetzungen oder Berechtigungsänderungen vornehmen. Das Desktopkonto benötigt Lesezugriff. Schreibschutz allein genügt nicht. Verwenden Sie eine reguläre Datei ohne weitere Hardlinks, symbolische Links oder Verzeichnisverknüpfungen.

Setzen Sie `THREADCELLS_OPERATOR_VERIFIER_FILE` in der Umgebung des Standardkontos auf den vollständigen Pfad mit Laufwerksbuchstaben, etwa `C:\Program Files\ThreadCells\operator-verifier.json`. Starten Sie die App neu und prüfen Sie den Status wie unten beschrieben. Der Server verweigert die Freigabe bei Administratorrechten oder nicht überprüfbaren Zugriffsrechten.

Die Linux-Systemwartung einschließlich Full Cleanup bleibt unter Windows gesperrt, auch bei freigeschalteten Einstellungen.

## Den Server konfigurieren

Setzen Sie die absolute Verifier-Referenz in der Serverumgebung:

```bash
THREADCELLS_OPERATOR_VERIFIER_FILE=/etc/threadcells/operator-verifier.json
```

Starten Sie nur den ThreadCells-Server neu und prüfen Sie Settings → General → Operator authorization. Der Zustand sollte **Configured · Locked** sein, nicht **Not configured** oder **Configuration invalid**.

Der Sitzungsendpunkt meldet nur sicheren Zustand:

```bash
curl -s http://127.0.0.1:9889/operator/session
```

Das erwartete Ergebnis enthält vor dem Entsperren `"configured": true` und `"authenticated": false`. Es gibt niemals Verifier-Pfad, Salt, Hash oder Geheimnis zurück.

## Geschützte Änderungen entsperren

Geben Sie in Settings das Geheimnis ein und wählen Sie **Unlock operator changes**. Das standardmäßige authentifizierte Zeitfenster beträgt fünf Minuten. Die UI zeigt den Ablaufzeitpunkt an und kehrt nach Sitzungsende zum gesperrten Zustand zurück.

Geschützte Settings-Aufrufe schlagen im gesperrten Zustand fehl und sind während der authentifizierten Sitzung erfolgreich. Der Browser verwendet das kurzlebige sichere Sitzungscookie des Servers; er speichert das Operatorgeheimnis nicht dauerhaft.

Full Cleanup verwendet exakt dieselbe Autorität. Die Vorschau bleibt als schreibgeschützte Sicherheitsprüfung verfügbar, während die Ausführung die aktuelle Operatorsitzung und die standardmäßige Bestätigung einer dauerhaften Aktion erfordert. Die Bestätigung fragt das Secret nicht erneut ab. Es gibt weder ein separates Cleanup-Secret noch URL-Zugangsdaten, einen Wert im Browserspeicher oder eine dauerhafte Klartextkopie; Ablauf, erneutes Sperren und Rate-Limits bleiben unverändert.

## Das Geheimnis ersetzen

Erstellen Sie einen neuen Verifier an einem temporären administrativen Pfad, validieren Sie Ownership und Berechtigungen und ersetzen Sie dann die konfigurierte Datei atomar; starten Sie ThreadCells neu. Bestehende Operator-Sitzungen sollten nach dem Ersatz als ungültig behandelt werden.

Die aktuelle Web-UI bietet bewusst weder einen unauthentifizierten Remote-Reset noch einen Verifier-Writer in Settings. CLI-Provisionierung hält den Verifier unter Betriebssystem-Ownership und vermeidet die Schaffung eines umfassenderen Sicherheitssystems.

## Owner-XHigh-Start

Das integrierte Profil `critical_sol_xhigh_owner` ist über **Create Session & Spawn Agent**, **Add Agent** für eine bestehende Sitzung und die lokale CLI verfügbar. Beide Web-Abläufe zeigen dieselbe Warnung zur außergewöhnlichen Autorität, verlangen ausdrückliche Bestätigung und eine entsperrte Operator-Sitzung, prägen eine kurzlebige revisions-/scope-gebundene Einmal-Capability und verbrauchen sie über den normalen Startpfad. Add Agent bindet die Capability an die bestehende Sitzung und ihr kanonisch aufgelöstes Arbeitsverzeichnis; der Operator kann keinen beliebigen Ersatzpfad eingeben.

Der lokale CLI-Pfad erfordert `--owner-xhigh` und eine ausdrückliche interaktive Bestätigung. Er prägt und verbraucht dieselbe Klasse von Einmal-Capability über Loopback. Es gibt keine wiederverwendbare Bypass-/Header-Abkürzung: Ein fehlendes Kontrollkästchen/eine fehlende Bestätigung, fehlendes oder falsches Operatorgeheimnis, nicht passender Scope oder wiederverwendeter Grant schlägt fehlgeschlossen fehl. Der authentifizierte Webclient erhält die undurchsichtige Capability genau einmal und ausschließlich zum Ausführen des passenden Starts; das Operatorgeheimnis wird nie zurückgegeben. Keiner der beiden Werte wird in Agenten-/Sitzungsmetadaten, Anbieterprompts, Terminaltranskripte, Logs oder Browserspeicher kopiert. Diese Startpfade autorisieren weder Childs noch schwächen sie geschützte Settings-Mutationen.

## Fehlerbehebung

- **Not configured:** Die Umgebungsvariable fehlt oder ist leer. Bestätigen Sie, dass sie den tatsächlichen Serverprozess erreicht, und starten Sie dann neu.
- **Configuration invalid:** Prüfen Sie die Serverlogs auf den sicheren Validierungsgrund. Prüfen Sie JSON-Schema, absoluten Pfad, Lesbarkeit, Owner, Modus und jedes Elternverzeichnis. Erstellen Sie einen gültigen Verifier nicht neu, nur um ein Pfad- oder Ownership-Problem zu verbergen.
- **Correct secret rejected:** Stellen Sie sicher, dass Generator und Server dieselbe Verifier-Datei verwenden und kein alter Serverprozess noch läuft.
- **Unlock succeeds then immediately locks:** Bestätigen Sie, dass Browser-Cookies akzeptiert werden und die Systemuhr korrekt ist.
- **Unlock works locally but protected changes fail through an HTTPS proxy:** Setzen Sie `THREADCELLS_TRUSTED_PROXY_ORIGINS` in der ThreadCells-Dienstumgebung auf den exakten öffentlichen HTTPS-Origin (zum Beispiel `https://threadcells.example.com`) und starten Sie dann neu. Fügen Sie keine Pfade, Wildcards oder nicht authentifizierten Origins hinzu.
- **Verifier creation fails in an unrelated directory:** Verwenden Sie einen aktuellen ThreadCells-Build. Der eigenständige Befehl darf kein arbeitsverzeichnislokales `.env` prüfen.

Siehe [Sicherheitsmodell](security-model.md) für die umgebenden Vertrauensannahmen.
