---
slug: providers
source: docs/PROVIDERS.md
source_sha256: sha256:5c5c0fc6dfd230243fc54ca7eca6fa66238d6dcb6a21df3a7d2f9ac18e427f0f
---

# Anbieter

Öffnen Sie **Settings → Providers** und wählen Sie eine Verbindung. Codex, Claude Code und DeepSeek Harness starten eine CLI auf dem Rechner, auf dem ThreadCells läuft. Der integrierte Client für [DeepSeek API](https://api-docs.deepseek.com/) verbindet sich direkt mit DeepSeek und benötigt keine CLI.

[Lokaler Zugriff](operator-authorization.md) · Die Einstellungen benötigen kein separates Passwort. Sensible Aktionen bei Aufforderung im Windows-Dialog bestätigen.

Für ein unterstütztes Abo die offizielle CLI-Anmeldung nutzen. Ohne CLI unter Model API einen Cloud-Dienst mit Modell-ID und separat abgerechnetem API-Schlüssel oder Ollama, LM Studio bzw. einen lokalen Chat-Completions-Server mit Werkzeugaufrufen wählen. Basisadresse z. B. `http://127.0.0.1:11434/v1`. Der Test sendet keine Projektdateien. Beim Start das Modell je Rolle auswählen.

Suche nach Produkt oder Unternehmen. ChatGPT findet Codex, Google findet Gemini CLI. Bestätigte Verbindungen stehen oben. Zeigt die CLI keinen Anmeldestatus an, prüfe dein Konto im Terminal. Wähle für OpenRouter oder Ollama OpenCode und gib die vollständige Modell-ID aus `opencode models` ein. Verwaltete Kimi-CLI-Sitzungen erfordern Linux. Verwende für Neuinstallationen von Amazon Q die Kiro CLI.

![Anbieter in ThreadCells einrichten](../assets/provider-connections.png)

## Antigravity CLI (Preview)

Installiere [Google Antigravity CLI](https://antigravity.google/docs/cli/) auf dem ThreadCells-Rechner und führe `agy login` aus. Prüfe die Verbindung unter Anbieter. Eine temporäre [ACP](https://antigravity.google/docs/ide/extensions/acp/)-Sitzung lädt Modelle und Denkstufen ohne Aufgabe. Aktualisiere die Liste nach 15 Minuten oder einem Kontowechsel. Vor der ersten Aufgabe wird die Auswahl erneut geprüft.

Beginne mit einem Testprojekt. Der Adapter fordert eine Sandbox und für Leserollen den Plan-Modus an. Der Schutz hängt vom System und den CLI-Einstellungen ab. Manuelle Freigaben werden abgelehnt. Unterbrochene Sitzungen werden nicht automatisch fortgesetzt.

## CLI installieren und anmelden

**Install from official source** lädt auf unterstützten Systemen eine festgelegte Version in ein eigenes ThreadCells-Verzeichnis. Für Codex und Harness benötigt diese Installation Node.js und npm. Liegt die CLI bereits im `PATH`, verwenden Sie das Betriebssystemkonto, unter dem ThreadCells läuft.

Öffnen Sie für [Codex](https://developers.openai.com/codex/cli/) oder [Claude Code](https://code.claude.com/docs/en/setup) das Anmeldefenster, falls verfügbar. Andernfalls führen Sie auf dem ThreadCells-Rechner den angezeigten Befehl aus, meist `codex login` ([Anleitung zur Anmeldung](https://developers.openai.com/codex/auth/)) oder `claude auth login`. Wählen Sie danach **Check connection**. Claude Code bittet bei genehmigungspflichtigen Aktionen um Bestätigung.

## DeepSeek-Verbindungen und Berechtigungen

Die Vorabversion von [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (`deepseek_harness`) erfordert `@deepseek-ai/dsh` in Version `0.4.0-rc.2`. Der integrierte Adapter `deepseek_api` funktioniert unabhängig von Harness.

Beide Verbindungen verwenden denselben [DeepSeek-API-Schlüssel](https://platform.deepseek.com/api_keys). Beim Speichern und über **Check key and balance** fragt ThreadCells die verfügbaren Modelle und, sofern gemeldet, das Guthaben ab. Dabei wird keine Chatnachricht gesendet. Der gespeicherte Schlüssel wird nicht mehr angezeigt. Ein Austausch oder eine Löschung betrifft beide Verbindungen bei künftigen Starts.

ThreadCells merkt sich eine erfolgreiche DeepSeek-Prüfung fünf Minuten lang. Wird erneut **Not checked** angezeigt, prüfen Sie die Verbindung noch einmal, um die Modellliste zu aktualisieren.

Unter Windows schützt DPAPI den lokalen Schlüssel. Unter Linux liegt er in einer Datei mit den Rechten `0600`. Ein Schlüssel aus `THREADCELLS_DEEPSEEK_API_KEY` oder `DEEPSEEK_API_KEY` hat Vorrang und muss in der Serverumgebung geändert werden.

Beide DeepSeek-Verbindungen bieten keinen Shell-Zugriff. Nur die Rollen `developer` und `worker` mit Schreibzugriff und Berechtigung für `fs_write` dürfen Dateien im eigenen Arbeitsbaum ändern.

## Anbieter und Modell je Rolle

Beim Erstellen einer Sitzung oder Hinzufügen eines Agenten können Sie für jedes der sechs integrierten Profile Anbieter und Modell wählen. Wählen Sie ein für Ihr Konto verfügbares Modell. Die Werkzeuge des Anbieters bestimmen die möglichen Aktionen.

Öffnen Sie bei einer neuen Supervisor-Sitzung **Providers for delegated tasks**. Verwenden Sie zum Beispiel Codex für die Koordination, DeepSeek API für die Entwicklung und Claude Code für die Prüfung. Unveränderte Rollen übernehmen Anbieter und Modell des Supervisors. Die Agenten starten bei der Delegation.

Codex und Claude Code verwenden die Modell-ID Ihres Kontos oder das Standardmodell der CLI. Wählen Sie bei DeepSeek ein Modell aus der Liste. Prüfen Sie nach Änderungen die Verbindung und aktualisieren Sie die Liste im Startformular. Eine einsatzbereite Verbindung garantiert keinen Zugriff auf jedes Modell. Modell und Denkaufwand gelten für den neuen Agenten. Starten Sie zum Wechseln einen weiteren Agenten. Speichern Sie häufige Einstellungen unter Settings → Profiles. ThreadCells fragt Codex CLI nach Modellen und Denkstufen. Ist die Liste nicht verfügbar, kennzeichnet ThreadCells die Daten aus dem lokalen Cache. Der Denkaufwand lässt sich auch bei kompatiblen Claude Code- und DeepSeek-Modellen wählen. Höhere Stufen können Zeit und Kosten erhöhen.

Die Modellauswahl nutzt lokale CLI-Einstellungen, zwischengespeicherte Einträge und unterstützte Aliasse. Der Zugriff hängt vom Tarif ab. Bei leerer Liste kannst du die CLI-Vorgabe verwenden oder die genaue ID aus der CLI eingeben. Wähle für Model API eine gespeicherte Verbindung. Wenn du sie löschst, ersetze sie vor dem nächsten Start in allen betroffenen Profilen.

## Integrierte Anbieter

Unter **Other providers and adapter settings** finden Sie die vollständige Liste. Die Tabelle nennt die Befehle externer CLIs. Die folgenden Shell-Prüfungen gelten für Installationen im `PATH`.

| Anbieter | CLI oder integrierter Client |
| --- | --- |
| Amazon Q Developer | `q` |
| Claude Code | `claude` |
| Codex | `codex` |
| DeepSeek API | Integrierter HTTP-Client |
| Model API | Integrierter HTTP-Client |
| DeepSeek Harness | `dsh` |
| Antigravity CLI | `agy` |
| Gemini CLI | `gemini` |
| GitHub Copilot CLI | `copilot` |
| Kimi CLI | `kimi` |
| Kiro CLI | `kiro-cli` |
| OpenCode CLI | `opencode` |

## Kompatibilitätsmatrix

Diese Matrix beschreibt den Adaptervertrag in diesem Release; sie verspricht nicht, dass jede externe CLI-Version oder jedes Konto auf einem bestimmten Host bereit ist. **Unterstützt** bedeutet, dass der Adapter die Fähigkeit direkt implementiert, **Bedingt** bedeutet, dass das Verhalten von Anbieter-CLI oder Sitzungsmodus abhängt, und **Nicht gemeldet** bedeutet, dass ThreadCells die Daten nicht erfindet.

| Anbieter | Start/Abbruch | Fortsetzen und Persistenz | Strukturierter Abschluss | Nutzungstelemetrie | Modell-/Reasoning-Steuerung | Bereitschaftsprüfung |
| --- | --- | --- | --- | --- | --- | --- |
| Codex | Unterstützt | Bedingtes Fortsetzen; unterstützte Persistenz | Bedingt | Unterstützte anbietereigene Tokenfelder | Unterstützt | Befehl, Version und Authentifizierung |
| Claude Code | Unterstützt | Bedingt | Bedingt | Bedingte anbietereigene Felder | Modell und unterstützte Denkstufen | Befehl, Version und Authentifizierung |
| DeepSeek API | Unterstützt | Nicht unterstützt | Bedingt | Bedingt | Modell und unterstützte Denkstufen | Schlüsselprüfung |
| Model API | Unterstützt | Nicht unterstützt | Bedingt | Bedingt | Gespeicherte Verbindung | Test des Werkzeugaufrufs beim Speichern |
| DeepSeek Harness | Unterstützt | Nicht unterstützt | Bedingt | Bedingt | Modell und unterstützte Denkstufen | DSH-Version und Schlüsselprüfung |
| Amazon Q Developer | Unterstützt | Bedingt | Bedingt | Nicht gemeldet | Bedingt | Befehl und Version; Authentifizierung nicht geprüft |
| Antigravity CLI | Bedingt | Nein | Bedingt | Nicht gemeldet | Modelle und Denkstufen | Version und Modellzugriff |
| Gemini CLI | Unterstützt | Bedingt | Bedingt | Nicht gemeldet | Bedingt | Befehl und Version; Authentifizierung nicht geprüft |
| GitHub Copilot CLI | Unterstützt | Bedingt | Bedingt | Nicht gemeldet | Bedingt | Befehl und Version; Authentifizierung nicht geprüft |
| Kimi CLI | Unterstützt | Bedingt | Bedingt | Nicht gemeldet | Bedingt | Befehl und Version; Authentifizierung nicht geprüft |
| Kiro CLI | Unterstützt | Bedingt | Bedingt | Nicht gemeldet | Bedingt | Befehl und Version; Authentifizierung nicht geprüft |
| OpenCode CLI | Unterstützt | Bedingt | Bedingt | Nicht gemeldet | Bedingt | Befehl und Version; Authentifizierung nicht geprüft |

Codex ist der Referenz- und Release-Akzeptanzanbieter. Andere integrierte Adapter bleiben nutzbar, wenn ihr öffentlicher Preflight startbar ist; anbietereigenes Verhalten und Authentifizierung können jedoch variieren. Die Live-Fähigkeitsansicht in Settings ist für einen installierten Build maßgeblich.

Die Tests prüfen die Rollenzuweisung mit simulierten Modellantworten, ohne Guthaben zu verbrauchen. Sie bestätigen weder den Modellzugriff noch das Guthaben eines echten Kontos.

## Verfügbarkeitsbezeichnungen

ThreadCells normalisiert den Preflight in fünf bedienerorientierte Zustände:

- **Bereit** (`INSTALLED_AND_READY`): installiert, kompatibel und authentifiziert, wenn die Authentifizierung geprüft werden kann.
- **Authentifizierung erforderlich** (`INSTALLED_NOT_AUTHENTICATED`): Der Befehl existiert, aber der Anbieter meldet, dass eine Anmeldung erforderlich ist.
- **Installiert, aber nicht funktionsfähig** (`INSTALLED_BUT_UNHEALTHY`): installiert, aber inkompatibel oder die Integritäts-/Versionsprüfung schlägt fehl.
- **CLI nicht installiert** (`NOT_INSTALLED`): Die kanonische ausführbare Datei wurde für den ThreadCells-Laufzeitbenutzer nicht gefunden.
- **Bereitschaft nicht geprüft** (`UNKNOWN`): installiert und nicht als nicht verfügbar nachgewiesen, aber der Anbieter kann Authentifizierung oder Bereitschaft nicht interaktiv sicher prüfen.

Ein nicht geprüfter Anbieter kann startbar bleiben, wenn sein Befehl installiert und kompatibel ist und nur der Authentifizierungsstatus unbekannt ist. Ein Start kann dennoch an einer anbietereigenen Anmeldeaufforderung scheitern; prüfen Sie sein Terminal und schließen Sie die Anbieter-Authentifizierung außerhalb von ThreadCells ab.

## Sicht des Laufzeitbenutzers prüfen

### Windows (PowerShell)

Öffnen Sie PowerShell mit demselben Windows-Konto, unter dem ThreadCells läuft. Prüfen Sie Pfad, Version und Anmeldestatus der CLI. Für Codex verwenden Sie diese Befehle.

```powershell
& {
  $codex = Get-Command codex -CommandType Application -ErrorAction Stop
  $codex.Source
  & $codex.Source --version
  & $codex.Source login status
}
```

ThreadCells startet die native Programmdatei direkt. Wenn Sie Codex über npm installiert haben, findet ThreadCells die Datei im Paket neben `codex.cmd`. Ein Shell-Alias allein reicht nicht aus. Verwaltetes MCP für Kimi erfordert Linux.

### Linux (Bash)

Welche Anbieter verfügbar sind, hängt vom Benutzerkonto ab, unter dem ThreadCells läuft. Lassen Sie nach dem Schnellstart den Server laufen und öffnen Sie mit demselben Konto ein zweites Terminal im geklonten Repository. Prüfen Sie Anbieter und lokale Werkzeuge mit der installierten CLI.

```bash
"$PWD/.threadcells/venv/bin/threadcells" providers list
"$PWD/.threadcells/venv/bin/threadcells" doctor
```

Prüfen Sie dann als Laufzeitbenutzer die erwartete Binärdatei und ihre Version. Für Codex:

```bash
command -v codex
bash -lc 'command -v codex'
codex --version
codex login status
```

Wenn sich die Pfade unterscheiden oder die zweite Prüfung fehlschlägt, machen Sie die CLI in der Bash-Anmeldeshell für tmux verfügbar. Öffnen Sie ein neues Terminal und wiederholen Sie beide Prüfungen vor dem Start eines Agenten.

Verwenden Sie den eigenen Statusbefehl des Anbieters, sofern vorhanden. Kopieren Sie keine persönlichen Anbieter-Anmeldeverzeichnisse in das Dienstkonto. Authentifizieren Sie dieses Konto über den unterstützten Ablauf des Anbieters.

## Fähigkeiten sind anbieterspezifisch

Adapter deklarieren, ob Fortsetzen, strukturierter Abschluss, Modellauswahl, Reasoning-Steuerung, Sitzungspersistenz und Nutzung unterstützt, bedingt oder nicht unterstützt sind. ThreadCells simuliert keine nicht unterstützte Funktion.

Codex ist der Referenzadapter und liefert genaue kumulative Nutzungstelemetrie für unterstützte Tokenfelder. Claude Code unterstützt einige Nutzungs- und Abschlussfähigkeiten bedingt. Andere Adapter melden möglicherweise keine Nutzung; ihre Statistics-Felder bleiben nicht verfügbar, statt geschätzt zu werden.

## Konfiguration und Geheimnisse

Anbieterkonfiguration ist deklarativ. Sie kann einen installierten Adapter und adaptereigene Einstellungen auswählen, aber weder einen Binärpfad noch Shell-Befehl, Argumente, Umgebungsvariablen, Passwörter, Token oder Roh-Anmeldedaten importieren.

Undurchsichtige `secret_refs` können ein Geheimnis benennen, das von vertrauenswürdigem Adaptercode aufgelöst wird. Öffentliche Listen- und Exportantworten lassen ihre Werte aus oder schwärzen sie. Anbieter-Adapterpakete sind ausführbarer vertrauenswürdiger Code und müssen vom Hostoperator installiert und geprüft werden.

## Fehlerbehebung

### Anbieter zeigt CLI nicht installiert

Verwenden Sie unter Windows `Get-Command` in PowerShell und unter Linux `command -v` in Bash. Prüfen Sie den `PATH` des Kontos, unter dem ThreadCells läuft. Starten Sie ThreadCells nach einer Änderung des Suchpfads neu.

### Installiert, aber Authentifizierung erforderlich

Führen Sie den offiziellen Anmeldeablauf des Anbieters als Laufzeitbenutzer aus. Der ThreadCells-Preflight authentifiziert nie in Ihrem Namen und aktiviert nie Einstellungen zur Umgehung von Berechtigungen.

### Bereitschaft nicht geprüft

Der Befehl existiert, hat jedoch keine sichere nicht interaktive Bereitschaftsprüfung. Prüfen Sie die Version und führen Sie einen kleinen anbietereigenen Test durch. Ein ThreadCells-Start kann die erste endgültige Bereitschaftsprüfung sein.

### Installiert, aber nicht funktionsfähig

Lesen Sie den sicheren Preflight-Grund. Häufige Ursachen sind ein Fehler des Versionsbefehls, eine bekanntermaßen inkompatible Version oder eine ausführbare Datei, die unerwartet beendet wird. Aktualisieren oder reparieren Sie die externe CLI; ändern Sie nicht die Adapterregistrierung, um sie als bereit zu markieren.

### Start schlägt trotz Bereit fehl

Öffnen Sie die Terminalausgabe. Anmeldedaten können nach dem Preflight abgelaufen sein, ein ausgewähltes Modell kann nicht verfügbar sein oder der Zustand des Anbieterdienstes kann sich geändert haben.

Details zu erweiterten Integrationen finden Sie unter [Erstellen von Anbieteradaptern](provider-adapters.md). Informationen dazu, was ein Startprofil steuert, finden Sie unter [Profile](profiles.md).
