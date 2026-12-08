---
modulo: 11
titulo: "Operação, Backup, Upgrade e Troubleshooting"
status: a-fazer
tempo_estimado: 60
nivel: avançado
pre_requisitos: ["[[02-zabbix-server-postgresql]]"]
tags: [zabbix, curso/modulo, tema/operacao]
aliases: ["Módulo 11", "Operação, Backup, Upgrade e Troubleshooting"]
---
# 11 — Operação, Backup, Upgrade e Troubleshooting

> [!info] Módulo 11 · ⏱ ~60 min · Nível avançado
> **Pré-requisitos:** [[02-zabbix-server-postgresql]]
> **Progresso:** altere `status` nas propriedades (a-fazer → em-andamento → concluido). Painel: [[Progresso.base|📊 Progresso]]

## 1. Ciclo de vida do 7.0 LTS

LTS: suporte completo por 3 anos e limitado (correções críticas) por mais 2. O 7.0 (jun/2024) tem suporte completo até ~jun/2027 e limitado até ~jun/2029. Confira em zabbix.com/life_cycle_and_release_policy e planeje a migração para a próxima LTS com antecedência.

## 2. Backup

### O que salvar

| Item | Onde |
|---|---|
| Banco Zabbix | `pg_dump` |
| Config Zabbix | `/etc/zabbix/` |
| Apache/PHP | `/etc/apache2/sites-available/zabbix.conf`, `/etc/php/8.3/apache2/conf.d/99-zabbix.ini` |
| Scripts | `/usr/lib/zabbix/alertscripts/`, `/usr/lib/zabbix/externalscripts/` |
| NPM | pasta do compose (`data/`, `letsencrypt/`) |
| Grafana | volume `grafana-data` ([[10-grafana-docker\|módulo 10]]) |
| Proxies | só `zabbix_proxy.conf` + `.psk` — o resto vem do server |

### Script

`arquivos/scripts/backup-zabbix.sh` — dump completo + configs, retenção de 7 dias:

```bash
sudo install -m 750 backup-zabbix.sh /usr/local/sbin/backup-zabbix.sh
sudo /usr/local/sbin/backup-zabbix.sh           # teste manual
echo '30 2 * * * root /usr/local/sbin/backup-zabbix.sh >> /var/log/backup-zabbix.log 2>&1' \
  | sudo tee /etc/cron.d/backup-zabbix
```

**Cópia fora do servidor é obrigatória** (NAS, outro site, nuvem via `rclone`). Backup no mesmo disco não é backup.

### Restauração (TimescaleDB)

Mesma versão do TimescaleDB na origem e no destino.

```bash
sudo systemctl stop zabbix-server
sudo -u postgres dropdb zabbix
sudo -u postgres createdb -O zabbix -E Unicode -T template0 zabbix
sudo -u postgres psql zabbix -c "CREATE EXTENSION IF NOT EXISTS timescaledb;"
sudo -u postgres psql zabbix -c "SELECT timescaledb_pre_restore();"
sudo -u postgres pg_restore -d zabbix --no-owner --role=zabbix /backup/zabbix/AAAA-MM-DD/zabbix.dump
sudo -u postgres psql zabbix -c "SELECT timescaledb_post_restore();"
sudo systemctl start zabbix-server
```

Teste a restauração em VM de laboratório ao menos uma vez por semestre.

## 3. Saúde do banco

```bash
# Tamanho total
sudo -u postgres psql zabbix -c "SELECT pg_size_pretty(pg_database_size('zabbix'));"

# Tamanho por hypertable
sudo -u postgres psql zabbix -c "
SELECT hypertable_name,
       pg_size_pretty(hypertable_size(format('%I.%I', hypertable_schema, hypertable_name)::regclass)) AS tamanho
FROM timescaledb_information.hypertables ORDER BY 1;"

# Compressão do histórico
sudo -u postgres psql zabbix -c "
SELECT pg_size_pretty(before_compression_total_bytes) AS antes,
       pg_size_pretty(after_compression_total_bytes)  AS depois
FROM hypertable_compression_stats('history_uint');"
```

## 4. Upgrade de versão menor (7.0.x → 7.0.y)

Ordem: **server primeiro, proxies depois**. Proxies 7.0.x conversam com qualquer server 7.0.

```bash
# Server
sudo apt-mark unhold zabbix-server-pgsql zabbix-frontend-php zabbix-apache-conf zabbix-sql-scripts zabbix-agent2
sudo /usr/local/sbin/backup-zabbix.sh
sudo apt update
sudo apt install --only-upgrade zabbix-server-pgsql zabbix-frontend-php zabbix-apache-conf zabbix-sql-scripts zabbix-agent2
sudo apt-mark hold zabbix-server-pgsql zabbix-frontend-php zabbix-apache-conf zabbix-sql-scripts zabbix-agent2
sudo tail -n 50 /var/log/zabbix/zabbix_server.log
```

