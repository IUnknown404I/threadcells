---
slug: getting-started
source: QUICK_SETUP.md
source_sha256: sha256:a2268fd6a06529d2c90103ddb4c7cc668b44f484aa3bd6b956fed06788976770
---
# Inicio rápido de ThreadCells

Usa una cuenta sin privilegios en un servidor Ubuntu o Debian de confianza. Instala Python 3.11 o posterior, Git, tmux, [uv](https://docs.astral.sh/uv/getting-started/installation/) y [Node.js 24 con npm](https://nodejs.org/en/download). Puedes explorar la consola antes de iniciar sesión con un proveedor.

## Clona el repositorio y arranca el servidor

```bash
git clone https://github.com/IUnknown404I/threadcells.git
cd threadcells
python3 scripts/quickstart.py --check
python3 scripts/quickstart.py
```

La comprobación detecta las herramientas que faltan y si el puerto está ocupado, sin instalar nada. El último comando descarga las dependencias, compila la interfaz y el paquete de Python a partir del commit actual, verifica los archivos y los instala en `.threadcells`. El servidor se ejecuta en primer plano. Los servicios del sistema y las reglas del cortafuegos permanecen intactos.

Antes de arrancar, detén cualquier otro servidor de ThreadCells que use el mismo directorio de datos. Añade `--install-only` para detenerte tras la instalación o `--port 19889` para usar otro puerto local. Consulta [Instalación](docs/INSTALLATION.md) para compilar manualmente o resolver problemas.

## Abre la consola

En el servidor, abre `http://127.0.0.1:9889`. Desde un portátil, sustituye `user@server` por tu destino SSH y mantén este túnel abierto mientras usas la misma dirección en el navegador.

```bash
ssh -N -L 127.0.0.1:9889:127.0.0.1:9889 user@server
```

Comprueba el servidor desde otra terminal. La respuesta debe ser HTTP 200.

```bash
curl -fsS http://127.0.0.1:9889/health
```

La consola carece de una pantalla de acceso general. Limita la escucha a la interfaz local. Consulta otras opciones en [Acceso remoto](docs/REMOTE_ACCESS.md).

## Ejecuta un agente y retoma el trabajo

Con la misma cuenta, instala la [CLI del proveedor](docs/PROVIDERS.md) e inicia sesión. Sigue la guía [Tu primer agente](docs/FIRST_AGENT.md) y luego practica la delegación con el [ejemplo inicial](examples/threadcells-starter/README.md).

Detén el servidor con `Ctrl-C`. Vuelve a ejecutar `python3 scripts/quickstart.py` para usar la versión ya instalada. En Agentes, comprueba qué terminales siguen activas en tmux. La base de datos y el historial se guardan por defecto fuera del repositorio. Haz una copia antes de [actualizar](docs/UPGRADING.md).
