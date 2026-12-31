---
slug: getting-started
source: QUICK_SETUP.md
source_sha256: sha256:a30531c4b8da8041f7dae6a2cc02c82e4c88afd68b2defbe0618f4ed18fd0896
---
# Inicio rápido de ThreadCells

## Windows x64 en versión preliminar

**[Descargar para Windows 11 x64](https://github.com/IUnknown404I/threadcells/releases/download/v1.1.0-beta/ThreadCells-1.1.0-beta-windows-x64-preview-setup.exe)** · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.1.0-beta/ThreadCells-1.1.0-beta-windows-x64-preview-setup.exe.sha256)

Versión preliminar sin firma digital. Verifica la suma antes de ejecutar el instalador. Instala Git for Windows. Guarda el instalador y la suma de verificación en la misma carpeta.

Compara el SHA-256 de `Get-FileHash` con el primer valor del archivo `.sha256`. Si no coincide, detente.

1. Tras verificarlo, abre el instalador con tu cuenta de Windows. Elige el idioma y una carpeta vacía en un disco local. Abre ThreadCells desde Inicio. Incluye Python y ConPTY. Puedes abrir la consola sin WSL, Docker ni Node.js.
2. En `http://127.0.0.1:9889`, abre **Configuración → General → Proyectos**. Registra un repositorio de confianza con la ruta local completa, por ejemplo `D:\Projects\Storefront`.
3. En **Configuración → Proveedores**, [conecta](providers.md) Codex, Claude Code, DeepSeek Harness o DeepSeek API. Para instalar Codex o Harness desde aquí necesitas Node.js y npm. La API directa solo requiere una clave de DeepSeek y funciona sin CLI.
4. Al crear una sesión con `code_supervisor`, elige el proveedor y el modelo de cada rol en **Proveedores para tareas delegadas**. El desarrollador y el revisor heredan las opciones del supervisor hasta que las cambies. Se inician al recibir una tarea.
5. Inicia un agente. Cerrar el navegador mantiene los agentes activos

[Windows x64 en versión preliminar](installation.md)

## Equipo o servidor Linux

Usa una cuenta sin privilegios en un servidor Ubuntu o Debian de confianza. Instala Python 3.11 o posterior, Git, tmux, [uv](https://docs.astral.sh/uv/getting-started/installation/) y [Node.js 24 con npm](https://nodejs.org/en/download). Puedes explorar la consola antes de iniciar sesión con un proveedor.

## Clona el repositorio y arranca el servidor

```bash
git clone --branch v1.1.0-beta https://github.com/IUnknown404I/threadcells.git &&
cd threadcells &&
python3 scripts/quickstart.py --check &&
python3 scripts/quickstart.py
```

La comprobación detecta las herramientas que faltan y si el puerto está ocupado, sin instalar nada. El último comando descarga las dependencias, compila la interfaz y el paquete de Python a partir del commit actual, verifica los archivos y los instala en `.threadcells`. El servidor se ejecuta en primer plano. Los servicios del sistema y las reglas del cortafuegos permanecen intactos.

Antes de arrancar, detén cualquier otro servidor de ThreadCells que use el mismo directorio de datos. Añade `--install-only` para detenerte tras la instalación o `--port 19889` para usar otro puerto local. Consulta [Instalación](installation.md) para compilar manualmente o resolver problemas.

## Abre la consola

En el servidor, abre `http://127.0.0.1:9889`. Desde un portátil, sustituye `user@server` por tu destino SSH y mantén este túnel abierto mientras usas la misma dirección en el navegador.

```bash
ssh -o ExitOnForwardFailure=yes -N -L 127.0.0.1:9889:127.0.0.1:9889 user@server
```

Comprueba el servidor desde otra terminal. La respuesta debe ser HTTP 200.

```bash
curl -fsS http://127.0.0.1:9889/health
```

La consola carece de una pantalla de acceso general. Limita la escucha a la interfaz local. Consulta otras opciones en [Acceso remoto](remote-access.md).

## Ejecuta un agente y retoma el trabajo

En un servidor, desbloquea el acceso de operador antes de iniciar sesión o cambiar claves. Si no hay un operador configurado, la aplicación de Windows solicita confirmación.

En **Configuración > Proveedores**, [conecta](providers.md) Codex, Claude Code, DeepSeek Harness o DeepSeek API. Para un equipo mixto, elige un proveedor para cada función de supervisión, desarrollo y revisión. La API directa solo requiere una clave de DeepSeek. En [Tu primer proyecto y agente](first-agent.md) pedirás a un agente que modifique un README de prueba y enviarás las diferencias a otro para su revisión. El [ejemplo de delegación](../../examples/threadcells-starter/README.md) muestra cómo puede repartir el trabajo un supervisor.

Detén el servidor con `Ctrl-C`. Vuelve a ejecutar `python3 scripts/quickstart.py` para usar la versión ya instalada. En Agentes, comprueba qué terminales siguen activas en tmux. La base de datos y el historial se guardan por defecto fuera del repositorio. Haz una copia antes de [actualizar](upgrading.md).
