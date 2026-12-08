---
modulo: 2
titulo: "Zabbix Server + PostgreSQL + TimescaleDB"
status: a-fazer
tempo_estimado: 120
nivel: intermediário
pre_requisitos: ["[[01-linux-base]]"]
tags: [zabbix, curso/modulo, tema/server, tema/banco]
aliases: ["Módulo 02", "Zabbix Server + PostgreSQL + TimescaleDB"]
---
# 02 — Zabbix Server 7.0 + PostgreSQL 16 + TimescaleDB + Apache

> [!info] Módulo 02 · ⏱ ~120 min · Nível intermediário
> **Pré-requisitos:** [[01-linux-base]]
> **Progresso:** altere `status` nas propriedades (a-fazer → em-andamento → concluido). Painel: [[Progresso.base|📊 Progresso]]

Pré-requisito: [[01-linux-base|módulo 01]] concluído no `zbx-srv01`.

Versões suportadas pelo Zabbix 7.0 (documentação oficial): PostgreSQL **13–18**, TimescaleDB **2.13–2.29**, PHP **8.0–8.5**. Ubuntu 24.04 traz PHP 8.3.

> [!tip] Dica
> **NPM já roda neste servidor?** O pacote `apache2` tenta subir na porta 80 durante a instalação e falha se o NPM a ocupa. Pare o NPM antes e só volte a subir após o passo 6:
> `cd /caminho/do/npm && docker compose stop`

> [!tip] Dica
> **Banco PostgreSQL em outro servidor** (Linux ou Windows)? Pule os passos 1 e 3 e siga a **seção 13 — Variante: banco remoto**. Depois volte ao passo 2 e continue normalmente, com os ajustes indicados lá.

## 1. PostgreSQL 16 + TimescaleDB

```bash
sudo apt install -y gnupg postgresql-common apt-transport-https lsb-release wget

# Repositório oficial do PostgreSQL (PGDG) — pressione Enter quando pedir
sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh

# Repositório TimescaleDB
echo "deb [signed-by=/usr/share/keyrings/timescaledb.gpg] https://packagecloud.io/timescale/timescaledb/ubuntu/ $(lsb_release -cs) main" \
  | sudo tee /etc/apt/sources.list.d/timescaledb.list
wget -qO- https://packagecloud.io/timescale/timescaledb/gpgkey | sudo gpg --dearmor -o /usr/share/keyrings/timescaledb.gpg

sudo apt update
sudo apt install -y postgresql-16 postgresql-client-16 timescaledb-2-postgresql-16
```

Ajuste automático de memória. Informe a **fatia de RAM do PostgreSQL** (não a RAM total — o Zabbix e o Docker também usam). Servidor com 8 GB → dê 4 GB:

```bash
sudo timescaledb-tune --quiet --yes --memory=4GB
sudo systemctl restart postgresql
sudo -u postgres psql -c "SHOW shared_preload_libraries;"
```

Esperado: `timescaledb`.

Verifique a versão instalada (precisa estar entre 2.13 e 2.29):

```bash
dpkg -l | grep timescaledb-2-postgresql-16
```

## 2. Repositório e pacotes do Zabbix 7.0

```bash
cd /tmp
wget https://repo.zabbix.com/zabbix/7.0/ubuntu/pool/main/z/zabbix-release/zabbix-release_latest_7.0+ubuntu24.04_all.deb
sudo dpkg -i zabbix-release_latest_7.0+ubuntu24.04_all.deb
sudo apt update
```

> [!tip] Dica
> Deu 404? O nome do pacote mudou. Abra https://www.zabbix.com/download → 7.0 LTS → Ubuntu → 24.04 → Server, Frontend, Agent 2 → PostgreSQL → Apache, e copie a URL do `zabbix-release`.

```bash
sudo apt install -y zabbix-server-pgsql zabbix-frontend-php php8.3-pgsql \
  zabbix-apache-conf zabbix-sql-scripts zabbix-agent2 \
  zabbix-agent2-plugin-postgresql
```

## 3. Banco de dados

Gere senha forte só com letras/números (evita problemas de escape no `sed` e no PHP):

```bash
ZBX_DB_PASS=$(openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | head -c 32)
echo "Senha do banco zabbix: $ZBX_DB_PASS"   # guarde no seu cofre de senhas
```

Crie usuário e banco, importe schema:

