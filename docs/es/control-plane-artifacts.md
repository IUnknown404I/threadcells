---
slug: control-plane-artifacts
source: docs/CONTROL_PLANE_ARTIFACTS.md
source_sha256: sha256:2dd3638b7c2793cbe2d3e78e457029422ecf19fb5951b444bf02f2cf594b01ce
---

# Artefactos del plano de control y flujo de trabajo con IA

ThreadCells incluye esquemas JSON Schema Draft 2020-12 para perfiles, proveedores y adaptadores. Encontrarás ProfileDefinition V1, ProviderConfiguration V1, AdapterManifest V1 y AdapterCapabilities V1 en `schemas/v1` de la versión candidata local y en `cli_agent_orchestrator/public_schemas/v1` del paquete wheel.

Use `threadcells profiles schema|example` o `threadcells providers schema|example` para obtener un documento inicial. Valídelo antes de importarlo. Los fallos de campos son registros estables con punteros JSON, no valores sin procesar reflejados. Las importaciones desde UI, CLI y API llaman al mismo servicio y crean revisiones inmutables.

## Flujo de trabajo de artefactos asistido por IA

1. Obtenga el esquema, el ejemplo y el prompt de generación seguro correspondientes desde `/api/v1/profiles/ai-prompt` o `/api/v1/providers/ai-prompt`.
2. Pida al modelo que devuelva un único objeto JSON. No proporcione credenciales, rutas privadas, comandos ejecutables, indicadores de shell ni comandos MCP sin revisar.
3. Inspeccione manualmente los identificadores, las referencias a proveedores, la autoridad, las herramientas, los tiempos de espera y las instrucciones.
4. Ejecute `validate`; resuelva cada incidencia de puntero JSON.
5. Revisa el archivo antes de importarlo e indica cada herramienta necesaria.
6. Use la vista previa resuelta antes del inicio y exporte después de importar para confirmar el artefacto canónico redactado.

Revisa el JSON generado por IA como cualquier entrada externa. Un perfil puede hacer referencia a capacidades MCP registradas. Los perfiles integrados son inmutables. Usa el inicio de sesión del proveedor. Las exportaciones excluyen las credenciales.
