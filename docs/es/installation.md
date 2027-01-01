---
slug: installation
source: docs/INSTALLATION.md
source_sha256: sha256:72822f39a8f2eb3af1b7e85f2b86610ffe2693e681749dd91fc6f1b0ae55c2d3
---

# Instalación

Esta guía explica la ruta de instalación local compatible y por qué ThreadCells se instala desde un candidato verificado. Si solo quieres los comandos, usa la [configuración rápida](getting-started.md).

## Windows x64 en versión preliminar

**[Descargar para Windows 11 x64](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.1-beta/ThreadCells-1.2.1-beta-windows-x64-preview-setup.exe)** · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.1-beta/ThreadCells-1.2.1-beta-windows-x64-preview-setup.exe.sha256)

Versión preliminar sin firma digital. Verifica la suma antes de ejecutar el instalador. Instala Git for Windows. Guarda el instalador y la suma de verificación en la misma carpeta.

Abre PowerShell en esa carpeta y ejecuta la comprobación. Si se produce un error, detente. La coincidencia confirma la integridad del archivo respecto a la suma de la versión, pero no acredita la identidad del editor. Respeta las políticas de seguridad del equipo.

```powershell
& {
  $file = "ThreadCells-1.2.1-beta-windows-x64-preview-setup.exe"
  $expected = ((Get-Content -LiteralPath "$file.sha256" -Raw -ErrorAction Stop).Trim() -split '\s+')[0]
  $actual = (Get-FileHash -LiteralPath $file -Algorithm SHA256 -ErrorAction Stop).Hash
  if ($expected -notmatch '^[a-f0-9]{64}$' -or $actual -ne $expected) { throw "SHA-256 mismatch" }
  "SHA-256 OK"
}
```

![Instalación de ThreadCells en Windows](../assets/windows-installer.png)

1. Tras verificarlo, abre el instalador con tu cuenta de Windows. Elige el idioma y una carpeta vacía en un disco local. Abre ThreadCells desde Inicio. Incluye Python y ConPTY. Puedes abrir la consola sin WSL, Docker ni Node.js.
2. Abre **Configuración → General → Proyectos**. Registra un repositorio de confianza con la ruta local completa, por ejemplo `D:\Projects\Storefront`.
3. En **Configuración → Proveedores**, [conecta](providers.md) Codex, Claude Code, DeepSeek Harness o DeepSeek API. Para instalar Codex o Harness desde aquí necesitas Node.js y npm. La API directa solo requiere una clave de DeepSeek y funciona sin CLI.
4. Para delegar tareas, crea una sesión con un supervisor. En **Proveedores para tareas delegadas**, conserva su proveedor y modelo o elige otros para desarrollo y revisión.
5. Inicia un agente y consulta las tareas y los resultados en el historial.

ThreadCells abre su propia ventana con Microsoft Edge WebView2 Runtime. Al iniciarlo de nuevo, esa ventana pasa al frente. Al cerrarla, elige **Minimizar a la bandeja** para que los agentes sigan activos o **Salir de ThreadCells** para detener el servidor y las terminales. Puedes guardar esta elección.

Usa el engranaje o haz clic derecho en el icono de la bandeja para iniciar, detener o reiniciar el servidor y abrir la consola en el navegador. En la configuración de la aplicación puedes ajustar la acción de cierre, el idioma, las notificaciones y el inicio. Si la consola no se abre, revisa WebView2 Runtime y abre los registros desde la configuración.

### Datos y actualizaciones

