---
modulo: 14
titulo: "Cadastro de hosts no server e nos proxies"
status: a-fazer
tempo_estimado: 60
nivel: básico
pre_requisitos: ["[[06-zabbix-proxy-clientes]]", "[[12-agentes-implantacao]]"]
tags: [zabbix, curso/modulo, tema/hosts]
aliases: ["Módulo 14", "Cadastro de hosts no server e nos proxies"]
---
# 14 — Cadastro de hosts no server e nos proxies

> [!info] Módulo 14 · ⏱ ~60 min · Nível básico
> **Pré-requisitos:** [[06-zabbix-proxy-clientes]], [[12-agentes-implantacao]]
> **Progresso:** altere `status` nas propriedades (a-fazer → em-andamento → concluido). Painel: [[Progresso.base|📊 Progresso]]

Todo host é cadastrado **no frontend do server**, inclusive os que o proxy monitora. O proxy não tem interface própria: ele baixa do server a lista de hosts que lhe pertencem (campo *Monitorado por*) e coleta só esses.

## 1. Quem monitora cada host

| Host | *Monitorado por* | Quem coleta |
|---|---|---|
| O próprio server Zabbix | Server | server (agent em `127.0.0.1`) |
| Servidores, switches e links da LAN da empresa | Server | server |
| Qualquer equipamento dentro de um cliente | Proxy `PRX-<CLIENTE>` | proxy do cliente |
| Cliente com 2 proxies | Grupo de proxies `PG-<CLIENTE>` | o proxy do grupo que estiver ativo |
| Site público do cliente (cenário web) | Server **ou** proxy | Server = visão da internet; proxy = visão de dentro do cliente |

> [!warning] Atenção
> Mudou *Monitorado por*? Mude também o que está do lado do host: `Server=`/`ServerActive=` no agent e a ACL SNMP do equipamento passam a ser o IP do novo coletor. Seção 6.

## 2. Criar host — campos

**Coleta de dados → Hosts → Criar host**

| Campo | Exemplo | Observação |
|---|---|---|
| Nome do host | `CLIENTEA-SRVAD01` | Técnico, único no server inteiro. Igual ao `Hostname=` do agent |
| Nome visível | `Cliente A — Controlador de domínio` | Livre, aparece em telas e alertas |
| Templates | `Windows by Zabbix agent active` | Ver seção 4 |
| Grupos de hosts | `Clientes/CLIENTEA` | Define quem enxerga o host ([[07-organizacao-multicliente\|módulo 07]]) |
| Interfaces | Agent / SNMP / IPMI / JMX | Ver seção 3 |
| Descrição | Função, local, contato | Ajuda no plantão |
| Monitorado por | Proxy → `PRX-CLIENTEA` | Seção 1 |
| Habilitado | ☑ | Desmarcado = cadastrado mas sem coleta |

Abas complementares:

| Aba | Uso |
|---|---|
| Tags | `cliente=clientea`, `funcao=ad`, `criticidade=alta` — filtros, alertas e permissões finas |
| Macros | Credenciais e limites só deste host (`{$SNMP_COMMUNITY}`, `{$VFS.FS.PUSED.MAX.WARN}`) |
| Inventário | **Automático** — preenche SO, serial, modelo a partir dos itens |
| Criptografia | PSK agent ↔ proxy, quando usado ([[05-zabbix-agent2\|módulo 05]]) |
| Mapeamento de valores | Raramente necessário no host |

## 3. Interfaces

| Tipo | Porta padrão | Quando é obrigatória |
|---|---|---|
| Agent | 10050 | Templates **passivos** (`... by Zabbix agent`). Templates *active* não precisam |
| SNMP | 161 | Qualquer template `... by SNMP` e itens de trap ([[13-snmp\|módulo 13]]) |
| IPMI | 623 | Placas iDRAC/iLO via IPMI (preferível usar o template HTTP/Redfish do fabricante) |
| JMX | 12345 | Aplicações Java via Zabbix Java gateway |

Um host pode ter várias interfaces (ex.: servidor com Agent **e** SNMP da placa iDRAC). Marque **Usar IP** salvo se o cliente tiver DNS interno confiável.

Ícones na lista de hosts:

| Cor | Significado |
|---|---|
| Verde | Interface respondendo |
| Vermelho | Falhou — passe o mouse para ver o erro |
| Cinza | Ainda não testada / nenhum item usa a interface |

## 4. Exemplos completos

**A) Servidor Windows no cliente (agent ativo)**

