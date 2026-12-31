---
slug: overview
source: docs/OVERVIEW.md
source_sha256: sha256:0b0a6b697f31dcdb99ca1f1d23a15e9753c320e08a31f870beac7af0f6117e0b
---

# Comece aqui: o que é o ThreadCells?

Execute agentes em um PC com Windows (prévia x64), em um computador Linux ou em um servidor Linux. Cada sessão reúne o projeto, os terminais dos agentes, as tarefas e os resultados. O ThreadCells gerencia as árvores de trabalho do Git e acompanha as tarefas entre as respostas do modelo. Você controla os limites de recursos, as permissões de escrita, as alterações protegidas e a revisão final.

Se você sabe usar Git, SSH e um agente de programação de linha de comando, já tem a base necessária para começar. Não é preciso entender a arquitetura interna do ThreadCells antes de iniciar um trabalho útil.

## Por que usá-lo?

Um único terminal de agente de programação é fácil de entender. Vários terminais tornam-se mais difíceis: dois agentes podem editar a mesma branch, uma compilação pode esgotar a memória, um supervisor pode desaparecer antes de coletar uma revisão e o fim de um terminal não significa necessariamente que a missão solicitada foi concluída.

O ThreadCells torna essas relações explícitas e mantém seu próprio ambiente operacional. Ele é especialmente útil quando você quer:

- manter agentes de longa execução visíveis e reconectáveis;
- dar a trabalhadores paralelos worktrees gerenciados e separados;
- permitir que um supervisor delegue implementação e revisão;
- receber resultados e mensagens do Inbox sem copiá-los manualmente entre terminais;
- continuar uma missão lógica entre turnos do provedor e reinicializações normais;
- limitar separadamente os turnos do modelo, o trabalho ativo e as tarefas pesadas do host;
- preservar resultados mesmo depois que um terminal encerra;
- monitorar a pressão do host e limpar com segurança resíduos descartáveis de runtime, logs, cache, compilação e lançamento do ThreadCells;
- exigir uma decisão do proprietário antes de uma etapa sensível ou ambígua.

O ThreadCells foi projetado para um operador confiável ou uma pequena equipe confiável em um host que controlam. Ele não é um sandbox multi-inquilino hostil.

## O ciclo básico

```text
Create a session and choose a project and agent
        ↓
Give the agent or supervisor the job
        ↓
Watch the coordinated workflow and host state
        ↓
ThreadCells continues eligible work across model turns
        ↓
Step in only for an explicit owner decision or final review
```

O agente continua sendo executado pela CLI nativa do provedor. O ThreadCells coordena o trabalho ao redor dela; não substitui o provedor. O Housekeeping protege o trabalho ativo, o estado durável, os backups e os lançamentos atual/de recuperação, e recupera somente candidatos cuja propriedade e elegibilidade possam ser comprovadas. Isso reduz a supervisão manual dos resíduos do ThreadCells, mas não garante que o host físico jamais falhe.

## Sua primeira sessão

1. Siga o [início rápido](getting-started.md) para verificar o ambiente, compilar o aplicativo e iniciar o servidor.
2. Se a verificação falhar ou se preferir instalar manualmente, consulte [Instalação](installation.md).
3. Se estiver em outro computador, configure o [acesso remoto](remote-access.md) antes de abrir o console.
4. Em [Seu primeiro projeto e agente](first-agent.md), peça uma pequena alteração e envie as diferenças para outro agente.
5. Leia [Conceitos básicos](concepts.md) para entender como projetos, sessões e fluxos de trabalho se relacionam.

Depois disso, [Provedores](providers.md), [Perfis](profiles.md) e [Fluxos de trabalho e resultados duráveis](workflows-and-results.md) explicam o principal modelo operacional. [Operações](operations.md) cobre as verificações rotineiras para manter uma instalação saudável.

## O que o ThreadCells não faz

Os worktrees do ThreadCells organizam escritas; eles não isolam um agente do host em sandbox. O ThreadCells também não adiciona uma proteção geral de login à Web UI. Mantenha o servidor somente em loopback e use encaminhamento SSH ou um proxy reverso autenticado para acesso remoto.

A versão atual é uma prévia técnica. Leia [Modelo de segurança](security-model.md) e [Limitações](limitations.md) antes de colocar repositórios valiosos sob o controle de agentes.

## Criador e mantenedor

O ThreadCells foi criado e é mantido por [Subaev Ruslan](https://github.com/IUnknown404I), com contribuições da comunidade ThreadCells. Ele nasceu da necessidade prática de operar vários agentes de programação CLI nativos com controle operacional mais sólido, resultados duráveis e segurança de recursos.
