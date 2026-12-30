---
slug: getting-started
source: QUICK_SETUP.md
source_sha256: sha256:5d93785692bca55bee1af1a4742f96bedcd3f45e1d21359397f3dd5d8b3a79a2
---
# ThreadCells schnell einrichten

Nutze ein normales Benutzerkonto auf einem vertrauenswürdigen Ubuntu- oder Debian-Server. Installiere Python ab 3.11, Git, tmux, [uv](https://docs.astral.sh/uv/getting-started/installation/) und [Node.js 24 mit npm](https://nodejs.org/en/download). Du kannst die Konsole schon vor der Anmeldung bei einem Anbieter ansehen.

## Repository klonen und Server starten

```bash
git clone https://github.com/IUnknown404I/threadcells.git &&
cd threadcells &&
python3 scripts/quickstart.py --check &&
python3 scripts/quickstart.py
```

Die Prüfung meldet fehlende Programme und einen belegten Port, ohne etwas zu installieren. Der letzte Befehl lädt Abhängigkeiten, baut die Oberfläche und das Python-Paket aus dem aktuellen Commit, prüft die Dateien und installiert sie in `.threadcells`. Der Server läuft im Vordergrund. Systemdienste und Firewall-Regeln bleiben unverändert.

Beende zuvor alle anderen ThreadCells-Server, die dasselbe Datenverzeichnis verwenden. Mit `--install-only` endet der Vorgang nach der Installation. Mit `--port 19889` wählst du einen anderen lokalen Port. Die [Installationsanleitung](installation.md) erklärt den manuellen Build und hilft bei Fehlern.

## Konsole öffnen

Öffne auf dem Server `http://127.0.0.1:9889`. Ersetze auf dem Laptop `user@server` durch dein SSH-Ziel. Lass den Tunnel offen, während du dieselbe Adresse im Browser aufrufst.

```bash
ssh -o ExitOnForwardFailure=yes -N -L 127.0.0.1:9889:127.0.0.1:9889 user@server
```

Prüfe den Server in einem zweiten Terminal. Die Antwort sollte HTTP 200 sein.

```bash
curl -fsS http://127.0.0.1:9889/health
```

Die Konsole hat keine allgemeine Anmeldung. Lass den Server nur lokal lauschen. Weitere Möglichkeiten findest du unter [Fernzugriff](remote-access.md).

## Agenten starten und weiterarbeiten

Installiere die [Anbieter-CLI](providers.md) und melde dich mit dem Konto an, unter dem ThreadCells läuft. In [Dein erstes Projekt und dein erster Agent](first-agent.md) lässt du eine Beispiel-README ändern und schickst den Diff an einen zweiten Agenten zur Prüfung. Das [Beispiel zur Delegation](../../examples/threadcells-starter/README.md) zeigt, wie ein Supervisor die Arbeit verteilen kann.

Beende den Server mit `Ctrl-C`. Ein erneuter Aufruf von `python3 scripts/quickstart.py` verwendet die installierte Version. Prüfe unter „Agenten“, welche Terminals in tmux weiterlaufen. Datenbank und Verlauf liegen standardmäßig außerhalb des Repositorys. Sichere sie vor dem [Upgrade](upgrading.md).
