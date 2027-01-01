---
slug: profiles
source: docs/PROFILES.md
source_sha256: sha256:5ba0d5e686209b3425e22884038f7086f5c2172a94f22b84c04e44aa6c3e26e4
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
| Diseño UX/UI (`frontend`) | Diseñar el proceso de compra en móvil y, si se solicita, implementarlo y comprobar la navegación con teclado | Escritura en el área de trabajo |
| `investigator` | Localizar la causa de un fallo y explicar cómo reproducirlo | Solo lectura |

Al crear una sesión o añadir un agente puedes elegir proveedor y modelo para cualquiera de los seis perfiles integrados. Usa un modelo disponible en tu cuenta. Las herramientas del proveedor determinan las acciones disponibles.

Inicia sesión antes de ejecutar el agente. Puedes guardar un perfil antes de conectar la CLI.

## Personaliza un perfil

En **Ajustes → Perfiles**, crea un perfil o usa un rol como plantilla. Escribe el nombre, elige el rol y revisa sus permisos e instrucciones. Añade tus instrucciones, selecciona proveedor y modelo y guarda. Al crear la sesión, selecciona tu perfil personalizado.

El editor admite Codex, Claude Code, Gemini CLI, Kimi CLI (Linux), DeepSeek API, DeepSeek Harness y conexiones Model API guardadas. Otras CLI necesitan un agente propio. Usa el supervisor integrado para equipos mixtos. Los agentes en curso conservan su versión.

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