| Campo | Valor |
|---|---|
| Nome do host | `CLIENTEA-SRVAD01` |
| Templates | `Windows by Zabbix agent active` (+ `Active Directory DS by Zabbix agent`, que é passivo) |
| Grupos | `Clientes/CLIENTEA` |
| Interfaces | Agent `10.20.0.21:10050` — exigida pelo template AD passivo e útil para `zabbix_get` |
| Monitorado por | Proxy `PRX-CLIENTEA` |
| Tags | `cliente=clientea`, `funcao=ad` |

Agent: `Server=10.20.0.5`, `ServerActive=10.20.0.5`, `Hostname=CLIENTEA-SRVAD01`.

**B) Switch no cliente (SNMPv3)**

| Campo | Valor |
|---|---|
| Nome do host | `CLIENTEA-SW01` |
| Templates | do fabricante (filtre `Mikrotik` e escolha o modelo) ou `Network Generic Device by SNMP` |
| Grupos | `Clientes/CLIENTEA` |
| Interfaces | SNMP `10.20.0.1:161`, v3 com macros ([[13-snmp\|módulo 13]], seção 7) |
| Monitorado por | Proxy `PRX-CLIENTEA` |

**C) Servidor Linux na LAN da empresa**

| Campo | Valor |
|---|---|
| Nome do host | `EMPRESA-SRVARQ01` |
| Templates | `Linux by Zabbix agent active` |
| Grupos | `Empresa/Servidores` |
| Monitorado por | **Server** |

Agent: `Server=192.168.10.10`, `ServerActive=192.168.10.10`.

**D) Câmera / AP só com ping**

| Campo | Valor |
|---|---|
| Nome do host | `CLIENTEA-CAM-PORTARIA` |
| Templates | `ICMP Ping` |
| Interfaces | Agent `10.20.0.80` (o template só usa o IP) |
| Monitorado por | Proxy `PRX-CLIENTEA` |

**E) Host do próprio proxy**: [[06-zabbix-proxy-clientes|módulo 06]], seção 7. Enquanto ele não existir, o log do proxy mostra `cannot send list of active checks ... host [PRX-CLIENTEA] not found`.

**F) Servidor Windows passivo (cliente que já tem um Zabbix interno)**

Use este modelo quando o agent da máquina já pertence a outro Zabbix e você só acrescenta o seu proxy.

| Campo | Valor |
|---|---|
| Nome do host | `CLIENTEA-SRVAD01`. No modo passivo ele não precisa ser igual ao `Hostname=` do agent |
| Templates | `Windows by Zabbix agent` (passivo). **Não** use o *active* |
| Grupos | `Clientes/CLIENTEA` |
| Interfaces | Agent `10.20.0.21:10050`, **IP** |
| Monitorado por | Proxy `PRX-CLIENTEA` |
| Tags | `cliente=clientea`, `funcao=ad` |
| Criptografia | Só se o agent exigir PSK. Mesma identidade e chave do `zabbix_agent2.conf` |

Agent: `Server=<IP_DO_ZABBIX_DELES>,10.20.0.5`. Os campos `ServerActive=` e `Hostname=` ficam como estão.

Máquina nova, ainda sem agent: instale já com os dois IPs e o serviço em automático.

```powershell
msiexec /i zabbix_agent-7.0.X-windows-amd64-openssl.msi /qn /l*v C:\Windows\Temp\zbx.log `
  SERVER="<IP_DO_ZABBIX_DELES>,10.20.0.5" SERVERACTIVE="<IP_DO_ZABBIX_DELES>" HOSTNAME="$env:COMPUTERNAME"
