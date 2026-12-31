---
slug: overview
source: docs/OVERVIEW.md
source_sha256: sha256:0b0a6b697f31dcdb99ca1f1d23a15e9753c320e08a31f870beac7af0f6117e0b
---

# Hier beginnen: Was ist ThreadCells?

Starte Agenten auf einem Windows-PC (x64-Vorschau), einem Linux-Rechner oder einem Linux-Server. Jede Sitzung bündelt Projekt, Terminals, Aufgaben und Ergebnisse. ThreadCells verwaltet Git-Worktrees und verfolgt die Arbeit über mehrere Modellantworten hinweg. Du bestimmst Kapazitäten, Schreibrechte, geschützte Änderungen und die abschließende Prüfung.

Wenn du Git, SSH und einen Kommandozeilen-Coding-Agenten verwenden kannst, hast du genug Grundlagen für den Einstieg. Du musst die interne Architektur von ThreadCells nicht verstehen, bevor du nützliche Arbeit startest.

## Warum verwenden?

Ein einzelnes Coding-Agent-Terminal ist leicht zu verstehen. Mehrere Terminals werden schwieriger: Zwei Agenten können denselben Branch bearbeiten, ein Build kann den Speicher erschöpfen, ein Supervisor kann verschwinden, bevor er ein Review einsammelt, und ein abgeschlossenes Terminal bedeutet nicht zwangsläufig, dass die angeforderte Mission abgeschlossen ist.

ThreadCells macht diese Beziehungen explizit und verwaltet seine eigene Betriebsumgebung. Es ist besonders nützlich, wenn du:

- lang laufende Agenten sichtbar und wiederverbindbar halten möchtest;
- parallelen Workern getrennte verwaltete Worktrees geben möchtest;
- einem Supervisor die Delegation von Implementierung und Review ermöglichen möchtest;
- Ergebnisse und Inbox-Nachrichten zurückerhalten möchtest, ohne sie manuell zwischen Terminals zu kopieren;
- eine logische Mission über Provider-Turns und normale Neustarts hinweg fortsetzen möchtest;
- Modell-Turns, aktive Arbeit und schwere Host-Aufgaben unabhängig begrenzen möchtest;
- Ergebnisse auch nach Ende eines Terminals erhalten möchtest;
- Host-Auslastung überwachen und entbehrliche ThreadCells-Laufzeit-, Log-, Cache-, Build- und Release-Artefakte sicher bereinigen möchtest;
- vor einem sensiblen oder mehrdeutigen Schritt eine Eigentümerentscheidung verlangen möchtest.

ThreadCells ist für einen vertrauenswürdigen Betreiber oder ein kleines vertrauenswürdiges Team auf einem selbst kontrollierten Host ausgelegt. Es ist keine Sandbox für feindliche Mandanten.

## Der grundlegende Ablauf

```text
Create a session and choose a project and agent
        ↓
Give the agent or supervisor the job
        ↓
Watch the coordinated workflow and host state
        ↓
ThreadCells continues eligible work across model turns
        ↓
Step in only for an explicit owner decision or final review
```

Der Agent läuft weiterhin über seine native Provider-CLI. ThreadCells koordiniert die umgebende Arbeit; es ersetzt den Provider nicht. Housekeeping schützt aktive Arbeit, dauerhaften Zustand, Backups und aktuelle/Wiederherstellungs-Releases und beansprucht nur Kandidaten zurück, deren Eigentümerschaft und Berechtigung nachweisbar sind. Das reduziert die manuelle Betreuung von ThreadCells-Artefakten, ist aber kein Versprechen, dass der physische Host niemals ausfallen kann.

## Deine erste Sitzung

1. Mit dem [Schnellstart](getting-started.md) prüfst du das System, baust die Anwendung und startest den Server.
2. Wenn eine Prüfung fehlschlägt oder du die Anwendung manuell installieren möchtest, lies die [Installationsanleitung](installation.md).
3. Wenn du einen anderen Rechner verwendest, richte vor dem Öffnen der Konsole den [Fernzugriff](remote-access.md) ein.
4. In [Dein erstes Projekt und dein erster Agent](first-agent.md) lässt du eine kleine Änderung vornehmen und schickst den Diff an einen zweiten Agenten.
5. Die [Grundbegriffe](concepts.md) erklären den Zusammenhang zwischen Projekten, Sitzungen und Workflows.

Danach erläutern [Provider](providers.md), [Profile](profiles.md) und [Workflows und dauerhafte Ergebnisse](workflows-and-results.md) das zentrale Betriebsmodell. [Betrieb](operations.md) behandelt die Routineprüfungen für eine gesunde Installation.

## Was ThreadCells nicht tut

ThreadCells-Worktrees organisieren Schreibzugriffe; sie schotten einen Agenten nicht vom Host ab. ThreadCells fügt der Web UI auch keinen allgemeinen Login-Schutz hinzu. Halte den Server auf Loopback und nutze für Remotezugriff SSH-Weiterleitung oder einen authentifizierten Reverse Proxy.

Die aktuelle Version ist eine technische Vorschau. Lies [Sicherheitsmodell](security-model.md) und [Einschränkungen](limitations.md), bevor du wertvolle Repositories unter Agentenkontrolle stellst.

## Ersteller und Maintainer

ThreadCells wurde von [Subaev Ruslan](https://github.com/IUnknown404I) erstellt und wird von ihm gepflegt, mit Beiträgen der ThreadCells-Community. Es entstand aus dem praktischen Bedarf, mehrere native CLI-Coding-Agenten mit stärkerer operativer Kontrolle, dauerhaften Ergebnissen und Ressourcensicherheit zu betreiben.
