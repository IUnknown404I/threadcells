---
slug: profiles
source: docs/PROFILES.md
source_sha256: sha256:781f4982d9b1c254c2ba3d806cf713b53697398f49e61d527cc56625f8e8a0f6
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
| `frontend` | Criar um formulário acessível para computador e celular | Escrita na área de trabalho |
| `investigator` | Identificar a causa de uma falha e explicar como reproduzi-la | Somente leitura |

Ao criar uma sessão ou adicionar um agente, escolha o provedor e o modelo para qualquer um dos seis perfis integrados. Use um modelo disponível na sua conta. As ferramentas do provedor determinam as ações disponíveis.

O ThreadCells inicia agentes sem senha de operador. Entre na conta do provedor antes do primeiro uso. Alterações protegidas em Configurações exigem autorização.

## Personalize um perfil

Em **Configurações → Perfis**, duplique um perfil integrado. Dê um nome à cópia, edite as instruções e confira as ferramentas e permissões na prévia. Teste com uma tarefa pequena.

Cada inicialização registra a versão do perfil. As sessões existentes mantêm as configurações originais. Os identificadores antigos de perfis sem privilégios especiais continuam compatíveis.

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
