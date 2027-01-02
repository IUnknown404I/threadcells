---
slug: security-model
source: docs/SECURITY_MODEL.md
source_sha256: sha256:8603412078f4fa286907f6cb2872744dc05494362ae3615e756e20cba8c88bda
---
# Modelo de seguridad

ThreadCells está pensado para un host Linux de confianza operado por una persona o un pequeño equipo de confianza. Coordina potentes agentes de programación nativos; no es un sandbox para usuarios, prompts, repositorios o plugins de proveedores hostiles.

## Límites prácticos de confianza

### Host y usuario de runtime

Todo aquello que la cuenta del sistema operativo de ThreadCells pueda leer o ejecutar puede estar al alcance de un agente nativo. Use una cuenta dedicada, permisos mínimos del sistema de archivos, instalaciones de proveedores revisadas y repositorios adecuados para la automatización.

Los worktrees administrados separan a los escritores, pero no los contienen. No entregue a la cuenta de runtime credenciales ni acceso al host que un agente no necesite.

### Acceso web

La UI ordinaria y los Docs empaquetados no implementan un inicio de sesión general de usuarios. Vincule a `127.0.0.1`. Use un túnel SSH para accesos ocasionales, o Caddy más Authelia para una URL HTTPS autenticada. Nunca exponga públicamente el puerto sin procesar de ThreadCells.

Una PWA instalada conserva el mismo límite de confianza de red. Su service worker no puede proporcionar estado operativo sin conexión y no almacena en caché API, terminales, autorización, workflows, resultados ni Statistics.

### Acceso local

Los ajustes no requieren otra contraseña. Confirma las acciones sensibles en la ventana de Windows cuando se solicite.

Abre la consola local con el mismo host y puerto. Si aparece el error 403, revisa el proxy.

Usa un equipo de confianza o un túnel SSH privado. Los procesos locales pueden controlar ThreadCells. Protege el acceso remoto con autenticación externa.

### Acceso de agentes

ThreadCells inicia agentes sin contraseña de operador. Inicia sesión con tu proveedor antes del primer uso. Los cambios protegidos en Ajustes requieren autorización.

### Proveedores y artefactos importados

Los adaptadores de proveedores son paquetes ejecutables de confianza y requieren revisión del operador. El JSON de proveedor/perfil es entrada declarativa no confiable: se rechazan rutas ejecutables, comandos, indicadores de shell, entornos, secretos sin procesar, comandos MCP arbitrarios y autoridad comodín no concedida.

Usa el inicio de sesión del proveedor. Las exportaciones excluyen las credenciales.

Las credenciales de control por terminal están limitadas al proceso del terminal/proveedor. ThreadCells inicia el servidor tmux de larga duración mediante un bootstrap sin credenciales, por lo que su línea de comandos de proceso persistente no conserva una credencial de terminal. Estas credenciales siguen siendo sensibles para procesos que se ejecutan con la misma cuenta de runtime de confianza.

### Notificaciones de Telegram

Telegram · `0600`. Los tokens se guardan fuera de SQLite y no se devuelven por API.

Los mensajes de ciclo de vida usan resúmenes seguros fijos y omiten prompts, salida del terminal, cuerpos de excepciones, rutas y credenciales. La entrega externa es de fallo abierto para la ejecución de workflows y se desduplica de forma duradera; habilitar las notificaciones no reproduce eventos observados mientras estaban deshabilitadas.

## Sensibilidad de los datos

Protege los datos, copias y claves API. No registres credenciales.

No incluya secretos de operador/proveedor/Telegram en texto sin cifrar en repositorios, volcados de entorno, paquetes de soporte, telemetría, almacenamiento del navegador, respuestas de API ni capturas de pantalla.

## Operaciones destructivas

El housekeeping se planifica primero y falla de forma cerrada. Los recursos desconocidos, ilegibles, abiertos, activos, referenciados, con identidad modificada o con metadatos incompletos permanecen protegidos. Las copias de seguridad nunca se eliminan automáticamente.

Full Cleanup · Revisa la vista previa y confirma el plan antes de eliminar archivos. Confirma de nuevo si cambia.

Solo el servicio Linux borra rutas aprobadas tras comprobar el plan y la inactividad. No admite rutas arbitrarias.

El despliegue conserva un runtime de reversión y una copia de seguridad de la base de datos. La publicación, la exposición pública a la red y los cambios destructivos del historial siguen siendo decisiones independientes del propietario.

## Responsabilidades del operador

- Aplique parches al SO, ThreadCells, las CLI de proveedores, el proxy inverso y la capa de autenticación.
- Revise prompts, perfiles, adaptadores y repositorios antes de conceder acceso de escritura.
- Mantenga al usuario de runtime y al entorno de servicio con privilegios mínimos.
- Haga copias de seguridad y pruebe la restauración del estado duradero.
- Inspeccione diffs/resultados antes de una fusión, despliegue o publicación.
- Conserve controles de acceso de loopback o de proxy autenticado.
- Comprueba el acceso local y que la consola no sea pública.

## Informar de un problema de seguridad

Siga [SECURITY.md](../../SECURITY.md). No incluya credenciales activas, estado privado ni detalles públicos de exploits más allá de lo que los mantenedores necesitan para una reproducción segura.
