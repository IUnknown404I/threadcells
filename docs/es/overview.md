---
slug: overview
source: docs/OVERVIEW.md
source_sha256: sha256:0b0a6b697f31dcdb99ca1f1d23a15e9753c320e08a31f870beac7af0f6117e0b
---

# Empieza aquí: ¿qué es ThreadCells?

Ejecuta agentes en un PC con Windows (versión preliminar x64), un equipo Linux o un servidor Linux. Cada sesión reúne el proyecto, los terminales de los agentes, las tareas y los resultados. ThreadCells gestiona los árboles de trabajo de Git y sigue las tareas entre respuestas del modelo. Tú controlas la capacidad, los permisos de escritura, los cambios protegidos y la revisión final.

Si sabes usar Git, SSH y un agente de programación de línea de comandos, ya tienes la base necesaria para empezar. No necesitas entender la arquitectura interna de ThreadCells antes de iniciar trabajo útil.

## ¿Por qué usarlo?

Un solo terminal de agente de programación es fácil de entender. Varios terminales resultan más difíciles: dos agentes pueden editar la misma rama, una compilación puede agotar la memoria, un supervisor puede desaparecer antes de recoger una revisión y que un terminal termine no implica necesariamente que haya terminado la misión solicitada.

ThreadCells hace explícitas esas relaciones y mantiene su propio entorno operativo. Es especialmente útil cuando quieres:

- mantener visibles y reconectables agentes de larga duración;
- dar a trabajadores en paralelo worktrees gestionados e independientes;
- permitir que un supervisor delegue implementación y revisión;
- recibir resultados y mensajes de Inbox sin copiarlos manualmente entre terminales;
- continuar una misma misión lógica entre turnos de proveedor y reinicios normales;
- limitar por separado los turnos de modelo, el trabajo activo y las tareas pesadas del host;
- conservar resultados incluso después de que un terminal salga;
- supervisar la presión del host y limpiar de forma segura los residuos desechables de runtime, registros, caché, compilación y publicación de ThreadCells;
- exigir una decisión del propietario antes de un paso sensible o ambiguo.

ThreadCells está diseñado para un operador de confianza o un pequeño equipo de confianza en un host que controlan. No es un sandbox multiinquilino hostil.

## El ciclo básico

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

El agente sigue ejecutándose mediante la CLI nativa de su proveedor. ThreadCells coordina el trabajo alrededor; no sustituye al proveedor. Housekeeping protege el trabajo activo, el estado duradero, las copias de seguridad y las versiones actuales/de recuperación, y recupera solo candidatos cuya propiedad y elegibilidad se puedan demostrar. Esto reduce la supervisión manual de los residuos de ThreadCells, pero no garantiza que el host físico nunca pueda fallar.

## Tu primera sesión

1. Sigue la guía de [inicio rápido](getting-started.md) para comprobar el equipo, compilar la aplicación e iniciar el servidor.
2. Si falla una comprobación o prefieres instalar manualmente, consulta [Instalación](installation.md).
3. Si te conectas desde otro equipo, configura el [acceso remoto](remote-access.md) antes de abrir la consola.
4. En [Tu primer proyecto y agente](first-agent.md), pide un pequeño cambio y envía las diferencias a otro agente.
5. Consulta [Conceptos básicos](concepts.md) para conocer la relación entre proyectos, sesiones y flujos de trabajo.

Después, [Proveedores](providers.md), [Perfiles](profiles.md) y [Flujos de trabajo y resultados duraderos](workflows-and-results.md) explican el modelo operativo principal. [Operaciones](operations.md) cubre las comprobaciones rutinarias para mantener sana una instalación.

## Lo que ThreadCells no hace

Los worktrees de ThreadCells organizan las escrituras; no aíslan en un sandbox a un agente respecto del host. ThreadCells tampoco añade protección general de inicio de sesión a la Web UI. Mantén el servidor solo en loopback y usa reenvío SSH o un proxy inverso autenticado para el acceso remoto.

La versión actual es una vista previa técnica. Lee [Modelo de seguridad](security-model.md) y [Limitaciones](limitations.md) antes de poner repositorios valiosos bajo control de agentes.

## Creador y mantenedor

ThreadCells fue creado y es mantenido por [Subaev Ruslan](https://github.com/IUnknown404I), con contribuciones de la comunidad de ThreadCells. Surgió de la necesidad práctica de operar varios agentes de programación CLI nativos con un control operativo más sólido, resultados duraderos y seguridad de recursos.
