---
slug: first-agent
source: docs/FIRST_AGENT.md
source_sha256: sha256:a7a3cfd2096f3621be520c79ebdeb158984162f3a09a5a93d03f3e0350bd63c3
---
# Tu primer proyecto y agente

Pide a un agente que edite un README de ejemplo y comprueba los cambios. Deja el servidor en marcha después del [inicio rápido](getting-started.md). Instala la [CLI del proveedor](providers.md) e inicia sesión con la cuenta que ejecuta ThreadCells.

## Crea un repositorio de prueba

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

## Registra el proyecto e inicia una sesión

Abre `http://127.0.0.1:9889`. Si el servidor es remoto, establece primero el [túnel SSH](remote-access.md).

1. En **Settings → General → Projects**, pulsa **Register New Project**. Introduce un nombre, pega la ruta y deja sin marcar la opción de crear el directorio. Pulsa **Register project**, revisa la ruta y confirma.
2. Elige **Home → Create Session**. Selecciona un proveedor disponible y un [perfil](profiles.md) compatible. Por ejemplo, usa `developer_terra_medium` si tu cuenta de Codex permite acceder a su modelo.
3. En **Project**, selecciona el proyecto de prueba y comprueba la ruta. Pulsa **Create Session** una sola vez para iniciar la terminal. Enviarás la tarea en el siguiente paso.

## Envía la tarea

En **Agents → Sessions**, despliega la nueva sesión si sigue cerrada. En la tarjeta del agente, pulsa **Open Workflow Composer**, pega la petición de abajo y pulsa **Send task**.

```text
Add a two-line Usage section to README.md. Change only that file.
Leave the change uncommitted. Do not push or deploy.
Run git diff --check and report the working directory and result.
```

Espera la respuesta en la terminal. Si el agente no arranca, comprueba **Settings → Providers** y la [capacidad disponible](resource-model.md). Si la tarea sigue en cola, consulta [Solución de problemas](troubleshooting.md).

## Comprueba el resultado

Abre **History** en la tarjeta del agente y cambia a la pestaña **History**. Pulsa **Show details** para ver la tarea y el resultado guardado, si lo hay. Antes de eliminar la sesión, compara el informe con los archivos.

Vuelve a la tarjeta del agente y pulsa **Copy workspace path** junto a **Isolated managed workspace**. Sustituye la ruta del ejemplo y ejecuta los comandos en el servidor. El repositorio original puede seguir sin cambios.

```bash
workspace="/replace/with/the/agent/worktree"
git -C "$workspace" status --short
git -C "$workspace" diff HEAD -- README.md
```

Solo debería haber cambiado `README.md`. Antes de aceptar los cambios, comprueba que has revisado el [árbol de trabajo gestionado](projects-and-worktrees.md) correcto.

## Envía las diferencias a otro agente para su revisión

1. En la misma sesión activa, selecciona **Add Agent**. Elige el proyecto de prueba, un proveedor disponible y un perfil compatible. Pulsa **Add** y espera a que el segundo terminal esté listo.
2. Abre **Inbox** en la ficha del segundo agente. Comprueba el ID del terminal. Pega la petición de abajo y añade las diferencias que acabas de revisar. El otro agente puede usar un árbol de trabajo distinto.
3. Elimina los datos privados y pulsa **Send** una sola vez. **Delivered** indica que el mensaje llegó al terminal. Lee allí la respuesta y compárala con las diferencias.

```text
Review only the README.md diff pasted below. Check that it adds a two-line
Usage section. Report any issue in the terminal. Do not edit files,
run commands or delegate work.
```

Una respuesta en el terminal puede no quedar guardada como resultado. Si la tarea terminó con un resultado de texto guardado, abre **History** del agente o de la sesión. En la pestaña **History**, selecciona **Show details → Forward result** y elige otro agente en ejecución de la misma sesión. Comprueba el destinatario y edita el borrador en **Inbox** antes de pulsar **Send**. Solo se enviará el texto del borrador.

El mensaje se envía en tu nombre. Los permisos de escritura se mantienen y no se crea ninguna subtarea. Para delegar y seguir el resultado, compara [Assign y Handoff](workflows-and-results.md).