```bash
# Cada proxy
sudo apt update && sudo apt install --only-upgrade zabbix-proxy-sqlite3 zabbix-agent2
```

Confira **Administração → Proxies**: coluna *Versão* em verde para todos.

### Upgrade do TimescaleDB

Só para versão dentro da faixa suportada (2.13–2.29 no 7.0):

```bash
sudo systemctl stop zabbix-server
sudo apt-mark unhold timescaledb-2-postgresql-16 timescaledb-2-loader-postgresql-16
sudo apt install --only-upgrade timescaledb-2-postgresql-16 timescaledb-2-loader-postgresql-16
sudo systemctl restart postgresql
sudo -u postgres psql -X zabbix -c "ALTER EXTENSION timescaledb UPDATE;"
sudo -u postgres psql zabbix -c "\dx timescaledb"
sudo apt-mark hold timescaledb-2-postgresql-16 timescaledb-2-loader-postgresql-16
sudo systemctl start zabbix-server
```

## 5. Desempenho do server

Painel pronto: host **Zabbix server** → *Painéis* → `Zabbix server health`.

| Sinal | Onde | Ação |
|---|---|---|
| Processo "poller" > 75% ocupado | Trigger do template de saúde | Aumentar `StartPollers` |
| Cache de configuração > 75% | `zabbix[rcache,buffer,pused]` | Aumentar `CacheSize` |
| Value cache em modo low memory | `zabbix[vcache,cache,mode]` | Aumentar `ValueCacheSize` |
| Fila (itens atrasados) | **Administração → Fila** | Por proxy: ver proxy/link do cliente |
| NVPS | **Relatórios → Informações do sistema** | Base para dimensionar |

Comandos:

```bash
sudo zabbix_server -R diaginfo                     # despeja estado dos caches no log
sudo zabbix_server -R config_cache_reload
sudo zabbix_server -R log_level_increase=trapper   # debug pontual
sudo zabbix_server -R log_level_decrease=trapper
sudo zabbix_server -R proxy_config_cache_reload=PRX-CLIENTEA   # força envio de config ao proxy
```

Alterou `/etc/zabbix/zabbix_server.d/10-local.conf`? `sudo systemctl restart zabbix-server`.

## 6. Troubleshooting rápido

Casos detalhados, com a mensagem exata, a causa e a correção: [[16-base-conhecimento-erros|módulo 16 — Base de erros]].

| Sintoma | Verificar |
|---|---|
| Frontend: "Zabbix server is not running" | `systemctl status zabbix-server`; log; `ss -tlnp | grep 10051` |
| Frontend lento / 504 no NPM | `proxy_read_timeout` no NPM; `php` memory_limit; consultas lentas no log do server (`LogSlowQueries`) |
| Login dá loop / sessão cai | `SetEnvIf X-Forwarded-Proto` no vhost; Force SSL no NPM; relógio do servidor |
| Proxy cinza "nunca visto" | [[06-zabbix-proxy-clientes\|Módulo 06]] §10 |
| Host com ZBX vermelho | Passivo: firewall 10050 / `Server=`. Ativo: `Hostname` divergente |
| Item "Não suportado" | Passe o mouse no ícone → mensagem; teste com `zabbix_get` / `zabbix_agent2 -t` |
| Gráficos com buracos | Relógio (`chronyc tracking`) do proxy/host; fila; proxy offline |
| Certificado NPM não renova | Porta 80 fechada no NAT; DNS mudou |
| Grafana "Bad gateway" | `docker ps`; container na rede `proxy`; host no NPM = `grafana` |
| Grafana datasource erro | Token expirado; papel sem `*.get`; UFW 8080 para rede docker |

Logs:

```bash
sudo tail -f /var/log/zabbix/zabbix_server.log
sudo tail -f /var/log/apache2/zabbix-error.log
docker logs -f npm
docker logs -f grafana
```

## 7. Rotina

| Frequência | Tarefa |
|---|---|
| Diária | Painel de problemas; proxies todos "vistos" recentemente |
| Semanal | **Administração → Fila**; itens não suportados; log de ações com falhas |
| Mensal | Tamanho do banco; backups restauráveis; tokens de API a vencer; atualizações 7.0.x |
| Semestral | Teste de restauração completo; revisão de usuários e acessos de clientes |

---

[[10-grafana-docker|← Módulo 10]] · [[Início|🏠 Início]] · [[12-agentes-implantacao|Módulo 12 →]]
