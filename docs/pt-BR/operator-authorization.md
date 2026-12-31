---
slug: operator-authorization
source: docs/OPERATOR_AUTHORIZATION.md
source_sha256: sha256:88a2eb3b00bb6f98e0d137f930a92e27e061f6fb9905eb1db876dac092d88dab
---

# Autorização do operador

A autorização do operador protege alterações sensíveis do plano de controle em Settings. Ela é separada do acesso à Web UI comum: navegar por agentes, terminais, documentos e estatísticas não exige o segredo do operador.

Este recurso não é autenticação de usuário remoto. Mantenha o ThreadCells somente em loopback e siga [Acesso remoto](remote-access.md) quando outra máquina precisar de acesso.

## Como funciona

O ThreadCells guarda um verificador derivado do segredo. O servidor o confere ao desbloquear as configurações protegidas. O segredo correto abre uma sessão breve de operador. Ao expirar, as alterações voltam a ficar bloqueadas.

```text
Verifier configured
      ↓
Settings shows Locked
      ↓ enter operator secret
Unlock operator changes
      ↓
Short-lived authenticated session
      ↓ expires
Locked again
```

O tamanho mínimo do segredo do operador é exatamente **5 caracteres**. Quatro caracteres são rejeitados. É altamente recomendado um segredo maior, gerado aleatoriamente.

## Criar um verificador no Linux

Execute o comando independente como usuário administrativo em qualquer diretório de trabalho legível:

```bash
threadcells operator create-verifier --output /etc/threadcells/operator-verifier.json
```

O comando solicita o segredo sem exibi-lo e grava somente o verificador KDF com salt. Proteja o diretório que o contém contra modificações pela conta de serviço do ThreadCells, permitindo que essa conta leia o arquivo. Um layout adequado é:

```bash
sudo chown root:threadcells /etc/threadcells
sudo chmod 0750 /etc/threadcells
sudo chown root:threadcells /etc/threadcells/operator-verifier.json
sudo chmod 0640 /etc/threadcells/operator-verifier.json
```

Adapte o nome do grupo à conta de serviço usada pela sua instalação. Todo diretório pai no caminho também precisa ser confiável: o ThreadCells rejeita um verificador acessado por diretório pertencente ao serviço ou gravável por grupo/outros.

Não coloque o segredo ou JSON do verificador no repositório, banco de dados, logs, armazenamento do navegador, telemetria ou em uma solicitação de API fora da operação de desbloqueio.

## Acesso opcional do operador no Windows

O instalador de desktop deixa o acesso do operador sem configuração. Você pode abrir projetos, iniciar agentes comuns e usar o console sem verificador. Execute o aplicativo e o servidor como usuário padrão.

Para alterar configurações protegidas, peça ao administrador que crie o verificador com uma instalação confiável da CLI do ThreadCells. Use uma pasta protegida já existente em um disco local fixo, por exemplo `%ProgramFiles%\ThreadCells`. O administrador pode executar este comando no PowerShell.

```powershell
threadcells operator create-verifier --output "$env:ProgramFiles\ThreadCells\operator-verifier.json"
```

Confira o arquivo e todas as pastas superiores em **Propriedades → Segurança → Avançado**. Apenas SYSTEM, Administradores ou TrustedInstaller podem ser proprietários e ter permissão para alterar, substituir ou mudar as permissões do arquivo e do caminho. Conceda leitura à conta do desktop. O atributo somente leitura é insuficiente. Use um arquivo comum sem vínculos físicos adicionais, links simbólicos ou junções.

Defina `THREADCELLS_OPERATOR_VERIFIER_FILE` no ambiente do usuário padrão com o caminho expandido e a letra da unidade, por exemplo `C:\Program Files\ThreadCells\operator-verifier.json`. Reinicie o aplicativo e confira o estado conforme indicado abaixo. O servidor recusa o desbloqueio com privilégios administrativos ou quando não consegue verificar as permissões.

A manutenção do sistema Linux, incluindo Full Cleanup, continua indisponível no Windows mesmo após o desbloqueio.

## Configurar o servidor

Defina a referência absoluta do verificador no ambiente do servidor:

```bash
THREADCELLS_OPERATOR_VERIFIER_FILE=/etc/threadcells/operator-verifier.json
```

Reinicie somente o servidor ThreadCells e inspecione Settings → General → Operator authorization. O estado deve ser **Configured · Locked**, não **Not configured** nem **Configuration invalid**.

