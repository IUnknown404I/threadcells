---
slug: profiles
source: docs/PROFILES.md
source_sha256: sha256:781f4982d9b1c254c2ba3d806cf713b53697398f49e61d527cc56625f8e8a0f6
---

# Perfiles

Al crear una sesión se selecciona `supervisor` de forma predeterminada. Describe el resultado y cómo comprobarlo. El supervisor planifica el trabajo, delega tareas y revisa los resultados.

## Elige una función

La tabla muestra las herramientas de cada rol. El entorno aislado de Codex para `supervisor` permite escribir en el espacio de trabajo, pero las herramientas e instrucciones del supervisor se limitan a la lectura de archivos y la coordinación. Delega todos los cambios en `developer` o `frontend`.

| Perfil | Ejemplo de tarea | Acceso |
| --- | --- | --- |
| `supervisor` | Coordinar una corrección y su revisión independiente | Lectura y coordinación |
| `developer` | Corregir un fallo y añadir una prueba de regresión | Escritura en el área de trabajo |
| `reviewer` | Buscar regresiones y pruebas pendientes en los cambios | Solo lectura |
| `architect` | Comparar opciones de migración y planificar el cambio | Solo lectura |
| `frontend` | Crear un formulario accesible para escritorio y móvil | Escritura en el área de trabajo |
| `investigator` | Localizar la causa de un fallo y explicar cómo reproducirlo | Solo lectura |

Al crear una sesión o añadir un agente puedes elegir proveedor y modelo para cualquiera de los seis perfiles integrados. Usa un modelo disponible en tu cuenta. Las herramientas del proveedor determinan las acciones disponibles.

ThreadCells inicia agentes sin contraseña de operador. Inicia sesión con tu proveedor antes del primer uso. Los cambios protegidos en Ajustes requieren autorización.

## Personaliza un perfil

En **Ajustes → Perfiles**, duplica un perfil integrado. Pon nombre a la copia, edita las instrucciones y revisa las herramientas y permisos en la vista previa. Haz una prueba con una tarea pequeña.

Cada inicio registra la versión del perfil. Las sesiones existentes conservan sus ajustes. Se mantienen los identificadores anteriores de perfiles sin privilegios especiales.

## Importar y exportar

Revisa el esquema y valida el archivo antes de importarlo. Guarda las credenciales por separado.

```bash
threadcells profiles schema
threadcells profiles example
threadcells profiles export
threadcells profiles validate /path/to/profile.json
threadcells profiles import /path/to/profile.json
```

[Límites de capacidad](resource-model.md) · [Flujos y resultados](workflows-and-results.md)
