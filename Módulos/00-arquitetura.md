---
modulo: 0
titulo: "Arquitetura e Planejamento"
status: a-fazer
tempo_estimado: 30
nivel: básico
pre_requisitos: []
tags: [zabbix, curso/modulo, tema/arquitetura]
aliases: ["Módulo 00", "Arquitetura e Planejamento"]
---
# 00 — Arquitetura e Planejamento

> [!info] Módulo 00 · ⏱ ~30 min · Nível básico
> **Pré-requisitos:** nenhum
> **Progresso:** altere `status` nas propriedades (a-fazer → em-andamento → concluido). Painel: [[Progresso.base|📊 Progresso]]

## Componentes

| Componente | Papel | Onde roda no seu cenário |
|---|---|---|
| **Zabbix Server** | Cérebro: recebe dados, avalia triggers, dispara alertas | Servidor da empresa |
| **Banco de dados** | Configuração + histórico + tendências | PostgreSQL+TimescaleDB, mesmo servidor |
| **Frontend (PHP)** | Interface web | Apache :8080, mesmo servidor |
| **Zabbix Proxy** | Coleta local no cliente, guarda em buffer, envia ao server | 1 por cliente (VM/mini-PC Linux) |
| **Zabbix Agent 2** | Coleta em cada host (CPU, disco, serviços, logs) | Servidores/estações dos clientes |
| **NPM** | Proxy reverso HTTPS + certificados Let's Encrypt | Docker, mesmo servidor |
| **Grafana** | Dashboards | Docker, mesmo servidor |

## Por que proxy em cada cliente

- **Uma única conexão de saída** do cliente para a empresa (TCP 10051). Nada aberto no firewall do cliente.
- **Buffer offline**: link do cliente cai → proxy guarda dados e envia quando volta.
- **Coleta local**: SNMP, ICMP, agentes passivos ficam dentro da LAN do cliente.
- **Redes sobrepostas**: dois clientes com `192.168.0.0/24` não conflitam — cada proxy enxerga só sua LAN.
- **Escala**: o processamento de coleta sai do server.

## Portas

| Porta | Protocolo | Origem → Destino | Uso |
|---|---|---|---|
| 10050 | TCP | Proxy/Server → Agent | Agent **passivo** |
| 10051 | TCP | Agent → Proxy | Agent **ativo** |
| 10051 | TCP | Proxy do cliente → **Server** | Proxy **ativo** (via internet) |
| 161 | UDP | Proxy → equipamento | SNMP polling |
| 162 | UDP | Equipamento → Proxy | SNMP traps |
| 80/443 | TCP | Internet → NPM | Let's Encrypt + HTTPS |
| 81 | TCP | Admin → NPM | Painel do NPM (**nunca exposto na internet**) |
| 8080 | TCP | NPM → Apache | Frontend Zabbix (interno) |
| 3000 | TCP | NPM → Grafana | Grafana (interno, rede docker) |
| 5432 | TCP | Server/Frontend → PostgreSQL | Banco (localhost) |

> [!tip] Dica
> **Por que 10051 não passa pelo NPM**: o protocolo Zabbix é TCP binário, não HTTP. O "Proxy Host" do NPM só entende HTTP. O recurso "Streams" do NPM encaminharia TCP, mas como o Zabbix Server já escuta 10051 **no mesmo host**, a porta conflitaria. Solução: NAT direto 10051 → servidor. Bônus: o server vê o IP real do cliente, permitindo restringir por endereço.

## Ativo × Passivo

**Agent passivo**: server/proxy pergunta, agent responde (porta 10050 no agent).
**Agent ativo**: agent busca lista de itens e envia dados (porta 10051 no proxy/server). Escala melhor, atravessa NAT.

**Proxy passivo**: server conecta no proxy. Exigiria abrir porta no cliente. ❌
**Proxy ativo**: proxy conecta no server. ✅ **Padrão deste curso.**

Recomendação:
- Proxy → Server: **ativo** sempre.
- Agents → Proxy: **ativo** (templates `... by Zabbix agent active`). Passivo só quando precisar de `zabbix_get` para teste ou itens específicos.

## Fluxo de dados

```
Agent (ativo) ──10051──▶ Proxy cliente ──(buffer)──10051/PSK──▶ Server ──▶ PostgreSQL/TimescaleDB
SNMP device ◀──161──── Proxy cliente                              │
                                                                   ├──▶ Triggers → Ações → Telegram/E-mail
                                                                   └──▶ Frontend (Apache) ◀── NPM ◀── navegador
                                                                                     Grafana ──API──┘
```

## Dimensionamento

Métrica chave: **NVPS** (novos valores por segundo). Veja em *Relatórios → Informações do sistema* após rodar.

| Porte | Itens monitorados | CPU | RAM | Disco (SSD) |
|---|---|---|---|---|
| Pequeno | até ~1.000 | 2 vCPU | 4–8 GB | 60 GB |
| Médio | até ~10.000 | 4 vCPU | 8–16 GB | 150 GB |
| Grande | até ~100.000 | 8 vCPU | 32 GB | 500 GB+ |

Para consultoria com 10–30 clientes pequenos: **4 vCPU / 8 GB / 150 GB SSD** no server é ponto de partida confortável. TimescaleDB com compressão reduz disco ~80–90% em histórico antigo.

**Proxy de cliente**: 1 vCPU / 1–2 GB RAM / 20 GB. Raspberry Pi 4/5, mini-PC ou VM no hypervisor do cliente servem.

**Disco do server**: coloque `/var/lib/postgresql` em volume LVM separado — facilita crescer.

## Retenção sugerida

| Dado | Retenção |
|---|---|
| Histórico (valores brutos) | 30 dias |
| Tendências (médias horárias) | 365 dias |
| Eventos/problemas | 365 dias |

## Checklist de planejamento

- [ ] IP público fixo confirmado
- [ ] Acesso ao cPanel/Zona DNS da HostGator
- [ ] Acesso ao firewall/roteador da empresa (NAT 80, 443, 10051)
- [ ] VM/servidor Ubuntu 24.04 com recursos definidos
- [ ] Lista de clientes com: nome curto, faixa de rede, máquina para proxy
- [ ] Padrão de nomes definido (ex.: `PRX-<CLIENTE>`, hosts `<CLIENTE>-<HOST>`)

---

[[Início|🏠 Início]] · [[01-linux-base|Módulo 01 →]]
