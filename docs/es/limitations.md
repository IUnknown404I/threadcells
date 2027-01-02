---
slug: limitations
source: docs/LIMITATIONS.md
source_sha256: sha256:2746df94642ce8915613dff9c69acc5068bf59441bf2568ee1b02861eff7b08a
---
# Limitaciones actuales

Ejecuta agentes en un PC con Windows (versión preliminar x64), un equipo Linux o un servidor Linux.

## Plataforma y escala

- ThreadCells funciona en Ubuntu y Debian. La versión preliminar sin firma para Windows 11 x64 usa ConPTY y discos locales fijos. En Windows no se admiten MCP administrado para Kimi ni la limpieza privilegiada de Linux.
- Cerrar el navegador deja a los agentes en ejecución. Detener ThreadCells en Windows finaliza sus procesos. El historial se conserva. Las tareas pendientes no se reinician automáticamente.
- Un plano de control local y una base de datos SQLite coordinan una flota modesta en un solo host.
- Los límites de capacidad reducen la contención, pero no crean contenedores estrictos de CPU/memoria ni garantizan rendimiento.
- Las instalaciones muy grandes de varios hosts, de alta disponibilidad o con escalado horizontal quedan fuera del contrato actual.

## Confianza y aislamiento

- Los agentes nativos se ejecutan con el acceso al sistema operativo del usuario de runtime.
- Los worktrees aíslan checkouts de Git, no la seguridad de la red ni del sistema de archivos.
- Los adaptadores de proveedores son paquetes ejecutables de confianza.
- El sistema no está diseñado para multitenencia hostil ni para registro público no confiable.

## Acceso web

- La UI ordinaria no tiene un inicio de sesión general de usuarios integrado.
- El servidor debe permanecer solo en loopback a menos que esté protegido por un proxy HTTPS autenticado externo.
- Usa un equipo de confianza o un túnel SSH privado. Los procesos locales pueden controlar ThreadCells. Protege el acceso remoto con autenticación externa.
- La PWA instalable depende de la red y no proporciona control de agentes sin conexión.

## Proveedores y telemetría

- DeepSeek API y DeepSeek Harness comparten una clave de API y no pueden ejecutar comandos de shell. Para editar archivos se requiere un perfil de desarrollador o trabajador con permiso de escritura y un espacio de trabajo que admita cambios.
- La disponibilidad de adaptadores integrados varía según la instalación de la CLI, la compatibilidad y la autenticación del proveedor.
- Algunos proveedores no pueden informar del estado de autenticación de forma no interactiva.
- Los campos de uso existen solo cuando el proveedor ofrece telemetría veraz.
- Statistics es telemetría operativa, no un estado de cuenta de facturación; los valores históricos desconocidos siguen siendo desconocidos.

## Recuperación y automatización

- La recuperación reconcilia el estado duradero con procesos externos tmux/de proveedor, pero no puede volver reversible un comando externo no idempotente.
- Las copias de seguridad y la restauración requieren disciplina del operador y deben ensayarse.
- El housekeeping deja intencionadamente en su lugar los artefactos ambiguos.
- Full Cleanup ofrece la máxima recuperación de seguridad demostrada, no una garantía de que todos los archivos grandes sean descartables. Exige que todos los agentes estén inactivos, puede conservar herramientas, copias de seguridad y worktrees ambiguos, y deja intencionadamente sin rollback de release local después de limpiar correctamente las releases inactivas.
- La automatización de publicación y lanzamiento remoto queda intencionadamente fuera del despliegue local ordinario.

Evalúe primero ThreadCells en repositorios no críticos, mantenga copias de seguridad verificadas e inspeccione la salida de los agentes antes de realizar acciones de consecuencias importantes.
