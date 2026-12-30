[English](../../README.md) · [Русский](../ru/README.md) · [简体中文](../zh-CN/README.md) · **Español** · [Português (Brasil)](../pt-BR/README.md) · [Deutsch](../de/README.md) · [日本語](../ja/README.md)

# ThreadCells

![ThreadCells](../assets/threadcells-logo-horizontal.png)

**Ejecuta agentes de programación como un sistema, no como un montón de terminales.**

Ejecuta agentes de programación en un servidor Linux. Cada sesión reúne terminales, tareas y revisiones de un proyecto. Cuando un agente necesite una decisión, abre su sesión para leer la pregunta y responder.

**[Sitio web](https://iunknown404i.github.io/threadcells/es/)** ·
**[Documentación](https://iunknown404i.github.io/threadcells/es/docs/)** ·
**[GitHub](https://github.com/IUnknown404I/threadcells)** ·
**[Configuración rápida](getting-started.md)**

![Sesiones y decisiones pendientes](../../launch-media/output/screenshots/threadcells-home.png)

Los vídeos muestran la consola con datos de ejemplo. [Buscar una revisión en el historial](../../launch-media/output/demo/threadcells-demo.mp4) · [Enviar un mensaje desde el móvil](../../launch-media/output/demo/threadcells-inbox.mp4)

## Iniciar la consola

En Ubuntu o Debian, instala Git, Python 3.11+, uv, Node.js 24 con npm y tmux. En un clon limpio, ejecuta estos comandos como usuario normal.

```bash
python3 scripts/quickstart.py --check
python3 scripts/quickstart.py
```

Abre `http://127.0.0.1:9889`. Para servidores remotos, consulta la guía SSH en [Inicio rápido](getting-started.md).

<details>
<summary>Buscar una revisión en el historial · Enviar un mensaje desde el móvil</summary>

![Buscar una revisión en el historial](../../launch-media/output/demo/threadcells-history.gif)

![Enviar un mensaje desde el móvil](../../launch-media/output/demo/threadcells-inbox.gif)

</details>

## Por qué ThreadCells

- Los agentes se coordinan mediante flujos de trabajo duraderos del supervisor, sin depender de copiar y pegar manualmente.
- Los agentes CLI nativos permanecen en terminales tmux inspeccionables, con worktrees gestionados y autoridad de escritura explícita.
- La presión del host y los límites de capacidad independientes permanecen visibles, mientras Housekeeping, consciente del conjunto protegido, limpia logs, cachés, versiones y residuos cerrados del runtime que cumplen los requisitos.
- El trabajo activo, el estado en vivo, las versiones de recuperación, los backups y el historial duradero de sesiones, flujos de trabajo, Inbox y resultados quedan protegidos de la limpieza rutinaria.
- Los resultados duraderos y los owner gates explícitos preservan la verdad operativa entre reinicios y retiradas de terminales.
- Las alertas globales opcionales de Telegram informan de finalizaciones, fallos y atención del propietario en el nivel superior sin configuración específica por proyecto.

ThreadCells mantiene activamente la salud de su propio entorno de agentes, pero no puede garantizar que el host físico, el proveedor o la red nunca fallen. El estado desconocido o ambiguo se protege en lugar de suponerse seguro para eliminar.

| Flujo de trabajo multiagente duradero | Housekeeping protegido |
| --- | --- |
| ![Un coordinador, un desarrollador y un revisor comprueban un formulario de pago de ejemplo](../../launch-media/output/screenshots/threadcells-session-workflow.png) | ![Limpieza y archivos protegidos de ejemplo](../../launch-media/output/screenshots/threadcells-housekeeping.png) |

[Telegram antes de configurar el bot y el destino](../../launch-media/output/screenshots/threadcells-telegram.png)

Empieza por [¿Qué es ThreadCells?](overview.md), [Configuración rápida](getting-started.md) y [Tu primer proyecto y agente](first-agent.md). La guía pública completa abarca [Instalación](installation.md), [Conceptos básicos](concepts.md), [Notificaciones de Telegram](telegram-notifications.md), [Acceso remoto](remote-access.md), [Seguridad](../../SECURITY.md) y [Operaciones](operations.md). El lector integrado en `/docs` sirve el mismo corpus de documentación empaquetado y seleccionado mediante allowlist.

El [código fuente del sitio público](../../website/README.md) se compila como archivos estáticos para GitHub Pages u otro alojamiento estático. La configuración de proveedores y perfiles está en `/settings/providers` y `/settings/profiles`; la planificación de limpieza está en `/settings/housekeeping`.

Para una primera ejecución deliberadamente pequeña, utiliza el [ejemplo inicial seguro](../../examples/threadcells-starter/README.md). Asigna a un supervisor, un desarrollador y un revisor una tarea acotada de documentación; no pide a los agentes que manipulen credenciales, publiquen ni cambien servicios.

```mermaid
flowchart LR
  B[Browser] --> T[ThreadCells server]
  T --> M[tmux]
  M --> A[Native CLI agents]
  A --> W[Managed worktrees]
  T --> S[SQLite state]
  T --> R[Provider / Work / Heavy admission]
  A --> D[Durable results and owner gates]
```

## Seguridad y estado de la versión preliminar

La versión preliminar técnica `0.7.0-alpha` admite un único host Ubuntu/Debian Linux, acceso loopback por defecto y una configuración centrada en Codex. Los agentes nativos pueden ejecutar comandos potentes; los worktrees no son un sandbox de seguridad. Consulta las [limitaciones](limitations.md) antes de evaluarlo.

El paquete OCI público `ghcr.io/iunknown404i/threadcells-release-bundle` contiene archivos de publicación verificados y sus evidencias. Es un artefacto de distribución, no una imagen Docker ni un modo de despliegue en contenedores admitido; consulta el [proceso de publicación](release-process.md).

## Preguntas frecuentes

**¿Se publica algo durante la instalación?** No. En el primer inicio, el script descarga las dependencias, compila y verifica la versión elegida e inicia el servidor en `127.0.0.1`.

**¿`threadcells doctor` modifica mi máquina?** No. Solo informa de si están presentes los requisitos locales admitidos.

**¿Puedo acceder a la UI de forma remota?** Sí, manteniendo ThreadCells solo en loopback. Utiliza un túnel SSH para acceso ocasional o, tras la aprobación explícita del propietario del host para ese límite de acceso, un proxy HTTPS autenticado con Caddy/Authelia. Nunca expongas el puerto sin protección de ThreadCells a Internet; consulta [Acceso remoto](remote-access.md).

**¿Puedo instalar la Web UI como una aplicación?** Sí. La UI de producción incluye un manifest PWA básico y un service worker conservador. Sigue dependiendo de la red y nunca almacena en caché las API operativas, la autorización, los terminales, los flujos de trabajo ni Statistics.

**¿Qué debo revisar antes de distribuir?** Considera el manifest del candidato, los checksums, el SBOM, la revisión de dependencias, la procedencia de la marca, la política de seguridad y las evidencias de publicación como entradas para la revisión, no como autorización para publicar.

## Issues y contribuciones

Utiliza [GitHub Discussions](https://github.com/IUnknown404I/threadcells/discussions) para preguntas, ideas iniciales y configuraciones de la comunidad. Utiliza el backlog seleccionado de [GitHub Issues](https://github.com/IUnknown404I/threadcells/issues) para trabajo público confirmado y ejecutable. Lee [CONTRIBUTING.md](../../CONTRIBUTING.md) para conocer las vías rápidas, [la política canónica de Issues](issues.md) para los criterios y la clasificación, y [SECURITY.md](../../SECURITY.md) para informar vulnerabilidades de forma privada.

## Mantenimiento

Creado y mantenido por [Subaev Ruslan](https://github.com/IUnknown404I), con contribuciones de la comunidad de ThreadCells.

## Procedencia

ThreadCells es un proyecto derivado independiente y no oficial de AWS Labs CLI Agent Orchestrator. No está patrocinado ni respaldado por Amazon Web Services. El trabajo original se distribuye bajo Apache License 2.0; consulta [NOTICE](../../NOTICE), la [procedencia](provenance.md) y los [cambios respecto al upstream](../CHANGES_FROM_UPSTREAM.md).
