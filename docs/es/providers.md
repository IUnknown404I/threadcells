---
slug: providers
source: docs/PROVIDERS.md
source_sha256: sha256:5c5c0fc6dfd230243fc54ca7eca6fa66238d6dcb6a21df3a7d2f9ac18e427f0f
---

# Proveedores

Abre **Settings → Providers** y elige una conexión. Codex, Claude Code y DeepSeek Harness ejecutan una CLI en el equipo donde funciona ThreadCells. El cliente integrado de [DeepSeek API](https://api-docs.deepseek.com/) se conecta directamente a DeepSeek sin instalar una CLI.

[Acceso local](operator-authorization.md) · Los ajustes no requieren otra contraseña. Confirma las acciones sensibles en la ventana de Windows cuando se solicite.

Para una suscripción compatible inicia sesión por la CLI oficial. Sin CLI, elige Model API y un servicio con ID de modelo y clave API facturada aparte, o conecta Ollama, LM Studio o un servidor Chat Completions local con herramientas. Indica la URL base, por ejemplo `http://127.0.0.1:11434/v1`. La prueba no envía archivos del proyecto. Elige el modelo guardado por rol al iniciar.

Busca por producto o empresa. ChatGPT encuentra Codex y Google encuentra Gemini CLI. Las conexiones verificadas aparecen primero. Si la CLI no indica si has iniciado sesión, compruébalo en su terminal. Para OpenRouter u Ollama elige OpenCode e introduce el ID completo de `opencode models`. Las sesiones gestionadas de Kimi CLI requieren Linux. Para instalaciones nuevas de Amazon Q elige Kiro CLI.

![Configuración de proveedores de ThreadCells](../assets/provider-connections.png)

## Antigravity CLI (Preview)

Instala [Google Antigravity CLI](https://antigravity.google/docs/cli/) en el equipo de ThreadCells y ejecuta `agy login`. Comprueba la conexión en Proveedores. Una sesión temporal de [ACP](https://antigravity.google/docs/ide/extensions/acp/) obtiene los modelos y niveles de razonamiento sin enviar tareas. Actualiza la lista tras 15 minutos o al cambiar de cuenta. La selección se verifica antes de la primera tarea.

Empieza con un proyecto de prueba. El adaptador solicita aislamiento y el modo Plan para roles de solo lectura. La protección depende del sistema y de la configuración de la CLI. Se rechazan las acciones que requieren autorización manual. La sesión interrumpida no se reanuda automáticamente.

## Instalación de la CLI e inicio de sesión

**Install from official source** descarga una versión concreta en el directorio privado de ThreadCells en equipos compatibles. Este método requiere Node.js y npm para Codex y Harness. Si la CLI ya está en `PATH`, usa la misma cuenta del sistema que ejecuta ThreadCells.

Para [Codex](https://developers.openai.com/codex/cli/) o [Claude Code](https://code.claude.com/docs/en/setup), abre la ventana de inicio de sesión si está disponible. Si no, ejecuta el comando indicado en el equipo donde se ejecuta ThreadCells, normalmente `codex login` ([guía de acceso](https://developers.openai.com/codex/auth/)) o `claude auth login`. Al terminar, pulsa **Check connection**. Claude Code pide confirmación para las acciones que requieren autorización.

## Conexiones y permisos de DeepSeek

[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (`deepseek_harness`) es una versión preliminar y requiere `@deepseek-ai/dsh` versión `0.4.0-rc.2`. El adaptador integrado `deepseek_api` funciona independientemente de Harness.

Ambas conexiones comparten una [clave de API de DeepSeek](https://platform.deepseek.com/api_keys). Al guardar la clave o pulsar **Check key and balance**, ThreadCells consulta los modelos disponibles y el saldo, si se proporciona. No envía mensajes al chat. La clave guardada no vuelve a mostrarse. Reemplazarla o eliminarla afecta a los próximos inicios de ambas conexiones.

ThreadCells conserva la verificación de DeepSeek durante cinco minutos. Si vuelve a aparecer **Not checked**, repite la comprobación para actualizar la lista de modelos.

En Windows, DPAPI protege la clave local. En Linux se guarda en un archivo con permisos `0600`. Una clave definida en `THREADCELLS_DEEPSEEK_API_KEY` o `DEEPSEEK_API_KEY` tiene prioridad y debe cambiarse en el entorno del servidor.

Ninguna de las conexiones de DeepSeek permite ejecutar comandos de shell. Solo los roles `developer` y `worker` con permiso de escritura y acceso a `fs_write` pueden editar archivos dentro de su árbol de trabajo.

## Proveedor y modelo por rol

Al crear una sesión o añadir un agente puedes elegir proveedor y modelo para cualquiera de los seis perfiles integrados. Usa un modelo disponible en tu cuenta. Las herramientas del proveedor determinan las acciones disponibles.

Al iniciar una sesión de supervisor, abre **Providers for delegated tasks**. Por ejemplo, mantén Codex para supervisar, elige DeepSeek API para desarrollar y Claude Code para revisar. Los roles sin cambios heredan el proveedor y el modelo del supervisor. Los agentes se inician al delegar el trabajo.

Para Codex y Claude Code, indica el ID de un modelo de tu cuenta o usa el predeterminado de la CLI. Para DeepSeek, elige un modelo de la lista. Tras un cambio, comprueba la conexión y actualiza la lista del formulario. Una conexión lista no garantiza acceso a todos los modelos. El modelo y el nivel de razonamiento se aplican al agente nuevo. Para cambiarlos, inicia otro agente. Guarda tus preferencias en Settings → Profiles. ThreadCells consulta los modelos y niveles de razonamiento de Codex CLI. Si la consulta falla, indica que usa la caché local. Los modelos compatibles de Claude Code y DeepSeek también permiten elegir el nivel. Un nivel superior puede aumentar el tiempo y el coste.

La lista de modelos usa los ajustes locales de la CLI, la caché y los alias admitidos. El acceso depende de tu plan. Si la lista está vacía, usa el modelo predeterminado o introduce el identificador exacto que muestra la CLI. Para Model API, elige una conexión guardada. Si la eliminas, sustitúyela en cada perfil afectado antes del próximo inicio.

## Proveedores integrados

Abre **Other providers and adapter settings** para ver la lista completa. La tabla identifica los comandos de las CLI externas. Las comprobaciones de terminal que aparecen más adelante se aplican a instalaciones en `PATH`.

| Proveedor | CLI o cliente integrado |
| --- | --- |
| Amazon Q Developer | `q` |
| Claude Code | `claude` |
| Codex | `codex` |
| DeepSeek API | Cliente HTTP integrado |
| Model API | Cliente HTTP integrado |
| DeepSeek Harness | `dsh` |
| Antigravity CLI | `agy` |
| Gemini CLI | `gemini` |
| GitHub Copilot CLI | `copilot` |
| Kimi CLI | `kimi` |
| Kiro CLI | `kiro-cli` |
| OpenCode CLI | `opencode` |

## Matriz de compatibilidad

Esta matriz describe el contrato del adaptador en esta versión, no promete que todas las versiones de una CLI externa o todas las cuentas estén listas en un host concreto. **Compatible** significa que el adaptador implementa directamente la capacidad, **Condicional** indica que el comportamiento depende de la CLI del proveedor o del modo de sesión, y **No informado** significa que ThreadCells no inventa esos datos.

| Proveedor | Inicio/cancelación | Reanudación y persistencia | Finalización estructurada | Telemetría de uso | Controles de modelo/razonamiento | Comprobación de disponibilidad |
| --- | --- | --- | --- | --- | --- | --- |
| Codex | Compatible | Reanudación condicional; persistencia compatible | Condicional | Campos de tokens nativos del proveedor compatibles | Compatible | Comando, versión y autenticación |
| Claude Code | Compatible | Condicional | Condicional | Campos nativos del proveedor condicionales | Modelo y niveles de razonamiento disponibles | Comando, versión y autenticación |
| DeepSeek API | Compatible | No compatible | Condicional | Condicional | Modelo y niveles de razonamiento disponibles | Comprobación de la clave |
| Model API | Compatible | No compatible | Condicional | Condicional | Conexión guardada | Prueba de llamada a herramientas al guardar |
| DeepSeek Harness | Compatible | No compatible | Condicional | Condicional | Modelo y niveles de razonamiento disponibles | Versión de DSH y comprobación de la clave |
| Amazon Q Developer | Compatible | Condicional | Condicional | No informado | Condicional | Comando y versión; autenticación sin verificar |
| Antigravity CLI | Condicional | No | Condicional | No informado | Modelos y razonamiento | Versión y acceso a modelos |
| Gemini CLI | Compatible | Condicional | Condicional | No informado | Condicional | Comando y versión; autenticación sin verificar |
| GitHub Copilot CLI | Compatible | Condicional | Condicional | No informado | Condicional | Comando y versión; autenticación sin verificar |
| Kimi CLI | Compatible | Condicional | Condicional | No informado | Condicional | Comando y versión; autenticación sin verificar |
| Kiro CLI | Compatible | Condicional | Condicional | No informado | Condicional | Comando y versión; autenticación sin verificar |
| OpenCode CLI | Compatible | Condicional | Condicional | No informado | Condicional | Comando y versión; autenticación sin verificar |

Codex es el proveedor de referencia y de aceptación de la versión. Los demás adaptadores integrados siguen siendo utilizables cuando su preflight público permite el lanzamiento, pero el comportamiento nativo y la autenticación pueden variar según el proveedor. La vista activa de capacidades en Settings es la autoridad para una compilación instalada.

Las pruebas simulan las respuestas de los modelos para comprobar la asignación de roles sin consumir saldo. No confirman la disponibilidad de un modelo ni el saldo de una cuenta real.

## Etiquetas de disponibilidad

ThreadCells normaliza el preflight en cinco estados orientados al operador:

- **Lista** (`INSTALLED_AND_READY`): instalada, compatible y autenticada cuando se puede comprobar la autenticación.
- **Se requiere autenticación** (`INSTALLED_NOT_AUTHENTICATED`): el comando existe, pero el proveedor indica que se requiere iniciar sesión.
- **Instalada, pero no saludable** (`INSTALLED_BUT_UNHEALTHY`): instalada, pero incompatible o con error en la comprobación de salud/versión.
- **CLI no instalada** (`NOT_INSTALLED`): el ejecutable canónico no se encuentra para el usuario de runtime de ThreadCells.
- **Preparación sin verificar** (`UNKNOWN`): instalada y no probada como no disponible, pero el proveedor no puede verificar de forma segura la autenticación o la preparación sin interacción.

Un proveedor sin verificar puede seguir siendo lanzable cuando su comando está instalado, es compatible y la única incógnita es el estado de autenticación. Un lanzamiento aún puede fallar con un prompt de inicio de sesión propio del proveedor; inspecciona su terminal y completa la autenticación fuera de ThreadCells.

## Comprueba la perspectiva del usuario de runtime

### Windows (PowerShell)

Abre PowerShell con la misma cuenta de Windows que ejecuta ThreadCells. Comprueba la ruta, la versión y el estado de inicio de sesión de la CLI. Para Codex, ejecuta los siguientes comandos.

```powershell
& {
  $codex = Get-Command codex -CommandType Application -ErrorAction Stop
  $codex.Source
  & $codex.Source --version
  & $codex.Source login status
}
```

ThreadCells inicia directamente el ejecutable nativo. Si instalaste Codex con npm, busca el ejecutable en el paquete junto a `codex.cmd`. Un alias de la terminal no basta. El MCP administrado para Kimi requiere Linux.

### Linux (Bash)

Los proveedores disponibles dependen de la cuenta que ejecuta ThreadCells. Tras el inicio rápido, deja el servidor en marcha y abre otra terminal en el repositorio clonado con la misma cuenta. Comprueba los proveedores y las herramientas locales con la CLI instalada.

```bash
"$PWD/.threadcells/venv/bin/threadcells" providers list
"$PWD/.threadcells/venv/bin/threadcells" doctor
```

Después, como usuario de runtime, verifica el binario esperado y su versión. Para Codex:

```bash
command -v codex
bash -lc 'command -v codex'
codex --version
codex login status
```

Si las rutas difieren o falla la segunda comprobación, asegúrate de que la shell de inicio de Bash que usa tmux encuentre la CLI. Abre otro terminal y repite las comprobaciones antes de iniciar un agente.

Usa el comando de estado propio del proveedor cuando exista. No copies directorios de credenciales personales del proveedor a la cuenta de servicio. Autentica esa cuenta mediante el flujo admitido por el proveedor.

## Las capacidades son específicas de cada proveedor

Los adaptadores declaran si se admiten, son condicionales o no se admiten la reanudación, la finalización estructurada, la selección de modelo, el control de razonamiento, la persistencia de sesión y el uso. ThreadCells no simula una función no admitida.

Codex es el adaptador de referencia y proporciona telemetría acumulada exacta para los campos de tokens admitidos. Claude Code admite condicionalmente algunas capacidades de uso y finalización. Otros adaptadores pueden no informar de uso; sus campos de Statistics permanecen no disponibles en vez de estimarse.

## Configuración y secretos

La configuración del proveedor es declarativa. Puede seleccionar un adaptador instalado y ajustes propiedad del adaptador, pero no puede importar una ruta de binario, un comando de shell, argumentos, variables de entorno, contraseñas, tokens ni credenciales sin procesar.

Las `secret_refs` opacas pueden nombrar un secreto que resuelve código de adaptador de confianza. Las respuestas públicas de listado y exportación omiten o censuran sus valores. Los paquetes de adaptadores de proveedor son código ejecutable de confianza y deben ser instalados y revisados por el operador del host.

## Solución de problemas

### El proveedor muestra CLI no instalada

En Windows, usa `Get-Command` en PowerShell. En Linux, usa `command -v` en Bash. Comprueba el `PATH` de la cuenta que ejecuta ThreadCells. Si cambias la ruta de búsqueda, reinicia ThreadCells.

### Instalada, pero se requiere autenticación

Ejecuta el flujo oficial de inicio de sesión del proveedor como usuario de runtime. El preflight de ThreadCells nunca se autentica en tu nombre ni habilita ajustes de omisión de permisos.

### Preparación sin verificar

El comando existe, pero no tiene una sonda de preparación segura y no interactiva. Comprueba la versión y realiza una prueba pequeña nativa del proveedor. Un lanzamiento de ThreadCells puede ser la primera comprobación definitiva de preparación.

### Instalada, pero no saludable

Lee el motivo seguro del preflight. Las causas habituales son un error en el comando de versión, una versión conocida como incompatible o un ejecutable que sale inesperadamente. Actualiza o repara la CLI externa; no edites el registro de adaptadores para marcarla como lista.

### El lanzamiento falla a pesar de estar Lista

Abre la salida del terminal. Las credenciales pueden haber caducado después del preflight, un modelo seleccionado puede no estar disponible o el estado del servicio del proveedor puede haber cambiado.

Para detalles de integración avanzados, consulta [Creación de adaptadores de proveedor](provider-adapters.md). Para saber qué controla un perfil de lanzamiento, consulta [Perfiles](profiles.md).
