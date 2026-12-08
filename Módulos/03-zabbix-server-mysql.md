---
modulo: 3
titulo: "Variante MySQL/MariaDB"
status: a-fazer
tempo_estimado: 60
nivel: intermediário
pre_requisitos: ["[[01-linux-base]]"]
tags: [zabbix, curso/modulo, tema/server, tema/banco, tema/opcional]
aliases: ["Módulo 03", "Variante MySQL/MariaDB"]
---
# 03 — Variante: Zabbix Server com MySQL ou MariaDB

> [!info] Módulo 03 · ⏱ ~60 min · Nível intermediário
> **Pré-requisitos:** [[01-linux-base]]
> **Progresso:** altere `status` nas propriedades (a-fazer → em-andamento → concluido). Painel: [[Progresso.base|📊 Progresso]]

Use este módulo **no lugar** das seções 1–4 do [[02-zabbix-server-postgresql|módulo 02]] quando o ambiente pedir MySQL/MariaDB (ex.: servidor de cliente que já tem MySQL, equipe que domina MySQL). Passos 5 em diante do [[02-zabbix-server-postgresql|módulo 02]] (PHP, Apache 8080, frontend, fuso) são idênticos.

Versões suportadas pelo Zabbix 7.0: MySQL **8.0.30–9.7**, MariaDB **10.5–12.3**. Ubuntu 24.04 traz MySQL 8.0 e MariaDB 10.11 — ambos ok.

## Comparativo rápido

| Critério | PostgreSQL + TimescaleDB | MySQL / MariaDB |
|---|---|---|
| Limpeza de histórico | Remove chunks inteiros (instantâneo) | `DELETE` linha a linha (pesado em bases grandes) |
| Compressão | Nativa, ~80–90% | Não |
| Particionamento | Automático | Manual (scripts de partição) |
| Familiaridade | Menor | Maior |
| Recomendado para | Server central multi-cliente | Instalações pequenas, proxies grandes |

## 1. Banco — escolha UM

### MySQL 8.0

```bash
sudo apt install -y mysql-server
sudo systemctl enable --now mysql
```

### MariaDB 10.11

```bash
sudo apt install -y mariadb-server
sudo systemctl enable --now mariadb
sudo mariadb-secure-installation
```

### Ajustes de desempenho (ambos)

`/etc/mysql/conf.d/zabbix.cnf` — servidor 8 GB, banco com ~4 GB:

```ini
[mysqld]
innodb_buffer_pool_size = 4G
innodb_log_file_size    = 512M
innodb_flush_log_at_trx_commit = 2
innodb_flush_method     = O_DIRECT
max_connections         = 300
character-set-server    = utf8mb4
collation-server        = utf8mb4_bin
```

> [!tip] Dica
> MySQL 8.0.30+ prefere `innodb_redo_log_capacity = 1G` no lugar de `innodb_log_file_size`. Use um ou outro conforme o aviso no log.

```bash
sudo systemctl restart mysql   # ou mariadb
```

## 2. Repositório e pacotes Zabbix

Repositório: igual ao [[02-zabbix-server-postgresql|módulo 02]], passo 2. Pacotes:

```bash
sudo apt install -y zabbix-server-mysql zabbix-frontend-php php8.3-mysql \
  zabbix-apache-conf zabbix-sql-scripts zabbix-agent2 \
  zabbix-agent2-plugin-mysql
```

## 3. Banco e schema

```bash
ZBX_DB_PASS=$(openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | head -c 32)
echo "Senha do banco zabbix: $ZBX_DB_PASS"

sudo mysql <<EOF
CREATE DATABASE zabbix CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;
CREATE USER 'zabbix'@'localhost' IDENTIFIED BY '${ZBX_DB_PASS}';
GRANT ALL PRIVILEGES ON zabbix.* TO 'zabbix'@'localhost';
SET GLOBAL log_bin_trust_function_creators = 1;
EOF

zcat /usr/share/zabbix-sql-scripts/mysql/server.sql.gz \
  | mysql --default-character-set=utf8mb4 -uzabbix -p"${ZBX_DB_PASS}" zabbix

sudo mysql -e "SET GLOBAL log_bin_trust_function_creators = 0;"
```

A importação leva 1–3 min, sem saída. Confira:

```bash
sudo mysql -e "SELECT COUNT(*) AS tabelas FROM information_schema.tables WHERE table_schema='zabbix';"
```

Esperado: ~200 tabelas.

## 4. Configuração do server

```bash
sudo mkdir -p /etc/zabbix/zabbix_server.d
grep -q '^Include=/etc/zabbix/zabbix_server.d/' /etc/zabbix/zabbix_server.conf || \
  echo 'Include=/etc/zabbix/zabbix_server.d/*.conf' | sudo tee -a /etc/zabbix/zabbix_server.conf

sudo tee /etc/zabbix/zabbix_server.d/10-local.conf >/dev/null <<EOF
DBHost=localhost
DBPassword=${ZBX_DB_PASS}
CacheSize=256M
HistoryCacheSize=64M
TrendCacheSize=32M
ValueCacheSize=256M
StartPollers=10
StartPingers=5
StartTrappers=10
EOF
sudo chown root:zabbix /etc/zabbix/zabbix_server.d/10-local.conf
sudo chmod 640 /etc/zabbix/zabbix_server.d/10-local.conf
unset ZBX_DB_PASS
```

Siga para o **[[02-zabbix-server-postgresql|módulo 02]], passo 5** (PHP). No assistente web escolha **Database type: MySQL**, porta `0`.

## 5. Limpeza de histórico em MySQL

Sem TimescaleDB, o housekeeper apaga linha a linha. Até ~5k itens funciona bem. Acima disso:

- Reduza retenção de histórico (ex.: 14 d) e confie em tendências.
- Ou adote particionamento por data nas tabelas `history*`/`trends*` e desative o housekeeping de histórico/tendências. Fora do escopo deste curso — prefira PostgreSQL+TimescaleDB no server central.

## Bônus: proxy com MySQL (cliente grande)

Proxy com SQLite atende a maioria dos clientes (até alguns milhares de itens). Cliente grande (>3k itens, muito SNMP):

```bash
sudo apt install -y mysql-server zabbix-proxy-mysql zabbix-sql-scripts
PRX_DB_PASS=$(openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | head -c 32)
sudo mysql <<EOF
CREATE DATABASE zabbix_proxy CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;
CREATE USER 'zabbix'@'localhost' IDENTIFIED BY '${PRX_DB_PASS}';
GRANT ALL PRIVILEGES ON zabbix_proxy.* TO 'zabbix'@'localhost';
SET GLOBAL log_bin_trust_function_creators = 1;
EOF
cat /usr/share/zabbix-sql-scripts/mysql/proxy.sql \
  | mysql --default-character-set=utf8mb4 -uzabbix -p"${PRX_DB_PASS}" zabbix_proxy
sudo mysql -e "SET GLOBAL log_bin_trust_function_creators = 0;"
echo "DBPassword=${PRX_DB_PASS}"   # use no zabbix_proxy.conf, com DBName=zabbix_proxy
```

O restante da configuração do proxy segue o [[06-zabbix-proxy-clientes|módulo 06]].

## Checklist de validação

- [ ] Banco `zabbix` com ~200 tabelas, charset `utf8mb4_bin`
- [ ] `zabbix_server.log` sem erros de conexão
- [ ] Frontend abre e "Zabbix server is running = Yes"

---

[[02-zabbix-server-postgresql|← Módulo 02]] · [[Início|🏠 Início]] · [[04-dns-npm-apache|Módulo 04 →]]