Set-Service "Zabbix Agent" -StartupType Automatic
```

Agent instalado mas parado também dá `timed out`, porque o Windows descarta a conexão na porta sem processo. Antes de mexer no firewall, confira `Get-Service "Zabbix Agent"`.

Firewall da máquina: entrada na 10050 a partir de `10.20.0.5`.

## 5. Confirmar que o proxy recebeu o host

O proxy ativo busca configuração a cada `ProxyConfigFrequency` (padrão **10 s** no 7.0). O server atualiza o próprio cache a cada `CacheUpdateFrequency` (padrão 10 s).

Forçar na hora:

```bash
sudo zabbix_server -R config_cache_reload     # no server
sudo zabbix_proxy  -R config_cache_reload     # no proxy
```

Verificar:

1. **Administração → Proxies** → coluna *Hosts* do `PRX-CLIENTEA` aumentou.
2. **Monitoramento → Hosts** → ícones de disponibilidade (seção 3).
3. **Monitoramento → Últimos dados** → filtro pelo host → valores chegando.
4. Item específico: **Coleta de dados → Hosts → Itens → item → Testar** (ou *Executar agora* para itens passivos).

## 6. Mover hosts entre server e proxy

Cenário típico: host cadastrado no server durante testes, agora vai para o proxy do cliente.

1. **Coleta de dados → Hosts** → marque os hosts → **Atualização em massa**.
2. Aba *Host* → ☑ *Monitorado por* → Proxy `PRX-CLIENTEA` → Atualizar.
3. Do lado dos hosts:

| Tipo | O que mudar |
|---|---|
| Agent | `Server=` e `ServerActive=` → IP LAN do proxy; restart do agent |
| SNMP | ACL/allowed hosts do equipamento → IP do proxy |
| Firewall do host | Regra da 10050 → IP do proxy |
| PSK agent | Identidade/chave no host não mudam |

O histórico do host é mantido — só o coletor muda.

## 7. Cadastro em escala

| Situação | Ferramenta |
|---|---|
| Muitos servidores com agent | **Autorregistro** por `HostMetadata` ([[07-organizacao-multicliente\|módulo 07]], seção 3) |
| Faixa de rede com SNMP/ping | **Descoberta de rede** pelo proxy ([[07-organizacao-multicliente\|módulo 07]], seção 4) |
| Lista vinda de planilha / CMDB | **API** (abaixo) |
| Copiar a estrutura de um cliente para outro | **Exportar/Importar** hosts em YAML, ajustar nomes, IPs e proxy |

### API — host SNMP num proxy

Mesmo token e variáveis do [[06-zabbix-proxy-clientes|módulo 06]], seção 6 (`ZBX_URL`, `ZBX_TOKEN`), na máquina admin:

```bash
zbx() { curl -s -X POST "$ZBX_URL" -H 'Content-Type: application/json-rpc' \
          -H "Authorization: Bearer $ZBX_TOKEN" -d "$1"; }

PROXYID=$(zbx '{"jsonrpc":"2.0","method":"proxy.get","id":1,
  "params":{"output":["proxyid"],"filter":{"name":"PRX-CLIENTEA"}}}' | jq -r '.result[0].proxyid')
GROUPID=$(zbx '{"jsonrpc":"2.0","method":"hostgroup.get","id":1,
  "params":{"output":["groupid"],"filter":{"name":"Clientes/CLIENTEA"}}}' | jq -r '.result[0].groupid')
TPLID=$(zbx '{"jsonrpc":"2.0","method":"template.get","id":1,
  "params":{"output":["templateid"],"filter":{"host":"Network Generic Device by SNMP"}}}' | jq -r '.result[0].templateid')

zbx "$(jq -n --arg p "$PROXYID" --arg g "$GROUPID" --arg t "$TPLID" '{
  jsonrpc:"2.0", method:"host.create", id:1,
  params:{
    host:"CLIENTEA-SW01", name:"Cliente A — Switch core",
    monitored_by:1, proxyid:$p,
    groups:[{groupid:$g}], templates:[{templateid:$t}],
    interfaces:[{type:2, main:1, useip:1, ip:"10.20.0.1", dns:"", port:"161",
                 details:{version:2, bulk:1, community:"{$SNMP_COMMUNITY}"}}],
    tags:[{tag:"cliente", value:"clientea"}],
    inventory_mode:1
  }}')" | jq
