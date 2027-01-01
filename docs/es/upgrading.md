---
slug: upgrading
source: docs/UPGRADING.md
source_sha256: sha256:6ad8dd1d585eb8bb2f0560fd0d506d0a2774f6a0906c7f61197d7c6e60a4bdc7
---

# Actualización de ThreadCells

## Actualizar en Windows

En Configuración → Acerca de verás tu versión y un enlace a GitHub si hay una actualización. Tú decides cuándo instalarla. Termina las tareas, sal desde el área de notificación y guarda una copia de datos y proyectos. Verifica la suma de comprobación e instala en la misma carpeta. Comprueba el historial y las conexiones.

## Linux

Una actualización es una promoción controlada de candidato con un rollback verificado, no una sobrescritura in situ de los archivos que casualmente se estén ejecutando.

Si usaste el [inicio rápido](getting-started.md), detén el servidor tras las comprobaciones siguientes. Conserva el repositorio anterior para poder volver atrás y clona el commit revisado en otro directorio. Ejecuta `python3 scripts/quickstart.py` con la misma cuenta y el mismo directorio de datos. Nunca ejecutes ambas versiones con la misma base de datos a la vez. Los pasos de preparación y promoción se aplican solo a servidores administrados.

## Antes de la actualización

- Lea las notas de release y [Limitaciones](limitations.md).
- Confirme la salud actual y las identidades de compilación activa/de rollback.
- Deje que las operaciones críticas de proveedor/pesadas alcancen un límite seguro.
- Inspeccione los flujos de trabajo abiertos y los resultados entregados.
- Cree una copia de seguridad coherente y ejecute comprobaciones de integridad de la base de datos.
- Conserve el candidato actual como rollback.

## Compilar y verificar

Desde el commit de código fuente previsto:

```bash
output="$PWD/threadcells-candidate/$(git rev-parse HEAD)"
python3 scripts/build_local_candidate.py --fetch --output "$output"
candidate=$(find "$output" -maxdepth 1 -type d -name 'threadcells-*-local' -print -quit)
python3 scripts/verify_local_candidate.py --candidate "$candidate"
```

No promocione si la identidad del candidato difiere del commit revisado o si fallan las comprobaciones de docs/Web/compilación.

## Preparar y promocionar

Use las herramientas canónicas de despliegue local para preparar el candidato sin cambiar el puntero activo. Verifique los archivos preparados, después promocione de forma atómica y reinicie solo los servicios ThreadCells que consumen el release.

Resultado esperado: Settings → About, el pie de página de Docs y los metadatos de release identifican la misma revisión de candidato.

## Comprobaciones posteriores a la actualización

1. `curl -fsS http://127.0.0.1:9889/health`
2. Abra Home e inspeccione el estado de capacidad/disco.
3. Abra Agents/Flows existentes y confirme que se mantienen las relaciones duraderas.
4. Compare la disponibilidad de proveedores en Settings y Spawn.
5. Confirme que la autorización de operador está configurada y que las mutaciones protegidas siguen bloqueadas hasta desbloquear.
6. Abra Statistics y confirme que una actualización/reinicio no duplica el uso.
7. Abra rutas de Docs y verifique la identidad de la compilación empaquetada.
8. Compruebe el streaming/reconexión de terminal.
9. Verifique que el manifiesto de PWA y el service worker no almacenan solicitudes dinámicas en caché.
10. Abra Settings → Telegram y confirme su estado seguro de configuración; si las credenciales nativas ya estaban configuradas, ejecute las comprobaciones explícitas de conexión y mensaje de prueba.
11. Para un agente abierto que atraviese la promoción, confirme que cualquier reinicialización de conexión de control se complete una vez y que continúe su mismo flujo de trabajo duradero sin una reactivación del propietario ni un hijo/efecto duplicado.

## Reparaciones históricas

Una actualización puede incluir una reparación de datos limitada. Ejecútela solo cuando la evidencia de origen sea determinista, manténgala idempotente y registre los recuentos antes/después. La telemetría de proveedor ausente debe seguir ausente; nunca invente uso histórico.

## Rollback

Si la aceptación falla de forma material:

1. conserve el candidato fallido y los registros seguros pertinentes;
2. cambie el puntero activo canónico al candidato de rollback verificado;
3. reinicie solo los servicios necesarios;
4. verifique la compilación de rollback y las superficies principales;
5. restaure la base de datos previa a la actualización solo si la compatibilidad de esquema/datos lo requiere.

No use Git reset destructivo ni elimine evidencia de runtime más reciente para simular un rollback.

Un Full Cleanup confirmado explícitamente es la excepción a la retención normal de releases locales: elimina todas las releases inactivas demostradas, incluido el rollback seleccionado durante el despliegue, y deja solo la release activa e inmutable. No lo ejecute durante la aceptación de una actualización ni mientras se esté ejecutando algún agente. Después de un Full Cleanup correcto, restaure la disponibilidad de rollback solo mediante la preparación de otra release verificada e inmutable; nunca la reconstruya a partir de un directorio no verificado.

Consulte [Despliegue local](deployment.md) y [Copia de seguridad y restauración](backup-and-restore.md).