O endpoint de sessão informa somente estado seguro:

```bash
curl -s http://127.0.0.1:9889/operator/session
```

O resultado esperado inclui `"configured": true` e `"authenticated": false` antes do desbloqueio. Ele nunca retorna o caminho do verificador, salt, hash ou segredo.

## Desbloquear alterações protegidas

Em Settings, informe o segredo e escolha **Unlock operator changes**. A janela autenticada padrão é de cinco minutos. A UI mostra a expiração e volta ao estado bloqueado quando a sessão termina.

Chamadas protegidas de configurações falham enquanto bloqueadas e têm êxito durante a sessão autenticada. O navegador usa o cookie seguro de sessão curta do servidor; ele não persiste o segredo do operador.

O Full Cleanup reutiliza exatamente essa autoridade. A prévia continua disponível como inspeção de segurança somente leitura, enquanto a execução exige a sessão de operador atual e a confirmação padrão de ação permanente. A confirmação não solicita o segredo novamente. Não existe segredo separado de limpeza, credencial na URL, valor no armazenamento do navegador nem cópia durável em texto simples; expiração, novo bloqueio e limites de frequência permanecem inalterados.

## Substituir o segredo

Crie um novo verificador em um caminho administrativo temporário, valide sua propriedade e permissões e depois substitua atomicamente o arquivo configurado e reinicie o ThreadCells. Sessões de operador existentes devem ser tratadas como inválidas após a substituição.

A Web UI atual deliberadamente não oferece redefinição remota não autenticada nem gravador de verificador em Settings. O provisionamento pela CLI mantém o verificador sob propriedade do sistema operacional e evita criar um subsistema de segurança mais amplo.

## Inicialização XHigh do proprietário

O perfil integrado `critical_sol_xhigh_owner` está disponível por **Create Session & Spawn Agent**, **Add Agent** para uma sessão existente e a CLI local. Ambos os fluxos Web mostram o mesmo aviso de autoridade excepcional, exigem confirmação explícita e sessão de operador desbloqueada, emitem uma capacidade de uso único de curta duração vinculada a revisão/escopo e a consomem pelo caminho normal de inicialização. Add Agent vincula a capacidade à sessão existente e ao seu diretório de trabalho resolvido canonicamente; o operador não pode digitar um caminho substituto arbitrário.

O caminho da CLI local exige `--owner-xhigh` e confirmação interativa explícita. Ele emite e consome pelo loopback a mesma classe de capacidade de uso único. Não há atalho reutilizável de bypass/header: checkbox/confirmação ausente, segredo de operador ausente ou errado, escopo incompatível ou concessão reutilizada falham de modo fechado. O cliente Web autenticado recebe a capacidade opaca uma única vez, apenas para executar a inicialização correspondente; o segredo do operador nunca é retornado. Nenhum valor é copiado para metadados de agente/sessão, prompts de provedor, transcrições de terminal, logs ou armazenamento do navegador. Esses caminhos de inicialização não autorizam filhos nem enfraquecem mutações protegidas de Settings.

## Solução de problemas

- **Não configurado:** a variável de ambiente está ausente ou vazia. Confirme que ela chega ao processo real do servidor e reinicie.
- **Configuração inválida:** inspecione os logs do servidor em busca do motivo seguro de validação. Verifique esquema JSON, caminho absoluto, legibilidade, proprietário, modo e todos os diretórios pai. Não recrie um verificador válido apenas para ocultar um problema de caminho ou propriedade.
- **O segredo correto é rejeitado:** assegure que o gerador e o servidor usam o mesmo arquivo de verificador e que não há processo de servidor antigo ainda em execução.
- **O desbloqueio é bem-sucedido e logo bloqueia:** confirme que os cookies do navegador são aceitos e que o relógio do sistema está correto.
- **O desbloqueio funciona localmente, mas alterações protegidas falham por um proxy HTTPS:** defina `THREADCELLS_TRUSTED_PROXY_ORIGINS` como a origem HTTPS pública exata (por exemplo, `https://threadcells.example.com`) no ambiente de serviço do ThreadCells e reinicie. Não adicione caminhos, curingas nem origens não autenticadas.
- **A criação do verificador falha em um diretório não relacionado:** use uma compilação atual do ThreadCells. O comando independente não deve inspecionar um `.env` do diretório de trabalho.

Consulte [Modelo de segurança](security-model.md) para as premissas de confiança ao redor.