```

`monitored_by`: `0` server, `1` proxy (`proxyid`), `2` grupo de proxies (`proxy_groupid`). Interface `type`: `1` agent, `2` SNMP, `3` IPMI, `4` JMX. Resposta esperada: `{"result":{"hostids":["..."]}}`.

Para vários hosts, coloque o `host.create` num `while read` sobre um CSV `nome;ip;template`.

## 8. Desativar, manutenção e remoção

| Situação | Ação |
|---|---|
| Equipamento em troca / desligado por dias | **Desabilitar** o host (mantém histórico, para de coletar e alertar) |
| Janela de manutenção programada | **Manutenção** com coleta ([[07-organizacao-multicliente\|módulo 07]], seção 6) |
| Equipamento retirado definitivamente | **Excluir** — apaga o histórico. Exporte antes se precisar |
| Cliente encerrou contrato | Desabilite os hosts e o proxy; exclua após o prazo de retenção combinado |

## 9. Troubleshooting

### Host passivo não fica verde — roteiro

Ordem do teste: **coletor → rede → agent**. Rode tudo **no proxy**, que é quem coleta.

1. Leia o erro: **Monitoramento → Hosts** → passe o mouse sobre o ícone **ZBX** vermelho.
2. Rede:

   ```bash
   nc -vz 10.20.0.21 10050
   ```

3. Agent:

   ```bash
   sudo apt install -y zabbix-get
   zabbix_get -s 10.20.0.21 -k agent.ping        # 1 = OK
   ```

4. Log do proxy:

   ```bash
   grep -E '10\.20\.0\.21|CLIENTEA-SRVAD01' /var/log/zabbix/zabbix_proxy.log | tail
   ```

Resultado do `nc` e do `zabbix_get`:

| Resultado | Causa | Correção |
|---|---|---|
| `timed out` | Firewall do Windows descartando | Regra de entrada 10050 com o IP do proxy |
| `Connection refused` | Agent parado ou escutando outra porta | Veja o serviço e a porta (abaixo) |
| `Connection reset by peer` ou resposta vazia | `Server=` sem o IP do proxy, ou faltou reiniciar o agent | Acrescente o IP e reinicie |
| `1` no teste, mas o host continua vermelho | Cache ou interface errada no host | Confira IP e porta da interface; **Executar agora** num item; `zabbix_proxy -R config_cache_reload` |
| Erro de TLS / `unencrypted` no log do agent | Agent exige PSK e o host não tem criptografia, ou vice-versa | Aba **Criptografia** do host igual ao `TLS*` do agent |

No Windows (PowerShell como administrador):

```powershell
Get-Service *zabbix*                                   # nome: "Zabbix Agent 2" ou "Zabbix Agent"
Get-NetTCPConnection -LocalPort 10050 -State Listen    # está escutando?
Select-String -Path "C:\Program Files\Zabbix Agent 2\zabbix_agent2.conf" `
  -Pattern '^(Server|ServerActive|Hostname|TLS)'
New-NetFirewallRule -DisplayName "Zabbix agent 10050 - PRX-CLIENTEA" -Direction Inbound `
  -Protocol TCP -LocalPort 10050 -RemoteAddress 10.20.0.5 -Action Allow
Restart-Service "Zabbix Agent 2"
Get-Content "C:\Program Files\Zabbix Agent 2\zabbix_agent2.log" -Tail 20
```

Agent 1 (clássico): use `C:\Program Files\Zabbix Agent\zabbix_agentd.conf` e o serviço `Zabbix Agent`. Se instalado por outra equipe, o caminho pode ser outro — o serviço mostra qual conf usa:

```powershell
Get-CimInstance Win32_Service -Filter "Name like 'Zabbix%'" | Select-Object Name, PathName
& "C:\Program Files\Zabbix Agent\zabbix_agentd.exe" -V    # versão; < 4.0 deixa itens do template "não suportados"
```

O agent rejeitando o proxy aparece no log assim: `failed to accept an incoming connection: connection from "10.20.0.5" rejected, allowed hosts: "..."`.

### Tabela geral

| Sintoma | Causa | Correção |
|---|---|---|
| `host [X] not found` no log do proxy | Host inexistente ou *Monitorado por* outro coletor | Crie/ajuste o host; `config_cache_reload` |
| Host criado, proxy não coleta | Proxy ainda sem a configuração nova | Aguarde 10 s ou `zabbix_proxy -R config_cache_reload` |
| ZBX vermelho `connection rejected` | Agent com `Server=` de outro coletor | Ajuste `Server=` para o IP de quem monitora |
| ZBX cinza com template *active* | Agent não conecta / `Hostname` diferente | [[12-agentes-implantacao\|Módulo 12]], seção 11 |
| SNMP vermelho após mover para proxy | ACL do equipamento ainda com IP do server | Libere o IP do proxy |
| `Host with the same name "X" already exists` | Nome técnico repetido (outro cliente) | Use o prefixo `<CLIENTE>-` |
| Usuário do cliente não vê o host | Host fora do grupo `Clientes/<CLIENTE>` | Ajuste os grupos |

## Checklist de validação

- [ ] Host do próprio proxy criado e com dados (some o `host not found` do log)
- [ ] Um servidor do cliente via agent ativo, monitorado pelo proxy
- [ ] Um equipamento SNMP do cliente com ícone SNMP verde
- [ ] Um host da LAN da empresa monitorado direto pelo server
- [ ] *Administração → Proxies* mostrando a contagem de hosts por proxy
- [ ] Host movido server → proxy com atualização em massa, histórico preservado

---

[[13-snmp|← Módulo 13]] · [[Início|🏠 Início]] · [[15-bancos-de-dados|Módulo 15 →]]
