---
modulo: 8
titulo: "Monitoramento Prático"
status: a-fazer
tempo_estimado: 120
nivel: intermediário
pre_requisitos: ["[[05-zabbix-agent2]]", "[[07-organizacao-multicliente]]"]
tags: [zabbix, curso/modulo, tema/monitoramento]
aliases: ["Módulo 08", "Monitoramento Prático"]
---
# 08 — Monitoramento Prático

> [!info] Módulo 08 · ⏱ ~120 min · Nível intermediário
> **Pré-requisitos:** [[05-zabbix-agent2]], [[07-organizacao-multicliente]]
> **Progresso:** altere `status` nas propriedades (a-fazer → em-andamento → concluido). Painel: [[Progresso.base|📊 Progresso]]

Templates oficiais do 7.0 cobrem a maior parte. Regra: **use o template oficial, ajuste por macro, só depois crie item próprio.**

Encontrar template: **Coleta de dados → Templates** → filtro *Nome* (ex.: `SNMP`, `APC`, `Mikrotik`, `Cisco`, `Fortinet`, `Windows`).

## 1. Servidores Windows

Template: `Windows by Zabbix agent active`.

Cobre: CPU, memória, discos (descoberta), interfaces, serviços automáticos, uptime.

Ajustes comuns por macro (no host ou no template `<CLIENTE> - Macros`):

| Macro | Uso | Exemplo |
|---|---|---|
| `{$VFS.FS.PUSED.MAX.WARN}` / `CRIT` | % disco | `85` / `95` |
| `{$SERVICE.NAME.NOT_MATCHES}` | Serviços ignorados na descoberta | `^(RemoteRegistry|MMCSS|gupdate|sppsvc|...)$` |
| `{$CPU.UTIL.CRIT}` | CPU alta | `90` |
| `{$MEMORY.UTIL.MAX}` | Memória | `90` |

### Funções específicas

| Função | Template |
|---|---|
| Active Directory | `Active Directory DS by Zabbix agent` |
| SQL Server | `MSSQL by Zabbix agent 2` (plugin MSSQL do agent 2) ou `MSSQL by ODBC` |
| IIS | `IIS by Zabbix agent active` |

### Backup (Veeam e afins) via log de eventos

Item no host (tipo **Zabbix agent (ativo)**, informação *Log*):

```
eventlog[Veeam Backup,,"Error|Warning",,,,skip]
```

Trigger:

```
find(/CLIENTEA-SRVBKP/eventlog[Veeam Backup,,"Error|Warning",,,,skip],,"like","Failed")=1
```

Com *Modo de geração de eventos OK* = Nenhum e fechamento manual permitido.

## 2. Servidores Linux

Template: `Linux by Zabbix agent active`. Serviços específicos (bancos em detalhe: [[15-bancos-de-dados|módulo 15]]):

| Serviço | Template |
|---|---|
| PostgreSQL | `PostgreSQL by Zabbix agent 2` |
| MySQL/MariaDB | `MySQL by Zabbix agent 2` |
| Docker | `Docker by Zabbix agent 2` |
| Nginx / Apache | `Nginx by Zabbix agent`, `Apache by Zabbix agent` |

Serviço systemd específico (item ativo):

```
systemd.unit.info[nginx.service]
```

## 3. Rede via SNMP (switches, firewalls, roteadores)

Passo a passo completo (habilitar no equipamento, v3, macros, itens `walk[]`, traps): [[13-snmp|módulo 13]].

### Teste a partir do proxy do cliente

```bash
snmpwalk -v2c -c COMUNIDADE 10.20.0.1 1.3.6.1.2.1.1          # system
snmpwalk -v2c -c COMUNIDADE 10.20.0.1 1.3.6.1.2.1.2.2.1.2    # nomes das interfaces
```

SNMPv3 (preferível):

```bash
snmpwalk -v3 -l authPriv -u zabbix -a SHA -A 'SenhaAuth' -x AES -X 'SenhaPriv' 10.20.0.1 1.3.6.1.2.1.1
```

### Cadastro

Host → Interface **SNMP** `10.20.0.1:161`, versão SNMPv2 community `{$SNMP_COMMUNITY}` (ou v3), *Monitorado por* `PRX-CLIENTEA`.

| Equipamento | Template |
|---|---|
| Genérico (qualquer coisa com SNMP) | `Network Generic Device by SNMP` |
| Só o básico (uptime, sysDescr) | `Generic by SNMP` |
| Fabricantes | filtre por `Cisco`, `Mikrotik`, `HP`, `Huawei`, `Fortinet`, `Ubiquiti`, `Juniper`… |

