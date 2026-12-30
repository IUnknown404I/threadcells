---
slug: first-agent
source: docs/FIRST_AGENT.md
source_sha256: sha256:3d1afa010d5f605055ec618882889b3a803fe875c672d637d53234c821fcd602
---
# Tu primer proyecto y agente

Pide a un agente que edite un README de ejemplo y comprueba los cambios. Deja el servidor en marcha después del [inicio rápido](../QUICK_SETUP.md). Instala la [CLI del proveedor](PROVIDERS.md) e inicia sesión con la cuenta que ejecuta ThreadCells.

## 1. Crea un repositorio de prueba

Ejecuta estos comandos en otra terminal del servidor. Guarda la ruta absoluta que aparece en la última línea. El nombre y el correo del autor solo se aplican a este commit de ejemplo.

```bash
(
  set -e
  project=$(mktemp -d "$HOME/threadcells-first.XXXXXXXX")
  git init -q "$project"
  printf '# First project\n' > "$project/README.md"
  git -C "$project" add README.md
  git -C "$project" -c user.name=Demo -c user.email=demo@example.invalid commit -qm 'First project'
  printf '%s\n' "$project"
)
```

## 2. Registra el proyecto e inicia una sesión

Abre `http://127.0.0.1:9889`. Si el servidor es remoto, establece primero el [túnel SSH](REMOTE_ACCESS.md).

1. En **Settings → General → Projects**, pulsa **Register New Project**. Introduce un nombre, pega la ruta del paso 1 y deja sin marcar la opción de crear el directorio. Pulsa **Register project**, revisa la ruta y confirma.
2. Elige **Home → Create Session**. Selecciona un proveedor disponible y un [perfil](PROFILES.md) compatible. Por ejemplo, usa `developer_terra_medium` si tu cuenta de Codex permite acceder a su modelo.
3. En **Project**, selecciona el proyecto de prueba y comprueba la ruta. Pulsa **Create Session** una sola vez para iniciar la terminal. Enviarás la tarea en el siguiente paso.

## 3. Envía la tarea

En **Agents → Sessions**, despliega la nueva sesión. Busca **Isolated managed workspace** en la tarjeta del agente. Guarda esa ruta para la revisión. Pulsa **Open Workflow Composer**, pega la petición de abajo y pulsa **Send task**.

```text
Add a two-line Usage section to README.md. Change only that file.
Leave the change uncommitted. Do not push or deploy.
Run git diff --check and report the working directory and result.
```

Espera la respuesta en la terminal. Si el agente no arranca, comprueba **Settings → Providers** y la [capacidad disponible](RESOURCE_MODEL.md). Si la tarea sigue en cola, consulta [Solución de problemas](TROUBLESHOOTING.md).

## 4. Comprueba el resultado

Abre **History** en la tarjeta del agente y cambia a la pestaña **History**. Pulsa **Show details** para ver la tarea y el resultado guardado, si lo hay. Antes de eliminar la sesión, compara el informe con los archivos.

Sustituye la ruta de ejemplo por la del árbol de trabajo del agente del paso 3. Ejecuta los comandos en el servidor. El repositorio original del paso 1 puede seguir sin cambios.

```bash
workspace="/replace/with/the/agent/worktree"
git -C "$workspace" status --short
git -C "$workspace" diff HEAD -- README.md
```

Solo debería haberse modificado `README.md`. Revisa las diferencias antes de aceptar los cambios. Como segundo ejercicio, prueba a [delegar una tarea](WORKFLOWS_AND_RESULTS.md) y compara los [árboles de trabajo gestionados](PROJECTS_AND_WORKTREES.md).
