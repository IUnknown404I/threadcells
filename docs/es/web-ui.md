---
slug: web-ui
source: docs/WEB_UI.md
source_sha256: sha256:dd0d8845df9e7183f278a61349a8b59d8d83cfe77ebaa129b8b8c7c7ff6d0a1b
---
# Uso de la interfaz web

En **Home** puedes ver qué requiere tu atención. Abre **Agents** para dar instrucciones y **History** para comprobar qué ocurrió. Las capturas usan datos de ejemplo.

El anillo muestra la proporción de agentes activos. Selecciona una cifra para abrir la lista correspondiente. Un agente activo también puede estar esperando tu decisión y aparecer en ambos grupos.

![Inicio con sesiones de ejemplo y filtros de actividad](../../web/public/media/screenshots/threadcells-home.webp)

Si aún no tienes sesiones, sigue **Your first task** en la página de inicio. Conecta un proveedor, elige un rol y crea una sesión. Puedes omitir el proyecto para hacer una consulta sin archivos. En **Agents**, despliega la sesión y elige **Task → Use example → Send task**. Lee la respuesta en el terminal y consulta los resultados guardados en el historial.

## Buscar o iniciar una sesión

1. En **Home**, busca una sesión o elige **Create Session**. Selecciona proyecto, perfil, proveedor y modelo. Con un supervisor puedes asignar proveedores distintos al desarrollo y la revisión. Comprueba las [conexiones](providers.md).
2. Selecciona el título de la sesión, el proyecto, la fecha o el resumen de estados para ver los agentes por orden de creación. En equipos grandes, **First** y **Last** indican el primer y el último agente añadido. En **Agents → Sessions**, usa **Add Agent** para abrir otra terminal. Las sesiones con el mismo nombre conservan historiales independientes.
3. Pulsa **Task** en la tarjeta del agente, escribe tu petición y selecciona **Send task**. En **Terminal → Workflow Composer**, indica la tarea al agente. Selecciona **Needs attention** en **Home** para encontrar los flujos que esperan tu decisión. Lee el motivo en la tarjeta del agente y elige **Continue workflow**.
4. En **Agents → Statuses** puedes consultar por separado la actividad del proveedor y el estado del flujo. Un agente **Ready** puede tener un flujo abierto. En **Profiles** encontrarás los agentes con un rol concreto.

![Sesión de ejemplo desplegada con tres agentes](../../web/public/media/screenshots/threadcells-agents.webp)

**Created** indica cuándo se creó la sesión y **Started**, cuándo se inició el agente. Si falta esa hora, **Last active** muestra la última actividad registrada, si la hay.

Una sesión puede usar varios espacios de trabajo. Antes de revisar los cambios, comprueba la ruta en la tarjeta del agente. Pulsa el ID junto a **Writer** para localizar al agente con permiso de escritura o ver sus datos. **Writer unverified** indica que la consola no ha podido confirmar quién puede escribir.

## Enviar un mensaje

Abre **Inbox** en la tarjeta del destinatario. Comprueba el ID de la terminal sobre el borrador. **Enter** inserta una línea. Para enviar, usa **Send** o **Ctrl/Cmd+Enter**. El mensaje puede seguir en **Pending** mientras el agente esté ocupado. **Delivered** confirma la entrega en la terminal. Consulta la tarea para comprobar si el agente la terminó.

Inbox muestra los últimos 50 mensajes con el estado elegido, del más antiguo al más reciente. Si subes para leer, **Jump to latest** te lleva a los mensajes nuevos. Para buscar trabajos anteriores, usa **History**.

## Buscar una tarea o un resultado

Abre **History** en una sesión para consultar todos sus agentes o en un agente para limitar la vista a su terminal. **Current Queue** muestra el trabajo en curso, las entregas pendientes y los motivos de espera. La pestaña **History** muestra primero los eventos más recientes.

![Búsqueda de tareas delegadas en una sesión de ejemplo](../../web/public/media/screenshots/threadcells-history.webp)

- Escribe hasta 200 caracteres. La búsqueda ignora las mayúsculas y consulta el inicio de la tarea (hasta 1200 caracteres), el resumen del resultado (hasta 500), el tipo de tarea y los ID de las terminales. Excluye el texto completo de los informes y los registros de la terminal.
- Elige **Delegated task** para seguir una asignación. **Load more history** continúa la misma búsqueda. Actualiza para incluir los cambios posteriores. **Clear filters** recupera la vista completa de la sesión o terminal.
- Usa **Show details** para ver el flujo, los intentos de entrega y el resultado guardado. **Copy result text** copia el informe si está disponible. En Inbox, la acción de copiar un resultado lo guarda en el portapapeles como JSON estructurado.

Con **Assign** el agente principal puede seguir trabajando. Con **Handoff** espera el resultado del agente al que delegó la tarea. **Acknowledged** indica que el agente principal confirmó que incorporó el resultado. Leer o copiar el informe deja el estado intacto. Consulta [Flujos de trabajo y resultados](workflows-and-results.md).

**Output** muestra el texto conservado de la terminal. Tras una limpieza, el registro puede haber desaparecido aunque la sesión siga en la lista. Antes de eliminarla, comprueba el nombre, el estado, el trabajo pendiente y los detalles de la confirmación.

## Reenviar un resultado de texto guardado

Abre **History** en el agente de origen o en la sesión. En la pestaña **History**, pulsa **Show details**. Si la tarea terminó con un resultado de texto guardado, selecciona **Forward result** y elige otro agente en ejecución de esa sesión. Comprueba el destinatario en **Inbox**, edita el borrador, elimina los datos privados y pulsa **Send**. Si la respuesta solo está en el terminal, abre **Inbox** del destinatario y pega el fragmento necesario.

El destinatario recibe un mensaje tuyo. Los archivos, los permisos de escritura y la responsabilidad de la tarea se mantienen sin cambios. Prueba el [ejercicio de revisión con dos agentes](first-agent.md).

## Otras secciones

- **Flows** permite programar tareas periódicas. Sigue cada ejecución en **Agents**. [Statistics](statistics.md) muestra el consumo cuando el proveedor lo comunica.
- Al crear un flujo, selecciona el proyecto, el modelo y el nivel de razonamiento disponible. Los proyectos Git necesitan un commit y un árbol de trabajo limpio. Si mueves el proyecto, vuelve a crear el flujo. En Windows puedes elegir la carpeta en el Explorador.
- En **Docs** puedes buscar en las guías incluidas en esta versión. En **Settings → General**, elige la zona horaria para las fechas que incluyen un desfase horario. La preferencia se guarda en el navegador actual.
- Gestiona carpetas en Ajustes → Proyectos. [Acceso local](operator-authorization.md) · [Telegram](telegram-notifications.md). Revisa la vista previa y confirma el plan antes de eliminar archivos. Confirma de nuevo si cambia.

## En el móvil o con el teclado

En teléfonos estrechos las seis secciones se distribuyen en dos filas y las tarjetas de agentes en una columna. En el historial usa las flechas para cambiar de pestaña y **Esc** para cerrar el panel. En el ordenador, **Alt+1** a **Alt+6** abren las secciones en orden.

La aplicación web instalada también necesita conexión con el servidor. La consola carece de una pantalla general de inicio de sesión. Mantén el servidor en la interfaz de bucle local y consulta [Acceso remoto](remote-access.md) para conectarte desde otro dispositivo.