Interfaces: o template descobre todas. Filtre ruído com macros `{$NET.IF.IFNAME.NOT_MATCHES}` e `{$NET.IF.IFADMINSTATUS.MATCHES}` (padrão: só interfaces administrativamente ativas).

### SNMP traps (opcional)

Proxy recebe traps na UDP 162 via `snmptrapd` + script do Zabbix. Configure só se precisar de eventos instantâneos (link down). Polling a cada 1–3 min resolve a maioria.

## 4. Impressoras (toner)

Template base: `Generic by SNMP`. Item de toner (Printer-MIB), por descoberta ou manual:

| Campo | Valor |
|---|---|
| Tipo | SNMP agent |
| Chave | `toner.nivel[1]` |
| OID | `1.3.6.1.2.1.43.11.1.1.9.1.1` (nível atual do insumo 1) |
| Capacidade | `1.3.6.1.2.1.43.11.1.1.8.1.1` |

Percentual = item calculado: `100*last(//toner.nivel[1])/last(//toner.capacidade[1])`. Trigger `< 10`.

Para impressoras com várias cores, crie uma regra LLD com `walk[1.3.6.1.2.1.43.11.1.1.6]` (descrição dos insumos) — exercício avançado.

## 5. Nobreaks

| Fabricante | Template |
|---|---|
| APC com placa de rede | `APC UPS by SNMP` (e variantes por modelo) |
| Outros com SNMP (RFC 1628) | filtre por `UPS` |
| Sem placa de rede, USB no servidor | NUT (`upsc`) + `UserParameter` no agent |

Exemplo NUT no Linux que tem o nobreak via USB (`/etc/zabbix/zabbix_agent2.d/ups.conf`):

```
UserParameter=ups.status,upsc ups@localhost ups.status 2>/dev/null
UserParameter=ups.charge,upsc ups@localhost battery.charge 2>/dev/null
```

## 6. Dispositivos só com ping (câmeras, APs, relógio de ponto)

Template `ICMP Ping`. Interface: qualquer (Agent ou SNMP) com o IP. O proxy usa `fping`.

Macros: `{$ICMP_LOSS_WARN}` (padrão 20), `{$ICMP_RESPONSE_TIME_WARN}` (padrão 0.15 s).

## 7. Sites e certificados

### Disponibilidade web

Host do cliente (ou host lógico `CLIENTEA-WEB`) → **Web** → *Criar cenário*:

| Campo | Valor |
|---|---|
| Nome | `Site institucional` |
| Intervalo | `1m` |
| Etapa 1 | URL `https://www.clientea.com.br`, código esperado `200`, string esperada `Contato` |

Coletado pelo proxy do host. Para "visão de fora", crie o host monitorado pelo **server** (sem proxy).

### Vencimento de certificado SSL

Template `Website certificate by Zabbix agent 2`, macro `{$CERT.WEBSITE.HOSTNAME}` = `www.clientea.com.br`. Alerta antes do vencimento (`{$CERT.EXPIRY.WARN}`, padrão 7 dias — aumente para 20).

## 8. Virtualização

| Plataforma | Como |
|---|---|
| VMware vCenter/ESXi | Template `VMware`; no proxy: `StartVMwareCollectors=2` em `zabbix_proxy.conf`; macros `{$VMWARE.URL}`, `{$VMWARE.USERNAME}`, `{$VMWARE.PASSWORD}` |
| Hyper-V | Agent no host Hyper-V + filtrar templates por `Hyper-V` |
| Proxmox | Template `Proxmox VE by HTTP` com token de API do Proxmox |

## 9. Itens próprios — boas práticas

- Intervalo coerente: disco 5m, CPU 1m, inventário 1h–1d.
- Histórico curto (7–30 d), tendências longas (365 d). Itens texto/log: 7 d.
- Pré-processamento em vez de scripts: *Change per second*, *JSONPath*, *Regex*, *Discard unchanged with heartbeat*.
- `Discard unchanged with heartbeat 1h` em itens que mudam pouco → economia grande de banco.
- **Timeouts por item** (novo no 7.0): itens lentos (scripts, HTTP) podem ter timeout próprio sem mexer no global.

## Checklist de validação

- [ ] Servidor Windows e Linux de um cliente com dados completos
- [ ] Um switch via SNMP com interfaces descobertas
- [ ] Um dispositivo só-ping
- [ ] Um site com cenário web + certificado
- [ ] Nenhum item "Não suportado" sem justificativa (**Coleta de dados → Hosts → Itens**, filtro *Estado: Não suportado*)

---

[[07-organizacao-multicliente|← Módulo 07]] · [[Início|🏠 Início]] · [[09-alertas|Módulo 09 →]]
