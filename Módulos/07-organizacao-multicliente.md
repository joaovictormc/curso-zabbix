---
modulo: 7
titulo: "Organização Multi-Cliente"
status: a-fazer
tempo_estimado: 90
nivel: intermediário
pre_requisitos: ["[[06-zabbix-proxy-clientes]]"]
tags: [zabbix, curso/modulo, tema/organizacao]
aliases: ["Módulo 07", "Organização Multi-Cliente"]
---
# 07 — Organização Multi-Cliente

> [!info] Módulo 07 · ⏱ ~90 min · Nível intermediário
> **Pré-requisitos:** [[06-zabbix-proxy-clientes]]
> **Progresso:** altere `status` nas propriedades (a-fazer → em-andamento → concluido). Painel: [[Progresso.base|📊 Progresso]]

Objetivo: cada cliente isolado (dados, permissões, alertas), cadastro de hosts automático, padrão replicável para o cliente N+1.

## 1. Estrutura de grupos

### Grupos de hosts (fronteira de permissão)

```
Clientes
├── Clientes/CLIENTEA
├── Clientes/CLIENTEB
└── Clientes/CLIENTEC
Proxies
Empresa              ← sua própria infraestrutura
```

Grupos aninhados no Zabbix são por nome (`/`). Permissão dada em `Clientes` pode valer para todos os subgrupos (opção *Incluir subgrupos*).

**Coleta de dados → Grupos de hosts → Criar grupo de hosts**: `Clientes/CLIENTEA`.

### Tags (classificação dentro do cliente)

Tags são mais flexíveis que subgrupos para filtros, ações e dashboards:

| Tag | Valores exemplo | Uso |
|---|---|---|
| `cliente` | `clientea` | Filtro em dashboards/Grafana |
| `tipo` | `servidor`, `rede`, `estacao`, `impressora`, `nobreak` | Filtro, ações diferentes por tipo |
| `criticidade` | `alta`, `media`, `baixa` | Escalonamento de alertas |
| `local` | `matriz`, `filial-centro` | Clientes com várias unidades |

Aplicar em massa: **Coleta de dados → Hosts** → marque hosts → **Atualização em massa** → aba *Tags* → *Adicionar*.

### Grupos de templates

**Coleta de dados → Grupos de templates**: crie `Templates/Empresa` para seus templates customizados — separa do que vem de fábrica e facilita exportar.

## 2. Macros por cliente (template de macros)

Cada cliente tem community SNMP, limites de disco, credenciais diferentes. Crie um template vazio só com macros:

**Coleta de dados → Templates → Criar template**: `CLIENTEA - Macros`, grupo `Templates/Empresa`. Aba *Macros*:

| Macro | Valor | Tipo |
|---|---|---|
| `{$SNMP_COMMUNITY}` | `comunidade-do-clientea` | Texto secreto |
| `{$VFS.FS.PUSED.MAX.WARN}` | `85` | Texto |
| `{$VFS.FS.PUSED.MAX.CRIT}` | `95` | Texto |

Vincule `CLIENTEA - Macros` a todos os hosts do cliente (ou via autorregistro). Precedência: host > template vinculado diretamente > template aninhado > global.

## 3. Autorregistro de agentes

Agentes instalados com o script do [[05-zabbix-agent2|módulo 05]] se apresentam com `HostMetadata=windows;clientea` ou `linux;clientea`, via proxy `PRX-CLIENTEA`.

**Alertas → Ações → Ações de autorregistro → Criar ação**

### Ação "Autoreg CLIENTEA Windows"

Aba *Ação* — condições (cálculo **E**):

| Condição | Operador | Valor |
|---|---|---|
| Proxy | é igual a | `PRX-CLIENTEA` |
| Metadados do host | contém | `windows` |

Aba *Operações*:

1. Adicionar host
2. Adicionar aos grupos de hosts: `Clientes/CLIENTEA`
3. Vincular templates: `Windows by Zabbix agent active`, `CLIENTEA - Macros`
4. Definir modo de inventário do host: Automático

### Ação "Autoreg CLIENTEA Linux"

Igual, com metadados contém `linux` e template `Linux by Zabbix agent active`.

> [!tip] Dica
> Condição pelo **proxy** é mais segura que pelo nome do cliente no metadado: um agent mal configurado em outro cliente não cai no grupo errado.

Teste: instale um agent novo → em ~1–2 min ele aparece em **Coleta de dados → Hosts** com grupo e template. Diagnóstico: **Relatórios → Log de ações** e log do proxy.

## 4. Descoberta de rede (dispositivos sem agent)

Switches, impressoras, nobreaks, APs.

**Coleta de dados → Descoberta → Criar regra de descoberta**