```bash
sudo -u postgres psql -c "CREATE ROLE zabbix LOGIN PASSWORD '${ZBX_DB_PASS}';"
sudo -u postgres createdb -O zabbix -E Unicode -T template0 zabbix

# Schema base (1–2 min)
zcat /usr/share/zabbix-sql-scripts/postgresql/server.sql.gz | sudo -u zabbix psql -q zabbix

# Habilita TimescaleDB no banco zabbix
echo "CREATE EXTENSION IF NOT EXISTS timescaledb CASCADE;" | sudo -u postgres psql zabbix

# Converte history/trends em hypertables + compressão (> 7 dias)
cat /usr/share/zabbix-sql-scripts/postgresql/timescaledb/schema.sql | sudo -u zabbix psql zabbix
```

Confirme licença (compressão exige licença **timescale**/Community, não `apache`):

```bash
sudo -u postgres psql zabbix -c "SHOW timescaledb.license;"
sudo -u postgres psql zabbix -c "SELECT hypertable_name FROM timescaledb_information.hypertables;"
```

Esperado: `timescale` e lista com `history`, `history_uint`, `history_str`, `history_text`, `history_log`, `history_bin`, `trends`, `trends_uint`.

## 4. Configuração do Zabbix Server

Usamos arquivo de include — o `zabbix_server.conf` original fica intocado e upgrades não geram conflito.

```bash
sudo mkdir -p /etc/zabbix/zabbix_server.d
grep -q '^Include=/etc/zabbix/zabbix_server.d/' /etc/zabbix/zabbix_server.conf || \
  echo 'Include=/etc/zabbix/zabbix_server.d/*.conf' | sudo tee -a /etc/zabbix/zabbix_server.conf

# Aborta se a variável se perdeu (outro terminal, sessão nova) — evita DBPassword vazio
: "${ZBX_DB_PASS:?ZBX_DB_PASS vazia - defina a senha antes}"
ZBX_DB_HOST=${ZBX_DB_HOST:-localhost}   # banco remoto: seção 13

sudo tee /etc/zabbix/zabbix_server.d/10-local.conf >/dev/null <<EOF
### Banco
DBHost=${ZBX_DB_HOST}
DBPort=5432
DBPassword=${ZBX_DB_PASS}

### Caches (servidor 8 GB, até ~10k itens)
CacheSize=256M
HistoryCacheSize=64M
HistoryIndexCacheSize=16M
TrendCacheSize=32M
ValueCacheSize=256M

### Processos
StartPollers=10
StartPingers=5
StartTrappers=10
EOF

sudo chown root:zabbix /etc/zabbix/zabbix_server.d/10-local.conf
sudo chmod 640 /etc/zabbix/zabbix_server.d/10-local.conf
unset ZBX_DB_PASS
```

> [!warning] Atenção
> O `Include` fica no fim do `zabbix_server.conf`, então o `10-local.conf` **sobrescreve** o arquivo principal. Editar `DBHost` no `zabbix_server.conf` não tem efeito se o include também define. Mantenha os parâmetros `DB*` **só no `10-local.conf`** e confira:
> `grep -rnE '^\s*DB(Host|Port|Password)' /etc/zabbix/zabbix_server.conf /etc/zabbix/zabbix_server.d/`
> Esperado: uma linha de cada, todas do `10-local.conf`.

## 5. PHP: fuso horário

```bash
sudo tee /etc/php/8.3/apache2/conf.d/99-zabbix.ini >/dev/null <<'EOF'
date.timezone = America/Sao_Paulo
EOF
```

Os demais limites (`max_execution_time`, `post_max_size` etc.) já vêm em `/etc/zabbix/apache.conf`.

## 6. Apache na porta 8080, raiz do subdomínio

As portas 80/443 ficam com o NPM. O Apache escuta só a 8080.

```bash
# Escuta somente 8080
sudo tee /etc/apache2/ports.conf >/dev/null <<'EOF'
Listen 8080
EOF

# Silencia aviso de ServerName
echo 'ServerName zbx-srv01' | sudo tee /etc/apache2/conf-available/servername.conf
sudo a2enconf servername

# Módulos para trabalhar atrás de proxy reverso
sudo a2enmod remoteip setenvif headers

# Remove site padrão
sudo a2dissite 000-default
```

Crie `/etc/apache2/sites-available/zabbix.conf` (troque o domínio; modelo em `arquivos/apache/zabbix-vhost.conf`):

```bash
sudo vim /etc/apache2/sites-available/zabbix.conf
```

