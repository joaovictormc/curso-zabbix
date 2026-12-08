---
modulo: 15
titulo: "Monitoramento de bancos de dados"
status: a-fazer
tempo_estimado: 90
nivel: intermediário
pre_requisitos: ["[[12-agentes-implantacao]]", "[[14-cadastro-hosts]]"]
tags: [zabbix, curso/modulo, tema/banco]
aliases: ["Módulo 15", "Monitoramento de bancos de dados"]
---
# 15 — Monitoramento de bancos de dados

> [!info] Módulo 15 · ⏱ ~90 min · Nível intermediário
> **Pré-requisitos:** [[12-agentes-implantacao]], [[14-cadastro-hosts]]
> **Progresso:** altere `status` nas propriedades (a-fazer → em-andamento → concluido). Painel: [[Progresso.base|📊 Progresso]]

PostgreSQL, MySQL/MariaDB, SQL Server, Oracle e Firebird nos clientes (bancos de ERP), mais o próprio banco do Zabbix. Três caminhos:

| Caminho | Como | Quando usar |
|---|---|---|
| **Agent 2 + plugin** | Agent no servidor do banco conecta em `localhost` | Padrão. Templates prontos, sem driver no proxy |
| **ODBC no proxy** | Proxy conecta no banco pela rede e roda SQL | Consultas de negócio (backup, filas do ERP) ou quando não pode instalar agent |
| **Itens de SO** | Serviço, porta, tamanho de arquivo | Bancos sem template (Firebird, Access, bancos legados) |

## 1. Regras gerais

- **Usuário de monitoramento próprio**, somente leitura e com o mínimo de permissão. Nunca `sa`, `postgres` ou `root`.
- Credenciais em **macros do host do tipo *Texto secreto***, nunca no arquivo do agent.
- Conexão em `localhost` sempre que o agent estiver no próprio servidor do banco — não abre porta de banco para a rede.
- O host do banco é o mesmo host do servidor: some o template de banco ao template de SO que já existe ([[14-cadastro-hosts|módulo 14]]).

> [!tip] Dica
> Os nomes das macros mudam entre versões de template. Depois de vincular, confira em **host → Macros → Macros herdadas e do host** e preencha as que estão com valor padrão de conexão, usuário e senha.

## 2. PostgreSQL

**No banco** (como superusuário):

```sql
CREATE USER zbx_monitor WITH PASSWORD '<senha>' INHERIT;
GRANT pg_monitor TO zbx_monitor;
```

`pg_hba.conf` — conexão local do agent:

```
host  all  zbx_monitor  127.0.0.1/32  scram-sha-256
```

```bash
sudo systemctl reload postgresql
```

**No host**:

| Item | Linux | Windows |
|---|---|---|
| Plugin | `sudo apt install zabbix-agent2-plugin-postgresql` | MSI de plugins do Agent 2 (página de download do agent) |
| Template | `PostgreSQL by Zabbix agent 2` | igual |
| Macros | conexão `tcp://localhost:5432`, usuário `zbx_monitor`, senha (secreta) | igual |

Teste no host:

```bash
zabbix_agent2 -t 'pgsql.ping["tcp://localhost:5432","zbx_monitor","<senha>"]'
```

> [!example] Exemplo
> **Banco do próprio Zabbix** no PostgreSQL 18 Windows ([[02-zabbix-server-postgresql|módulo 02]], seção 13): instale Agent 2 + MSI de plugins no Windows, crie o `zbx_monitor`, host `EMPRESA-PGSQL01` *Monitorado por* **Server**, templates `Windows by Zabbix agent active` + `PostgreSQL by Zabbix agent 2`. Se esse banco cai, o Zabbix inteiro para — o alerta tem de sair por um caminho que não dependa dele (veja seção 9).

## 3. MySQL / MariaDB

**No banco**:

```sql
CREATE USER 'zbx_monitor'@'localhost' IDENTIFIED BY '<senha>';
GRANT REPLICATION CLIENT, PROCESS, SHOW DATABASES, SHOW VIEW ON *.* TO 'zbx_monitor'@'localhost';
```

**No host**: plugin MySQL já vem embutido no Agent 2. Template `MySQL by Zabbix agent 2`. Macros: DSN `tcp://localhost:3306`, usuário, senha.

```bash
zabbix_agent2 -t 'mysql.ping["tcp://localhost:3306","zbx_monitor","<senha>"]'
```

## 4. SQL Server

