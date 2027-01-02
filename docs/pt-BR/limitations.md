---
slug: limitations
source: docs/LIMITATIONS.md
source_sha256: sha256:2746df94642ce8915613dff9c69acc5068bf59441bf2568ee1b02861eff7b08a
---

# Limitações atuais

Execute agentes em um PC com Windows (prévia x64), em um computador Linux ou em um servidor Linux.

## Plataforma e escala

- O ThreadCells funciona no Ubuntu e Debian. A prévia sem assinatura para Windows 11 x64 usa ConPTY e discos locais fixos. No Windows, não há MCP gerenciado para o Kimi nem limpeza privilegiada do Linux.
- Fechar o navegador mantém os agentes em execução. Parar o ThreadCells no Windows encerra os processos deles. O histórico é preservado. Tarefas incompletas não reiniciam automaticamente.
- Um plano de controle local e banco de dados SQLite coordenam uma frota moderada em um host.
- Limites de capacidade reduzem a contenção, mas não criam contêineres rígidos de CPU/memória nem garantem throughput.
- Instalações muito grandes, multi-host, altamente disponíveis ou escaladas horizontalmente estão fora do contrato atual.

## Confiança e isolamento

- Agentes nativos são executados com o acesso de sistema operacional do usuário de runtime.
- Worktrees isolam checkouts Git, não a segurança de sistema de arquivos ou rede.
- Adaptadores de provedores são pacotes executáveis confiáveis.
- O sistema não foi projetado para multitenancy hostil ou inscrição pública não confiável.

## Acesso pela Web

- A UI comum não tem login geral de usuário integrado.
- O servidor deve permanecer somente em loopback, a menos que esteja protegido por um proxy HTTPS externo autenticado.
- Use um PC confiável ou túnel SSH privado. Processos locais podem controlar o ThreadCells. Proteja o acesso remoto com autenticação externa.
- A PWA instalável depende da rede e não fornece controle offline de agentes.

## Provedores e telemetria

- DeepSeek API e DeepSeek Harness compartilham uma chave de API e não executam comandos de shell. Para editar arquivos, é preciso um perfil de desenvolvedor ou executor com permissão de escrita e um espaço de trabalho gravável.
- A disponibilidade de adaptadores integrados varia conforme a instalação da CLI, compatibilidade e autenticação do provedor.
- Alguns provedores não conseguem informar o estado de autenticação de maneira não interativa.
- Campos de uso existem apenas quando o provedor fornece telemetria verdadeira.
- Statistics é telemetria operacional, não uma fatura; desconhecidos históricos permanecem desconhecidos.

## Recuperação e automação

- A recuperação reconcilia o estado durável com processos externos tmux/provedor, mas não pode tornar reversível um comando externo não idempotente.
- Backups e restauração exigem disciplina do operador e devem ser ensaiados.
- O Housekeeping intencionalmente deixa artefatos ambíguos no lugar.
- O Full Cleanup oferece a recuperação máxima comprovadamente segura, não uma garantia de que todo arquivo grande seja descartável. Ele exige que todos os agentes estejam ociosos, pode preservar ferramentas, backups e worktrees ambíguos e deixa intencionalmente sem rollback de release local após a limpeza bem-sucedida das releases inativas.
- Automação de publicação e lançamento remoto intencionalmente não faz parte da implantação local comum.

Avalie primeiro o ThreadCells em repositórios não críticos, mantenha backups verificados e inspecione a saída dos agentes antes de ações consequentes.
