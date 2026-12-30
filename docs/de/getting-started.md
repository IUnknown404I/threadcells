---
slug: getting-started
source: QUICK_SETUP.md
source_sha256: sha256:a2268fd6a06529d2c90103ddb4c7cc668b44f484aa3bd6b956fed06788976770
---
# ThreadCells schnell einrichten

Nutze ein normales Benutzerkonto auf einem vertrauenswürdigen Ubuntu- oder Debian-Server. Installiere Python ab 3.11, Git, tmux, [uv](https://docs.astral.sh/uv/getting-started/installation/) und [Node.js 24 mit npm](https://nodejs.org/en/download). Du kannst die Konsole schon vor der Anmeldung bei einem Anbieter ansehen.

## Repository klonen und Server starten

```bash
git clone https://github.com/IUnknown404I/threadcells.git
cd threadcells
python3 scripts/quickstart.py --check
python3 scripts/quickstart.py
```

Die Prüfung meldet fehlende Programme und einen belegten Port, ohne etwas zu installieren. Der letzte Befehl lädt Abhängigkeiten, baut die Oberfläche und das Python-Paket aus dem aktuellen Commit, prüft die Dateien und installiert sie in `.threadcells`. Der Server läuft im Vordergrund. Systemdienste und Firewall-Regeln bleiben unverändert.

Beende zuvor alle anderen ThreadCells-Server, die dasselbe Datenverzeichnis verwenden. Mit `--install-only` endet der Vorgang nach der Installation. Mit `--port 19889` wählst du einen anderen lokalen Port. Die [Installationsanleitung](docs/INSTALLATION.md) erklärt den manuellen Build und hilft bei Fehlern.

## Konsole öffnen

Öffne auf dem Server `http://127.0.0.1:9889`. Ersetze auf dem Laptop `user@server` durch dein SSH-Ziel. Lass den Tunnel offen, während du dieselbe Adresse im Browser aufrufst.

```bash
ssh -N -L 127.0.0.1:9889:127.0.0.1:9889 user@server
```

Prüfe den Server in einem zweiten Terminal. Die Antwort sollte HTTP 200 sein.

```bash
curl -fsS http://127.0.0.1:9889/health
```

Die Konsole hat keine allgemeine Anmeldung. Lass den Server nur lokal lauschen. Weitere Möglichkeiten findest du unter [Fernzugriff](docs/REMOTE_ACCESS.md).

## Agenten starten und weiterarbeiten

Installiere die [Anbieter-CLI](docs/PROVIDERS.md) unter demselben Benutzerkonto und melde dich an. Folge der Anleitung [Dein erster Agent](docs/FIRST_AGENT.md) und übe anschließend die Delegation mit dem [Beispielprojekt](examples/threadcells-starter/README.md).

Beende den Server mit `Ctrl-C`. Ein erneuter Aufruf von `python3 scripts/quickstart.py` verwendet die installierte Version. Prüfe unter „Agenten“, welche Terminals in tmux weiterlaufen. Datenbank und Verlauf liegen standardmäßig außerhalb des Repositorys. Sichere sie vor dem [Upgrade](docs/UPGRADING.md).