- Datos `%LOCALAPPDATA%\ThreadCells\State`
- Antes de actualizar, termina las tareas, cierra ThreadCells como se indica arriba y guarda una copia de los datos y proyectos. Instala la actualización en la misma carpeta.
- Con `/PORTABLE`, los datos se guardan en `ThreadCellsData` junto a `app`. No se crean accesos directos. Inicia con `app\ThreadCells.exe` y detén con `app\ThreadCells.exe --stop`. Las rutas de los árboles de trabajo siguen siendo absolutas.
- En Configuración → Acerca de verás tu versión y un enlace a GitHub si hay una actualización. Tú decides cuándo instalarla.
- Ejecuta **Uninstall.exe** en la carpeta de instalación. Por defecto conserva los datos. Si marcas y confirmas la eliminación, se borrarán el historial, los ajustes y las carpetas gestionadas, incluidos los cambios sin guardar. Se conservan los proyectos externos y las copias independientes. La desinstalación silenciosa conserva los datos (`/S`)
- Comprueba la VPN con cada proveedor. Mantén el acceso local
- Usa una carpeta de un disco local y prueba primero con un repositorio de ejemplo

## Equipo o servidor Linux

Usa Ubuntu o Debian con una cuenta sin privilegios en tu equipo o servidor

## Requisitos previos

Instala o verifica:

- Python 3.11 o posterior y compatibilidad con `venv`;
- Git;
- tmux;
- [Node.js 24 con npm](https://nodejs.org/en/download) y [uv](https://docs.astral.sh/uv/getting-started/installation/) con soporte para `uv venv --relocatable`.
- utilidades POSIX comunes utilizadas por los scripts de versión y servicio;
- Conecta un proveedor antes de iniciar un agente. El cliente integrado de DeepSeek API necesita una clave y funciona sin CLI.

Comprueba los comandos importantes:

```bash
python3 --version
git --version
tmux -V
uv --version
node --version
npm --version
```

ThreadCells puede registrar adaptadores cuyas CLIs no estén presentes. No es un fallo de instalación; solo los proveedores que pretendes iniciar deben estar listos. Consulta [Proveedores](providers.md).

## Dónde vive el estado

De forma predeterminada, el estado operativo vive en:

```text
~/.aws/cli-agent-orchestrator/
```

El nombre histórico del directorio se conserva por compatibilidad. Puede contener la base de datos SQLite, registros, worktrees gestionados, contexto de agente, adjuntos, artefactos de proveedor y otro estado de runtime. Establece `CAO_HOME_DIR` antes del primer inicio para elegir otra ubicación absoluta.

La aplicación instalada y su estado de runtime son diferentes:

- el **candidato/instalación** contiene código versionado y recursos Web estáticos;
- la **raíz de estado** contiene la base de datos, datos mutables del operador y archivos secretos opcionales y restrictivos propiedad de ThreadCells, como el token de bot de Telegram;
- las CLIs de proveedores pueden conservar en otros lugares sus propias credenciales e historial de despliegue.

Haz copia de seguridad del estado mutable antes de reemplazar una instalación. Nunca confirmes en Git el estado de runtime ni las credenciales de proveedores.

## ¿Por qué un candidato local?

Un candidato es un directorio con forma de versión, compilado desde una revisión exacta del código fuente. Su manifiesto y sumas de comprobación te permiten verificar qué se ejecutará antes de modificar una instalación. La preparación y promoción pueden conservar el candidato anterior para revertir.

Esta disciplina es más deliberada que ejecutar directamente desde un checkout que cambia, pero evita que la Web UI, el código Python, la documentación y la identidad de compilación provengan silenciosamente de revisiones distintas.

## Instalación desde el archivo de Linux

[Archivo para Linux](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.1-beta/threadcells-1.2.1b0-local.tar.gz) · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.1-beta/threadcells-1.2.1b0-local.tar.gz.sha256)

Descarga los dos archivos en una carpeta vacía. Abre Bash allí y ejecuta las comprobaciones. Detente si hay errores. Si todo es correcto, omite la compilación y continúa con la vista previa de instalación en la misma terminal.

```bash
candidate="$PWD/threadcells-1.2.1b0-local" &&
sha256sum -c threadcells-1.2.1b0-local.tar.gz.sha256 &&
tar -xzf threadcells-1.2.1b0-local.tar.gz &&
python3 "$candidate/scripts/verify_local_candidate.py" --candidate "$candidate"
```