Comum em ERPs (Protheus, Alterdata e outros).

**No SQL Server** (SSMS, como `sysadmin`):

```sql
CREATE LOGIN zbx_monitor WITH PASSWORD = '<senha>';
GRANT VIEW SERVER STATE TO zbx_monitor;
GRANT VIEW ANY DEFINITION TO zbx_monitor;

USE msdb;
CREATE USER zbx_monitor FOR LOGIN zbx_monitor;
GRANT SELECT ON msdb.dbo.sysjobs TO zbx_monitor;
GRANT SELECT ON msdb.dbo.sysjobservers TO zbx_monitor;
GRANT SELECT ON msdb.dbo.sysjobactivity TO zbx_monitor;
GRANT SELECT ON msdb.dbo.backupset TO zbx_monitor;
GRANT EXECUTE ON msdb.dbo.agent_datetime TO zbx_monitor;
```

**Pré-requisitos no servidor:**

- *SQL Server Configuration Manager → Protocolos → TCP/IP* **habilitado** (vem desligado no Express) e reinício do serviço.
- Autenticação **mista** (SQL + Windows) se o login for SQL.
- Instância nomeada (`SRVERP\TOTVS`): use a **porta fixa** da instância na conexão (ex.: `sqlserver://localhost:1434`), não o nome.

**No host**: MSI de plugins do Agent 2 (inclui MSSQL), template `MSSQL by Zabbix agent 2`. Macros: URI `sqlserver://localhost:1433`, usuário, senha.

Alternativa sem plugin: template `MSSQL by ODBC` executado pelo proxy (seção 7).

## 5. Oracle, MongoDB, Redis

| Banco | Template | Observação |
|---|---|---|
| Oracle | `Oracle by Zabbix agent 2` ou `Oracle by ODBC` | Plugin exige Oracle Instant Client no host; usuário com `SELECT_CATALOG_ROLE` |
| MongoDB | `MongoDB node by Zabbix agent 2` | Plugin `zabbix-agent2-plugin-mongodb`; usuário com papel `clusterMonitor` |
| Redis | `Redis by Zabbix agent 2` | Embutido; senha via macro se `requirepass` estiver ativo |

## 6. Firebird e bancos sem template

Firebird (comum em ERPs de pequeno porte) não tem template oficial. Monitore o essencial com itens de agent no próprio servidor:

| O que | Chave (Windows) | Trigger sugerida |
|---|---|---|
| Serviço rodando | `service.info[FirebirdServerDefaultInstance,state]` | `<>0` |
| Porta aceitando conexão | `net.tcp.port[,3050]` | `=0` |
| Tamanho do banco | `vfs.file.size["D:\Dados\EMPRESA.FDB"]` | crescimento anormal: `change(...)>1G` |
| Idade do último backup | `UserParameter` com `vfs.file.time` / script ([[12-agentes-implantacao\|módulo 12]]) | `> 26h` |
| Espaço no disco dos dados | `vfs.fs.size[D:,pfree]` (já no template Windows) | `< 15%` |

O nome do serviço varia por versão do Firebird: confira com `Get-Service *firebird*`.

## 7. ODBC no proxy — consultas de negócio

O proxy executa a SQL e manda o resultado. Útil para coisas que nenhum template cobre: idade do último backup, notas fiscais travadas, jobs do ERP.

**7.1 Driver no proxy do cliente (SQL Server)**

```bash
curl -sSL https://packages.microsoft.com/keys/microsoft.asc | \
  sudo gpg --dearmor -o /usr/share/keyrings/microsoft-prod.gpg
curl -sSL https://packages.microsoft.com/config/ubuntu/24.04/prod.list | \
  sudo tee /etc/apt/sources.list.d/mssql-release.list
sudo apt update
sudo ACCEPT_EULA=Y apt install -y msodbcsql18 unixodbc
```

Outros drivers: `odbc-postgresql` (PostgreSQL), `odbc-mariadb` (MySQL/MariaDB).

**7.2 DSN** — `/etc/odbc.ini`:

```
[CLIENTEA-ERP]
Driver = ODBC Driver 18 for SQL Server
Server = 10.20.0.30,1433
Database = master
Encrypt = yes
TrustServerCertificate = yes
```

Teste e firewall (no servidor de banco, libere a 1433 **só para o IP do proxy**):

```bash
isql -v CLIENTEA-ERP zbx_monitor '<senha>'
# SQL> SELECT @@VERSION
```