| Campo | Valor |
|---|---|
| Nome | `CLIENTEA - LAN` |
| Descoberta por | Proxy `PRX-CLIENTEA` |
| Faixa de IP | `10.20.0.1-254` |
| Intervalo de atualização | `1h` |
| Verificações | ICMP ping; SNMPv2 agent, porta 161, community `{$SNMP_COMMUNITY}`, OID `1.3.6.1.2.1.1.1.0` (sysDescr) |
| Critério de unicidade | Endereço IP |
| Nome do host | Valor SNMP `sysDescr` não é bom nome — use *DNS reverso* ou *Endereço IP* |

**Alertas → Ações → Ações de descoberta**: condições *Regra de descoberta* = `CLIENTEA - LAN` **e** *Tipo de serviço* = `SNMPv2 agent` **e** *Valor recebido* contém `Cisco` (ou `MikroTik`, `HP`…). Operações: adicionar host, grupo `Clientes/CLIENTEA`, template adequado.

Comece com a descoberta **sem** ação automática: revise em **Monitoramento → Descoberta** o que foi encontrado, depois automatize por fabricante.

## 5. Usuários e permissões

### Papéis (roles)

**Usuários → Papéis de usuário**:

| Papel | Tipo | Acesso |
|---|---|---|
| `Técnico` | Admin | Monitoramento + Coleta de dados; sem Administração |
| `Cliente - Visualização` | User | Só Painéis, Monitoramento → Problemas/Hosts/Últimos dados; API negada; ações (ack) permitidas se desejar |
| `Grafana API` | User | Interface toda desmarcada; **API habilitada** só métodos `*.get` |

### Grupos de usuários

| Grupo | Permissão em grupos de hosts | Papel típico |
|---|---|---|
| `Técnicos` | `Clientes` (com subgrupos) → Leitura-escrita | Técnico |
| `CLIENTEA - Visualização` | `Clientes/CLIENTEA` → Leitura | Cliente - Visualização |
| `CLIENTEA - Notificação` | `Clientes/CLIENTEA` → Leitura; *Acesso ao frontend* = Desabilitado | — |

O grupo `Notificação` contém um usuário "técnico" sem login (ex.: `notif-clientea`) que recebe a mídia Telegram do grupo do cliente — [[09-alertas|módulo 09]].

> [!tip] Dica
> Usuário só recebe alerta de host sobre o qual tem pelo menos **Leitura**.

## 6. Manutenções

Janela de manutenção do cliente (ex.: atualizações aos sábados):

**Coleta de dados → Manutenção → Criar**: `CLIENTEA - Janela semanal`, tipo *Com coleta de dados*, período semanal sábado 22:00 duração 4h, grupo `Clientes/CLIENTEA`. Problemas durante a janela ficam suprimidos (sem alerta).

## 7. Painéis por cliente

**Painéis → Criar painel** `CLIENTEA - Visão geral`:

- Widget **Problemas** — filtro grupo `Clientes/CLIENTEA`, severidade ≥ Média
- Widget **Disponibilidade de hosts** — grupo `Clientes/CLIENTEA`
- Widget **Navegador de hosts** (*Host navigator*, novo no 7.0) — grupo do cliente, agrupado por tag `tipo`
- Widget **Gráfico** — CPU/memória dos servidores principais
- Widget **Mapa** — topologia (opcional)

Compartilhe o painel com o grupo `CLIENTEA - Visualização` (botão *Compartilhar*). Cliente final normalmente prefere o Grafana ([[10-grafana-docker|módulo 10]]).

## 8. Checklist "novo cliente"

Roteiro repetível:

1. [ ] Criar grupo `Clientes/<CLIENTE>` (ou `register-proxy.sh`)
2. [ ] Preparar máquina do proxy ([[01-linux-base|módulo 01]]) e rodar `install-proxy.sh`
3. [ ] Cadastrar proxy (frontend ou `register-proxy.sh`)
4. [ ] Criar host `PRX-<CLIENTE>` (Linux + Zabbix proxy health)
5. [ ] Clonar template `<CLIENTE> - Macros`
6. [ ] Clonar ações de autorregistro (Windows/Linux) trocando o proxy
7. [ ] Regra de descoberta da LAN
8. [ ] Grupos de usuários `Visualização` e `Notificação` + usuários
9. [ ] Ação de alerta do cliente ([[09-alertas|módulo 09]])
10. [ ] Instalar agents (script/GPO)
11. [ ] Painel / organização no Grafana ([[10-grafana-docker|módulo 10]])
12. [ ] Documentar: IP do proxy, acesso remoto, contato técnico do cliente

Dica: em **Alertas → Ações**, use *Clonar*; em templates, *Clonar* também. O cliente novo leva ~30 min.

---

[[06-zabbix-proxy-clientes|← Módulo 06]] · [[Início|🏠 Início]] · [[08-monitoramento-pratico|Módulo 08 →]]