```apache
<VirtualHost *:8080>
    ServerName zabbix.empresa.com.br
    DocumentRoot /usr/share/zabbix

    # Atrás do NPM: o frontend entende que o acesso original foi HTTPS
    SetEnvIf X-Forwarded-Proto "^https$" HTTPS=on

    # IP real do visitante (enviado pelo NPM) nos logs e na auditoria
    RemoteIPHeader X-Forwarded-For
    RemoteIPInternalProxy 172.16.0.0/12
    RemoteIPInternalProxy 127.0.0.1

    LogFormat "%a %l %u %t \"%r\" %>s %O \"%{Referer}i\" \"%{User-Agent}i\"" proxied
    ErrorLog ${APACHE_LOG_DIR}/zabbix-error.log
    CustomLog ${APACHE_LOG_DIR}/zabbix-access.log proxied
</VirtualHost>
```

```bash
sudo a2ensite zabbix
sudo apachectl configtest      # esperado: Syntax OK
```

`/etc/zabbix/apache.conf` (instalado pelo pacote) continua valendo: ele define o `<Directory /usr/share/zabbix>` com os `php_value` e o alias `/zabbix`.

## 7. Subir serviços

```bash
sudo systemctl restart postgresql zabbix-server zabbix-agent2 apache2
sudo systemctl enable postgresql zabbix-server zabbix-agent2 apache2
sudo ss -tlnp | grep -E ':8080|:10051|:10050|:5432'
sudo tail -n 30 /var/log/zabbix/zabbix_server.log
```

Esperado no log: `server #0 started [main process]` e nenhum `cannot connect to database`.

Banco remoto: tire `postgresql` dos dois `systemctl` e o `:5432` do `grep`.

Se parou o NPM, suba-o de volta agora: `docker compose start`.

## 8. Assistente web (setup do frontend)

Acesse pela LAN: `http://192.168.10.10:8080/`

| Etapa | Valor |
|---|---|
| Welcome → Default language | **Portuguese (pt_BR)** (só aparece se `pt_BR.UTF-8` foi gerado no [[01-linux-base\|módulo 01]]) |
| Database type | PostgreSQL |
| Database host | `localhost` (banco remoto: IP do servidor do banco) |
| Database port | `0` (padrão = 5432) |
| Database name / user | `zabbix` / `zabbix` |
| Password | a senha gerada |
| Database schema | vazio (public) |
| Store credentials in | Plain text |
| Zabbix server name | `Monitoramento <Sua Empresa>` |
| **Default time zone** | `(UTC-03:00) America/Sao_Paulo` |
| Default theme | à escolha |

O assistente grava `/etc/zabbix/web/zabbix.conf.php`.

## 9. Primeiro acesso e segurança

Login padrão: `Admin` / `zabbix`.

1. **Usuários → Usuários → Admin → Alterar senha** imediatamente.
2. Crie seu usuário nominal: grupo `Zabbix administrators`, papel `Super admin role`. Na aba **Mídia** (depois, [[09-alertas|módulo 09]]) cadastre e-mail/Telegram.
3. Logue com o novo usuário e adicione o `Admin` ao grupo `Disabled` (desativa a conta padrão sem apagá-la).
4. Usuário `guest`: confirme que está no grupo `Disabled`.

## 10. Região e fuso — onde cada coisa é definida

| Nível | Onde | Valor |
|---|---|---|
| Sistema operacional | `timedatectl` | `America/Sao_Paulo` |
| PHP | `/etc/php/8.3/apache2/conf.d/99-zabbix.ini` | `date.timezone` |
| Padrão do frontend | **Administração → Geral → GUI** → Fuso horário padrão / Idioma padrão | `America/Sao_Paulo` / `pt_BR` |
| Por usuário | **Configurações do usuário → Perfil** → Idioma / Fuso horário | `System default` ou específico |

Usuário de cliente em outro fuso (ex.: Manaus): defina fuso no perfil dele, sem afetar os demais.

Formato de números/datas acompanha o idioma do usuário.

## 11. Travar versões

Evita que `apt upgrade` atualize Zabbix ou TimescaleDB sem planejamento:

```bash
sudo apt-mark hold zabbix-server-pgsql zabbix-frontend-php zabbix-apache-conf \
  zabbix-sql-scripts zabbix-agent2 timescaledb-2-postgresql-16 timescaledb-2-loader-postgresql-16
apt-mark showhold
```

Banco remoto: retire os dois pacotes `timescaledb-*` do comando (eles ficam no servidor do banco).

Procedimento de upgrade controlado: [[11-operacao-manutencao|módulo 11]].

## 12. Housekeeping com TimescaleDB

**Administração → Limpeza (Housekeeping)** — o schema TimescaleDB já ativou:

- ✅ *Sobrescrever período de histórico de itens* → `30d`
- ✅ *Sobrescrever período de tendência de itens* → `365d`
- ✅ *Habilitar compressão* → *Comprimir registros mais antigos que* `7d`

Mantenha os dois "Sobrescrever" ligados — sem eles o housekeeper não remove chunks comprimidos.

> [!warning] Atenção
> Dados que chegam **atrasados mais de 7 dias** (proxy de cliente offline por muito tempo) são descartados, pois chunks comprimidos são imutáveis. Por isso o buffer do proxy ([[06-zabbix-proxy-clientes|módulo 06]]) fica em 24–72 h.

## 13. Variante: banco remoto

Use quando o PostgreSQL já existe em outro servidor (ex.: banco central da empresa, Linux ou Windows). Substitui os passos 1 e 3. Exemplo: banco em `192.168.15.14`, Zabbix em `192.168.15.16`.

### 13.1 Requisitos

| Item | Exigência |
|---|---|
| Rede | Mesma LAN, latência < 2 ms. Nunca via WAN/VPN lenta |
| PostgreSQL | 13–18 (PG 18 exige Zabbix ≥ 7.0.20; use a última 7.0.x) |
| TimescaleDB (opcional) | **2.13–2.29**, instalado **no servidor do banco**. Exige restart do cluster inteiro |
| Codificação do banco | `UTF8`. Windows costuma criar clusters em `WIN1252` |
| `max_connections` | ≥ 200. Cada processo do server abre uma conexão; o banco é compartilhado |
| Cliente no server Zabbix | `psql`/`pg_dump` da **mesma versão** do servidor do banco |

> [!tip] Dica
> TimescaleDB é opcional. Sem ele o housekeeper limpa o histórico linha a linha — aguenta dezenas de clientes. Dá para ativar depois, numa janela de manutenção.

### 13.2 No servidor do banco

SQL como superusuário (`postgres`):

```sql
CREATE ROLE zabbix LOGIN PASSWORD '<senha>';
CREATE DATABASE zabbix OWNER zabbix ENCODING 'UTF8'
  TEMPLATE template0 LC_COLLATE 'C' LC_CTYPE 'C';
```

`postgresql.conf`:

```
listen_addresses = 'localhost,192.168.15.14'
password_encryption = scram-sha-256
max_connections = 300
```

`pg_hba.conf` — só o IP do server Zabbix:

```
host  zabbix  zabbix  192.168.15.16/32  scram-sha-256
```

Firewall — porta 5432 só do server Zabbix. Restart do PostgreSQL depois (`listen_addresses` e `max_connections` exigem).

```bash
# Linux
sudo ufw allow from 192.168.15.16 to any port 5432 proto tcp comment 'Zabbix server'
sudo systemctl restart postgresql
```

```powershell
# Windows (PowerShell como Administrador)
New-NetFirewallRule -DisplayName "PostgreSQL Zabbix" -Direction Inbound -Protocol TCP `
  -LocalPort 5432 -RemoteAddress 192.168.15.16 -Action Allow