**7.3 Item** — no host do servidor de banco, *Monitorado por* o proxy:

| Campo | Valor |
|---|---|
| Tipo | Monitor de banco de dados |
| Chave | `db.odbc.select[erp_backup_horas,CLIENTEA-ERP]` |
| Usuário / Senha | `{$MSSQL.USER}` / `{$MSSQL.PASSWORD}` |
| Consulta SQL | abaixo |
| Tipo de informação | Numérico (unsigned) |
| Intervalo | `1h` |

```sql
SELECT ISNULL(DATEDIFF(hour, MAX(backup_finish_date), GETDATE()), 9999)
FROM msdb.dbo.backupset
WHERE database_name = 'ERP_PRODUCAO' AND type = 'D'
```

Trigger: `last(/CLIENTEA-SRVERP01/db.odbc.select[erp_backup_horas,CLIENTEA-ERP])>26` → "Backup completo do ERP com mais de 26 h".

> [!warning] Atenção
> A consulta roda no banco de produção do cliente a cada intervalo. Só `SELECT` leve, com filtro e índice; nunca `SELECT *` em tabela grande. Para mais de um valor por consulta, use `db.odbc.get` + itens dependentes com JSONPath.

O proxy usa `StartODBCPollers=1` por padrão. Muitas consultas ODBC no mesmo cliente: aumente para `3` no `zabbix_proxy.conf`.

## 8. O que vigiar

Os templates já trazem triggers para quase tudo abaixo. Ajuste limites por macro no host.

| Indicador | Por que importa |
|---|---|
| Banco respondendo (`ping`) | Indisponibilidade = ERP parado |
| Conexões em uso × máximo | Estouro trava novos logins |
| Espaço em disco dos dados **e do log** | Log de transação cheio para o SQL Server |
| Idade do último backup | Backup que falha calado é o pior cenário |
| Transações/consultas longas, bloqueios, deadlocks | Lentidão percebida pelo usuário |
| Replicação: atraso | Réplica desatualizada sem ninguém saber |
| Cache hit ratio | Memória insuficiente |
| PostgreSQL: autovacuum, idade do XID | Wraparound para o banco |
| Crescimento do banco | Planejamento de disco |

## 9. Monitorar o banco do próprio Zabbix

Se o banco do Zabbix cai, o server para e **nenhum alerta sai pelo Zabbix**. Mitigações:

- Monitore o banco normalmente (seção 2) — pega lentidão, disco e conexões **antes** da queda.
- Para a queda em si, use um vigia externo independente: verificação HTTP do `https://zabbix.empresa.com.br` num serviço de uptime externo, ou um `cron` em outra máquina que envia e-mail/Telegram se `pg_isready -h 192.168.15.14` falhar.

## 10. Troubleshooting

| Sintoma | Causa | Correção |
|---|---|---|
| `Unsupported item key` em itens `pgsql.*`/`mssql.*` | Plugin não instalado | Pacote/MSI de plugins + restart do agent |
| `connection refused` | Banco não escuta em `localhost`/TCP | PG: `listen_addresses`; SQL Server: TCP/IP habilitado |
| `password authentication failed` / `Login failed` | Macro de senha errada ou `pg_hba` | Teste com `zabbix_agent2 -t`; confira a macro no host |
| `permission denied for ...` | Grants faltando | Refaça os `GRANT` da seção do banco |
| Itens de jobs/backup do SQL *Não suportado* | Sem acesso ao `msdb` | Grants no `msdb` (seção 4) |
| ODBC: `Can't open lib` | Nome do driver no `odbc.ini` diferente do instalado | `odbcinst -q -d` |
| ODBC: `SSL Provider: certificate verify failed` | Driver 18 exige TLS por padrão | `TrustServerCertificate = yes` ou certificado válido |

## Checklist de validação

- [ ] Usuário `zbx_monitor` com permissão mínima em cada banco monitorado
- [ ] Senhas em macros secretas
- [ ] Banco do Zabbix (`EMPRESA-PGSQL01`) monitorado
- [ ] Um banco de cliente via Agent 2 com dados em **Últimos dados**
- [ ] Uma consulta ODBC de negócio (ex.: idade do backup) com trigger
- [ ] Vigia externo para a queda do banco/server do Zabbix

---

[[14-cadastro-hosts|← Módulo 14]] · [[Início|🏠 Início]] · [[16-base-conhecimento-erros|Módulo 16 →]]
