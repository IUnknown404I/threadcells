---
slug: web-ui
source: docs/WEB_UI.md
source_sha256: sha256:000a60d735e512a1615b79a9565f3547c098d5f7ee70894045dbccbefc3a11a7
---
# Uso de la interfaz web

En **Home** puedes ver qué requiere tu atención. Abre **Agents** para dar instrucciones y **History** para comprobar qué ocurrió. Las capturas usan datos de ejemplo.

![Inicio con sesiones de ejemplo y filtros de actividad](/media/screenshots/threadcells-home.webp)

## Buscar o iniciar una sesión

1. En **Home**, busca una sesión por nombre o pulsa **Create Session**. Elige el proyecto, el proveedor y el perfil del agente. Comprueba que la CLI del proveedor esté lista.
2. La tarjeta de la sesión muestra totales por estado. Despliégala para ver **First** y **Last**, los agentes que se añadieron en primer y último lugar. La lista sigue el orden de creación. En **Agents → Sessions**, **Add Agent** añade una terminal a esa sesión activa. Dos sesiones con el mismo nombre conservan historiales independientes.
3. En **Terminal → Workflow Composer**, indica la tarea al agente. Selecciona **Needs attention** en **Home** para encontrar los flujos que esperan tu decisión. Lee el motivo en la tarjeta del agente y elige **Continue workflow**.
4. En **Agents → Statuses** puedes consultar por separado la actividad del proveedor y el estado del flujo. Un agente **Ready** puede tener un flujo abierto. En **Profiles** encontrarás los agentes con un rol concreto.

![Sesión de ejemplo desplegada con tres agentes](/media/screenshots/threadcells-agents.webp)

## Enviar un mensaje

Abre **Inbox** en la tarjeta del destinatario. Comprueba el ID de la terminal sobre el borrador. **Enter** inserta una línea. Para enviar, usa **Send** o **Ctrl/Cmd+Enter**. El mensaje puede seguir en **Pending** mientras el agente esté ocupado. **Delivered** confirma la entrega en la terminal. Consulta la tarea para comprobar si el agente la terminó.

Inbox muestra los últimos 50 mensajes con el estado elegido, del más antiguo al más reciente. Si subes para leer, **Jump to latest** te lleva a los mensajes nuevos. Para buscar trabajos anteriores, usa **History**.

## Buscar una tarea o un resultado

Abre **History** en una sesión para consultar todos sus agentes o en un agente para limitar la vista a su terminal. **Current Queue** muestra el trabajo en curso, las entregas pendientes y los motivos de espera. La pestaña **History** muestra primero los eventos más recientes.

![Búsqueda de tareas delegadas en una sesión de ejemplo](/media/screenshots/threadcells-history.webp)

- Escribe hasta 200 caracteres. La búsqueda ignora las mayúsculas y consulta el inicio de la tarea (hasta 1200 caracteres), el resumen del resultado (hasta 500), el tipo de tarea y los ID de las terminales. Excluye el texto completo de los informes y los registros de la terminal.
- Elige **Delegated task** para seguir una asignación. **Load more history** continúa la misma búsqueda. Actualiza para incluir los cambios posteriores. **Clear filters** recupera la vista completa de la sesión o terminal.
- Usa **Show details** para ver el flujo, los intentos de entrega y el resultado guardado. **Copy result text** copia el informe si está disponible. En Inbox, la acción de copiar un resultado lo guarda en el portapapeles como JSON estructurado.

Con **Assign** el agente principal puede seguir trabajando. Con **Handoff** espera el resultado del agente al que delegó la tarea. **Acknowledged** indica que el agente principal confirmó que incorporó el resultado. Leer o copiar el informe deja el estado intacto. Consulta [Flujos de trabajo y resultados](WORKFLOWS_AND_RESULTS.md).

**Output** muestra el texto conservado de la terminal. Tras una limpieza, el registro puede haber desaparecido aunque la sesión siga en la lista. Antes de eliminarla, comprueba el nombre, el estado, el trabajo pendiente y los detalles de la confirmación.

## Otras secciones

- **Flows** permite programar tareas periódicas. Sigue cada ejecución en **Agents**. [Statistics](STATISTICS.md) muestra el consumo cuando el proveedor lo comunica.
- En **Docs** puedes buscar en las guías incluidas en esta versión. En **Settings → General**, elige la zona horaria para las fechas que incluyen un desfase horario. La preferencia se guarda en el navegador actual.
- En **Settings** se gestionan proveedores, perfiles, límites y [notificaciones de Telegram](TELEGRAM_NOTIFICATIONS.md). La [autorización del operador](OPERATOR_AUTHORIZATION.md) protege los cambios sensibles. Revisa la vista previa de Housekeeping. Full Cleanup puede eliminar versiones de respaldo.

## En el móvil o con el teclado

En teléfonos estrechos las seis secciones se distribuyen en dos filas y las tarjetas de agentes en una columna. En el historial usa las flechas para cambiar de pestaña y **Esc** para cerrar el panel. En el ordenador, **Alt+1** a **Alt+6** abren las secciones en orden.

La aplicación web instalada también necesita conexión con el servidor. La consola carece de una pantalla general de inicio de sesión. Mantén el servidor en la interfaz de bucle local y consulta [Acceso remoto](REMOTE_ACCESS.md) para conectarte desde otro dispositivo.