Restart-Service postgresql-x64-18
```

**Windows — extras:**

- Exclua a pasta de dados (`C:\Program Files\PostgreSQL\18\data`) da verificação em tempo real do antivírus.
- Controle reboots do Windows Update: banco fora = Zabbix inteiro parado (proxies seguram no buffer, alertas param).
- `pg_hba.conf` e `postgresql.conf` ficam na pasta de dados. Descubra o caminho com:
  `Get-CimInstance Win32_Service -Filter "Name like 'postgresql%'" | Select -Expand PathName` (valor após `-D`).

**TimescaleDB (se for usar):**

- Linux: pacotes `timescaledb-2-postgresql-<versão>` do passo 1, depois `timescaledb-tune --memory=<fatia>`.
- Windows: zip oficial do GitHub (release **2.29.x**, arquivo com `postgresql-18-windows` no nome) → `setup.exe` como Administrador. Ele precisa do `pg_config` no PATH e pergunta o caminho do `postgresql.conf`:

```powershell
$env:Path = "C:\Program Files\PostgreSQL\18\bin;" + $env:Path
pg_config --version
.\setup.exe      # caminho: C:\Program Files\PostgreSQL\18\data\postgresql.conf
```

> [!warning] Atenção
> Servidor compartilhado: no `timescaledb-tune`, recuse os ajustes de memória se o servidor roda outros serviços, e recuse qualquer `max_connections` menor que 200. Faça backup do `postgresql.conf` antes.

Após o restart, como superusuário no banco `zabbix`:

```sql
CREATE EXTENSION IF NOT EXISTS timescaledb CASCADE;
SELECT extversion FROM pg_extension WHERE extname = 'timescaledb';  -- 2.13 a 2.29
SHOW timescaledb.license;                                           -- timescale
```

> [!warning] Atenção
> Versão de TimescaleDB acima da suportada faz o `zabbix_server` recusar o banco. A extensão não volta de versão: se criou a errada e o banco está vazio, apague e recrie o banco `zabbix`.

### 13.3 No server Zabbix

Só o cliente, na versão do servidor do banco (exemplo: 18). **Não** instale `postgresql-XX`:

```bash
sudo apt install -y postgresql-common
sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
sudo apt install -y postgresql-client-18
psql --version
```

Faça o passo 2 normalmente. Depois teste a conexão e confira codificação e banco vazio:

```bash
DB=192.168.15.14
psql -h $DB -U zabbix -d zabbix -c "select pg_encoding_to_char(encoding) from pg_database where datname='zabbix';"   # UTF8
psql -h $DB -U zabbix -d zabbix -c '\dt'                                                                            # nenhuma tabela
```

Importe o schema (pede a senha; `ON_ERROR_STOP` para no primeiro erro — se parar, recrie o banco antes de repetir):

```bash
zcat /usr/share/zabbix-sql-scripts/postgresql/server.sql.gz | \
  psql -h $DB -U zabbix -d zabbix -q -v ON_ERROR_STOP=1

# Só se criou a extensão TimescaleDB em 13.2
cat /usr/share/zabbix-sql-scripts/postgresql/timescaledb/schema.sql | \
  psql -h $DB -U zabbix -d zabbix -v ON_ERROR_STOP=1
```

Siga para o passo 4 definindo as duas variáveis antes:

```bash
ZBX_DB_HOST=192.168.15.14
read -rsp "Senha do banco zabbix: " ZBX_DB_PASS; echo
```

Restante do módulo: passo 7 sem `postgresql`; passo 8 com `Database host` = IP do banco; passo 11 sem os pacotes `timescaledb-*`.

**Backup:** o `pg_dump` local do `backup-zabbix.sh` não alcança o banco remoto. Rode o backup no próprio servidor do banco (Windows: Agendador de Tarefas) ou use `pg_dump -h 192.168.15.14 -U zabbix -Fc zabbix` com a senha em `~/.pgpass` (permissão 600).

### 13.4 Problemas comuns

| Sintoma no log do server | Causa | Correção |
|---|---|---|
| `connection to server at "localhost" ... no password supplied` | `10-local.conf` ainda com `DBHost=localhost` e senha vazia | Ajuste o `10-local.conf` (não o `zabbix_server.conf`) |
| Igual ao anterior, mesmo com `DBHost` certo | Outro PostgreSQL responde na 5432 local (container Docker com `0.0.0.0:5432`) | `docker ps \| grep 5432`; corrija o `DBHost` e restrinja o container a `127.0.0.1:5432` |
| `relation "users" does not exist` / `not a Zabbix database` | Schema não importado nesse banco | Importação do 13.3 |
| `Unsupported DB!` / versão TimescaleDB não suportada | Extensão acima de 2.29 | Recrie banco e extensão na versão suportada |
| `fe_sendauth` / `no pg_hba.conf entry` / timeout | Senha, `pg_hba.conf`, `listen_addresses` ou firewall | Teste com `psql -h` antes de mexer no Zabbix |
| Proxies com `Connection refused` na 10051 | Server preso em `database is down: reconnecting` — não abre a 10051 | Resolva o banco; `ss -tlnp \| grep 10051` |

## Checklist de validação

- [ ] `systemctl status zabbix-server` → active (running)
- [ ] Log do server sem erros de banco
- [ ] Parâmetros `DB*` definidos só no `10-local.conf` (grep do passo 4)
- [ ] `SHOW timescaledb.license` → `timescale`
- [ ] `http://192.168.10.10:8080/` abre o login em português
- [ ] **Relatórios → Informações do sistema**: "Zabbix server is running = Yes"
- [ ] Host "Zabbix server" com disponibilidade ZBX verde em **Monitoramento → Hosts**
- [ ] Senha do Admin trocada, usuário nominal criado
- [ ] `apt-mark showhold` lista os pacotes

---

[[01-linux-base|← Módulo 01]] · [[Início|🏠 Início]] · [[03-zabbix-server-mysql|Módulo 03 →]]
