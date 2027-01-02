---
slug: profiles
source: docs/PROFILES.md
source_sha256: sha256:5ba0d5e686209b3425e22884038f7086f5c2172a94f22b84c04e44aa6c3e26e4
---

# Perfis

Ao criar uma sessão, o perfil padrão é `supervisor`. Descreva o resultado esperado e como verificá-lo. O supervisor planeja o trabalho, delega tarefas e revisa os resultados.

## Escolha uma função

A tabela mostra as ferramentas de cada função. O ambiente isolado do Codex para `supervisor` permite escrever na área de trabalho, mas as ferramentas e instruções do supervisor se limitam à leitura de arquivos e à coordenação. Ele delega todas as alterações a `developer` ou `frontend`.

| Perfil | Exemplo de tarefa | Acesso |
| --- | --- | --- |
| `supervisor` | Coordenar uma correção e uma revisão independente | Leitura e coordenação |
| `developer` | Corrigir uma falha e adicionar um teste de regressão | Escrita na área de trabalho |
| `reviewer` | Verificar regressões e lacunas nos testes das alterações | Somente leitura |
| `architect` | Comparar opções de migração e planejar a transição | Somente leitura |
| Designer de UX/UI (`frontend`) | Projetar o fluxo de compra no celular e, se solicitado, implementá-lo e testar a navegação pelo teclado | Escrita na área de trabalho |
| `investigator` | Identificar a causa de uma falha e explicar como reproduzi-la | Somente leitura |

Ao criar uma sessão ou adicionar um agente, escolha o provedor e o modelo para qualquer um dos seis perfis integrados. Use um modelo disponível na sua conta. As ferramentas do provedor determinam as ações disponíveis.

Entre na conta antes de iniciar o agente. Você pode salvar o perfil antes de conectar a CLI.

## Personalize um perfil

Em **Configurações → Perfis**, crie um perfil ou use uma função como base. Dê um nome, escolha a função e confira suas permissões e instruções. Adicione suas instruções, escolha o provedor e o modelo e salve. Ao criar a sessão, escolha o perfil personalizado.

O editor aceita Codex, Claude Code, Gemini CLI, Kimi CLI (Linux), DeepSeek API, DeepSeek Harness e conexões Model API salvas. Outras CLIs exigem um agente próprio. Para equipes mistas, use o supervisor integrado. Agentes em execução mantêm sua versão.

## Importação e exportação

Verifique o esquema e valide o arquivo antes de importar. Guarde as credenciais separadamente.

```bash
threadcells profiles schema
threadcells profiles example
threadcells profiles export
threadcells profiles validate /path/to/profile.json
threadcells profiles import /path/to/profile.json
```

[Limites de capacidade](resource-model.md) · [Fluxos e resultados](workflows-and-results.md)
