---
tags: [zabbix, moc]
aliases: ["MOC Zabbix", "Curso Zabbix 7.0"]
cssclasses: [wide-page]
---
# 🏠 Curso Zabbix 7.0 LTS — Consultoria Multi-Cliente

> [!abstract] Objetivo
> Do Ubuntu zerado até um Zabbix Server central na empresa, com um **proxy em cada cliente**, **Nginx Proxy Manager** na frente e **Grafana** em Docker.

## 🗺️ Mapas visuais

- [[Arquitetura.canvas|🧭 Arquitetura completa]] — componentes, portas e fluxos (clique nos cards para abrir os módulos)
- [[Trilha do curso.canvas|🛤️ Trilha do curso]] — ordem e dependências entre módulos

## 📊 Progresso

![[Progresso.base#Trilha]]

> [!tip] Como marcar progresso
> Abra o módulo → painel **Propriedades** → `status`: `a-fazer` → `em-andamento` → `concluido`. Os checklists `- [ ]` de cada módulo também são clicáveis.

## 📚 Módulos

| # | Módulo | Foco |
|---|---|---|
| 00 | [[00-arquitetura\|Arquitetura e Planejamento]] | Componentes, portas, ativo × passivo |
| 01 | [[01-linux-base\|Linux Base]] | Ubuntu 24.04, rede, fuso, NTP, SSH, UFW |
| 02 | [[02-zabbix-server-postgresql\|Server + PostgreSQL + TimescaleDB]] | Instalação principal, Apache 8080, pt_BR |
| 03 | [[03-zabbix-server-mysql\|Variante MySQL/MariaDB]] | Opcional |
| 04 | [[04-dns-npm-apache\|DNS + NPM + NAT]] | HostGator, HTTPS, MFA |
| 05 | [[05-zabbix-agent2\|Zabbix Agent 2]] | Linux e Windows |
| 06 | [[06-zabbix-proxy-clientes\|⭐ Proxy em cada cliente]] | Proxy ativo, PSK, buffer, HA |
| 07 | [[07-organizacao-multicliente\|Organização multi-cliente]] | Grupos, autorregistro, permissões |
| 08 | [[08-monitoramento-pratico\|Monitoramento prático]] | Windows, SNMP, web, nobreak |
| 09 | [[09-alertas\|Alertas]] | E-mail, Telegram, escalonamento |
| 10 | [[10-grafana-docker\|Grafana]] | Docker, NPM, org por cliente |
| 11 | [[11-operacao-manutencao\|Operação]] | Backup, upgrade, troubleshooting |
| 12 | [[12-agentes-implantacao\|Agentes — cenários e massa]] | Outras distros, GPO, plugins, UserParameter |
| 13 | [[13-snmp\|SNMP]] | Equipamentos, v3, testes, walk[], traps |
| 14 | [[14-cadastro-hosts\|Cadastro de hosts]] | Server × proxy, interfaces, mover hosts, API |
| 15 | [[15-bancos-de-dados\|Bancos de dados]] | PostgreSQL, MySQL, SQL Server, Firebird, ODBC |
| 16 | [[16-base-conhecimento-erros\|🧯 Base de erros]] | Erros reais, causa e correção — consulte antes de reinstalar |

> [!tip] Dica
> Os módulos 12–15 aprofundam o 05–08. Ordem prática numa implantação: 05 → 06 → **12 → 14 → 13 → 15** → 07 → 08.

## 🏢 Clientes

![[Clientes.base#Implantação]]

Novo cliente: crie a nota em `Clientes/` usando o template **Cliente** (`Ctrl+P` → *Templates: Inserir template*). Roteiro: [[07-organizacao-multicliente#8. Checklist "novo cliente"|Checklist novo cliente]].

## 🔎 Referência rápida

- [[Glossário]]
- Portas: [[00-arquitetura#Portas]]
- Troubleshooting do proxy: [[06-zabbix-proxy-clientes#10. Troubleshooting]]
- Troubleshooting geral: [[11-operacao-manutencao#6. Troubleshooting rápido]]
- 🧯 Base de erros (mensagem → causa → correção): [[16-base-conhecimento-erros]]

## 🧰 Arquivos prontos (`arquivos/`)

| Arquivo | Uso |
|---|---|
| `scripts/install-proxy.sh` | Instala proxy no cliente (1 comando) |
| `scripts/register-proxy.sh` | Cadastra proxy via API |
| `scripts/install-agent2-linux.sh` / `install-agent2-windows.ps1` | Agents |
| `scripts/backup-zabbix.sh` | Backup diário |
| `apache/`, `php/`, `netplan/`, `ssh/` | Configs do servidor |
| `npm/`, `grafana/` | `docker-compose.yml` |
| `grafana/dashboards/zabbix-visao-geral-cliente.json` | Dashboard modelo para importar em cada org de cliente |
| `zabbix/zabbix_proxy.conf.template` | Modelo do proxy |

> [!note] Ver arquivos `.sh`, `.yml`, `.conf` no Obsidian
> *Configurações → Arquivos e links → Detectar todas as extensões de arquivo* (já ativado neste vault).

## 📐 Valores de exemplo

| Variável | Exemplo |
|---|---|
| FQDN Zabbix / Grafana | `zabbix.empresa.com.br` / `grafana.empresa.com.br` |
| IP público empresa | `203.0.113.10` |
| Servidor Zabbix | `ZBX-SRV01` / `192.168.10.10` |
| Proxy cliente A | `PRX-CLIENTEA` / `10.20.0.5` |
| Fuso | `America/Sao_Paulo` |