## Compila el candidato

Ejecuta estos comandos en un repositorio sin cambios locales. `--fetch` permite que npm y uv descarguen las dependencias de compilación. Omítelo para compilar sin conexión si ambas cachés están listas. La instalación aún puede descargar los paquetes de Python fijados para la ejecución.

```bash
output="$PWD/threadcells-candidate/$(git rev-parse HEAD)"
python3 scripts/build_local_candidate.py --fetch --output "$output"
candidate=$(find "$output" -maxdepth 1 -type d -name 'threadcells-*-local' -print -quit)
python3 scripts/verify_local_candidate.py --candidate "$candidate"
```

Resultado esperado: el verificador acepta el manifiesto, las sumas de comprobación, la documentación empaquetada y los archivos de aplicación. No instales un candidato cuya verificación falle.

## Previsualiza e instala

Elige un prefijo absoluto que la cuenta de runtime pueda ejecutar. El prefijo local al repositorio de abajo resulta cómodo para evaluación:

```bash
"$candidate/scripts/install-threadcells.sh" --source "$candidate" --prefix "$PWD/.threadcells" --dry-run
"$candidate/scripts/install-threadcells.sh" --source "$candidate" --prefix "$PWD/.threadcells"
```

La ejecución en seco va intencionadamente primero. Revisa su origen y destino y, después, ejecuta la instalación real.

## Verifica la CLI instalada

```bash
"$PWD/.threadcells/venv/bin/threadcells" info
"$PWD/.threadcells/venv/bin/threadcells" doctor
```

`doctor` comprueba las herramientas locales y también avisa si falta Codex. Aun así puedes abrir la consola. Ejecuta `providers list` después de arrancar el servidor.

## Inicia localmente

```bash
export PATH="$PWD/.threadcells/venv/bin:$PATH"
export THREADCELLS_MCP_SERVER_COMMAND="$PWD/.threadcells/venv/bin/threadcells-mcp-server"
threadcells-server --host 127.0.0.1 --port 9889
```

En otra shell:

```bash
curl -fsS http://127.0.0.1:9889/health
"$PWD/.threadcells/venv/bin/threadcells" providers list
```

Abre `http://127.0.0.1:9889`. Comprueba Settings → About y confirma que su versión y revisión coinciden con el candidato que verificaste.

Para una instalación manual, deja el proceso en primer plano. [Despliegue](deployment.md) explica cómo cambiar de versión en un servidor ya configurado. El inicio rápido no instala servicios del sistema.

## Fallos iniciales

- **`python3 -m venv` falla:** instala el paquete venv de Python de la distribución.
- **Falta `tmux`:** instálalo antes de iniciar agentes; la persistencia de terminales depende de él.
- **No se pueden compilar los recursos Web:** usa la referencia compatible de Node/npm, instala las dependencias bloqueadas y vuelve a compilar el candidato.
- **El proveedor indica CLI not installed:** instala el comando canónico de ese proveedor para el usuario de runtime o elige un proveedor ya preparado.
- **El proveedor está instalado pero no autenticado:** completa el flujo de inicio de sesión del proveedor como usuario de runtime y repite la comprobación previa.
- **El puerto 9889 está ocupado:** detén el proceso local en conflicto o elige otro puerto loopback y úsalo de forma coherente.
- **El navegador de otra máquina no puede conectarse:** esto es normal para un listener loopback. Usa [Acceso remoto](remote-access.md).

## Límites de eliminación

Eliminar un prefijo de instalación no elimina de forma segura el estado operativo, credenciales de proveedor, repositorios Git, worktrees, copias de seguridad ni definiciones de servicios. Detén ThreadCells, crea una copia de seguridad verificada e identifica cada una de esas categorías por separado. Usa Housekeeping para los artefactos de runtime aptos; no elimines recursivamente la raíz de estado como atajo para desinstalar.

Después, sigue [Tu primer proyecto y agente](first-agent.md).
