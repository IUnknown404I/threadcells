---
slug: control-plane-artifacts
source: docs/CONTROL_PLANE_ARTIFACTS.md
source_sha256: sha256:2dd3638b7c2793cbe2d3e78e457029422ecf19fb5951b444bf02f2cf594b01ce
---
# Artefatos do plano de controle e fluxo de trabalho com IA

O ThreadCells inclui definições JSON Schema Draft 2020-12 para perfis, provedores e adaptadores. Os arquivos ProfileDefinition V1, ProviderConfiguration V1, AdapterManifest V1 e AdapterCapabilities V1 ficam em `schemas/v1` na versão candidata local e em `cli_agent_orchestrator/public_schemas/v1` no pacote wheel.

Use `threadcells profiles schema|example` ou `threadcells providers schema|example` para obter um documento inicial. Valide antes de importar. Falhas de campo são registros estáveis de ponteiro JSON, e não valores brutos refletidos. As importações pela UI, CLI e API chamam o mesmo serviço e criam revisões imutáveis.

## Fluxo de trabalho de artefatos assistido por IA

1. Busque o esquema, o exemplo e o prompt seguro de geração relevantes em `/api/v1/profiles/ai-prompt` ou `/api/v1/providers/ai-prompt`.
2. Peça ao modelo que retorne apenas um objeto JSON. Não forneça credenciais, caminhos privados, comandos executáveis, flags de shell ou comandos MCP não revisados.
3. Inspecione manualmente identificadores, referências de provedores, autoridade, ferramentas, tempos limite e instruções.
4. Execute `validate`; corrija cada problema de ponteiro JSON.
5. Revise o arquivo antes da importação e liste cada ferramenta necessária.
6. Use a prévia resolvida antes do lançamento e exporte após a importação para confirmar o artefato canônico com dados sensíveis removidos.

Revise o JSON gerado por IA como qualquer entrada externa. Um perfil pode referenciar recursos MCP registrados. Os perfis integrados são imutáveis. Use o login do provedor. A exportação exclui credenciais.
