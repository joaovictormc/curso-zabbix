---
modulo: 6
titulo: "Zabbix Proxy em Cada Cliente"
status: a-fazer
tempo_estimado: 90
nivel: intermediário
pre_requisitos: ["[[01-linux-base]]", "[[04-dns-npm-apache]]"]
tags: [zabbix, curso/modulo, tema/proxy]
aliases: ["Módulo 06", "Zabbix Proxy em Cada Cliente"]
---
# 06 — Zabbix Proxy em Cada Cliente

> [!info] Módulo 06 · ⏱ ~90 min · Nível intermediário
> **Pré-requisitos:** [[01-linux-base]], [[04-dns-npm-apache]]
> **Progresso:** altere `status` nas propriedades (a-fazer → em-andamento → concluido). Painel: [[Progresso.base|📊 Progresso]]

Módulo central do curso. Resultado: cada cliente com um proxy **ativo**, criptografado com **PSK única**, enviando dados para `zabbix.empresa.com.br:10051`.

```
┌─────────── CLIENTE A ───────────┐                     ┌──── EMPRESA ────┐
│ hosts ─▶ PRX-CLIENTEA           │                     │                 │
│          zabbix-proxy-sqlite3   │──── 10051 / PSK ───▶│  Zabbix Server  │
│          buffer híbrido 72h     │   (só saída)        │                 │
└─────────────────────────────────┘                     └─────────────────┘
```

## Pré-requisitos

- Máquina no cliente: Ubuntu 24.04 (ou Debian 12), 1 vCPU, 1–2 GB RAM, 20 GB. VM no hypervisor do cliente, mini-PC ou Raspberry Pi.
- [[01-linux-base|Módulo 01]] aplicado: IP fixo (ex.: `10.20.0.5`), hostname `prx-clientea`, timezone, **chrony sincronizado**.
- Saída TCP 10051 liberada no firewall do cliente para `zabbix.empresa.com.br`.

Teste antes de instalar:

```bash
nc -zv zabbix.empresa.com.br 10051
```

## Padrões de nomes

| Item | Padrão | Exemplo |
|---|---|---|
| Nome do proxy (frontend = `Hostname` no conf) | `PRX-<CLIENTE>` | `PRX-CLIENTEA` |
| Identidade PSK | `PSK-PRX-<CLIENTE>` | `PSK-PRX-CLIENTEA` |
| Grupo de hosts | `Clientes/<Cliente>` | `Clientes/CLIENTEA` |
| Hosts | `<CLIENTE>-<HOST>` | `CLIENTEA-SRVAD01` |

## Caminho rápido (script)

No proxy do cliente:

```bash
wget https://<seu-repo-interno>/install-proxy.sh    # ou scp de arquivos/scripts/install-proxy.sh
sudo bash install-proxy.sh CLIENTEA zabbix.empresa.com.br          # NAT na 10051
sudo bash install-proxy.sh CLIENTEA zabbix.empresa.com.br 20051    # NAT com porta externa trocada
```

O script imprime a **identidade e a chave PSK**. Cadastre o proxy no frontend (passo 5) ou via API com `register-proxy.sh` (passo 6).

Os passos abaixo mostram o que o script faz — entenda antes de automatizar.

## 1. Pacotes

```bash
wget https://repo.zabbix.com/zabbix/7.0/ubuntu/pool/main/z/zabbix-release/zabbix-release_latest_7.0+ubuntu24.04_all.deb
sudo dpkg -i zabbix-release_latest_7.0+ubuntu24.04_all.deb
sudo apt update
sudo apt install -y zabbix-proxy-sqlite3 zabbix-agent2 zabbix-get zabbix-sender \
  fping snmp snmp-mibs-downloader sqlite3
```

## 2. Diretório do banco SQLite

O proxy cria o banco SQLite sozinho na primeira inicialização se o arquivo não existir.

```bash
sudo mkdir -p /var/lib/zabbix
sudo chown zabbix:zabbix /var/lib/zabbix
sudo chmod 750 /var/lib/zabbix
```

## 3. Chave PSK

```bash
openssl rand -hex 32 | sudo tee /etc/zabbix/zabbix_proxy.psk
sudo chown zabbix:zabbix /etc/zabbix/zabbix_proxy.psk
sudo chmod 400 /etc/zabbix/zabbix_proxy.psk
sudo cat /etc/zabbix/zabbix_proxy.psk     # copie para o frontend
```

64 caracteres hex = 256 bits. **Uma chave diferente por cliente.**

## 4. `zabbix_proxy.conf`

Faça backup do original e escreva a configuração enxuta (modelo em `arquivos/zabbix/zabbix_proxy.conf.template`):

```bash
sudo cp /etc/zabbix/zabbix_proxy.conf /etc/zabbix/zabbix_proxy.conf.orig
sudo tee /etc/zabbix/zabbix_proxy.conf >/dev/null <<'EOF'
############ Identidade
# 0 = ativo: o proxy conecta no server
ProxyMode=0
Server=zabbix.empresa.com.br
# Deve ser IDÊNTICO ao nome do proxy no frontend
Hostname=PRX-CLIENTEA

############ Arquivos de sistema
LogFile=/var/log/zabbix/zabbix_proxy.log
LogFileSize=10
PidFile=/run/zabbix/zabbix_proxy.pid
SocketDir=/run/zabbix

############ Banco local
DBName=/var/lib/zabbix/zabbix_proxy.db

############ Buffer (novo no 7.0)
# hybrid: dados em memória; vai para o SQLite quando a memória enche,
# quando o dado envelhece ou quando o server fica inacessível
ProxyBufferMode=hybrid
ProxyMemoryBufferSize=32M
# Horas que o proxy guarda dados sem conseguir falar com o server
ProxyOfflineBuffer=72

############ Envio ao server
DataSenderFrequency=1

############ Coleta
StartPollers=5
StartPollersUnreachable=1
StartPingers=2
StartTrappers=5
StartDiscoverers=2
StartHTTPPollers=1
Timeout=4
FpingLocation=/usr/bin/fping
CacheSize=64M
HistoryCacheSize=32M
EnableRemoteCommands=0
LogRemoteCommands=1

############ Criptografia com o server
# Em proxy ativo vale TLSConnect (proxy -> server). TLSAccept é ignorado.
TLSConnect=psk
TLSPSKIdentity=PSK-PRX-CLIENTEA
TLSPSKFile=/etc/zabbix/zabbix_proxy.psk
EOF
sudo chown root:zabbix /etc/zabbix/zabbix_proxy.conf
sudo chmod 640 /etc/zabbix/zabbix_proxy.conf

# O serviço roda como usuário zabbix: confirme que ele consegue ler os dois arquivos
sudo -u zabbix test -r /etc/zabbix/zabbix_proxy.conf && echo "conf OK"
sudo -u zabbix test -r /etc/zabbix/zabbix_proxy.psk  && echo "psk OK"
sudo zabbix_proxy -c /etc/zabbix/zabbix_proxy.conf -T    # valida a sintaxe
```

> [!warning] Permissão e cópia de outro cliente
> - `zabbix_proxy -T` roda como **root** e passa mesmo quando o usuário `zabbix` não consegue ler o arquivo. Nesse caso o serviço morre com `cannot open config file ... [13] Permission denied`, e o log nem é criado: o erro só aparece no `journalctl -u zabbix-proxy`. Se editou ou recriou o arquivo de outro jeito (editor, `mv`, WinSCP), repita o `chown`/`chmod` acima.
> - Arquivo vindo do Windows (WinSCP/Notepad) pode trazer quebra de linha CRLF. Confira com `grep -c $'\r' /etc/zabbix/zabbix_proxy.conf`, que deve dar `0`, e corrija com `sudo sed -i 's/\r$//' /etc/zabbix/zabbix_proxy.conf`.
> - Ao reaproveitar a configuração de outro cliente, troque `Hostname`, `TLSPSKIdentity` **e** a chave PSK. Nunca reutilize uma PSK.

> [!tip] Porta externa diferente de 10051
> Se o NAT da empresa publica outra porta, por exemplo **20051 de fora → 10051 no server** ([[04-dns-npm-apache#2. NAT no firewall/roteador da empresa|módulo 04]]), informe a porta no proxy: `Server=zabbix.empresa.com.br:20051`. O server continua escutando na 10051, e proxies dentro da LAN da empresa continuam usando `IP_LAN:10051`. A troca de porta só reduz o ruído de varreduras automáticas. A proteção real vem da PSK, do *Endereço do proxy* e da lista de origens no firewall.

### Agent 2 do próprio proxy

Monitora o host do proxy, falando com o proxy local:

```bash
sudo sed -i \
  -e 's/^Server=.*/Server=127.0.0.1/' \
  -e 's/^ServerActive=.*/ServerActive=127.0.0.1/' \
  -e 's/^Hostname=.*/Hostname=PRX-CLIENTEA/' \
  /etc/zabbix/zabbix_agent2.conf
grep -E '^(Server|ServerActive|Hostname)=' /etc/zabbix/zabbix_agent2.conf
```

Se o `Hostname` do agent ficar com o nome de outro cliente, o log do proxy mostra `cannot process heartbeat from host "PRX-OUTRO": host not found`.

### Subir

Abra o log em uma sessão:

```bash
sudo tail -f /var/log/zabbix/zabbix_proxy.log
```

Na outra sessão, rode **uma vez só**:

```bash
sudo systemctl enable --now zabbix-proxy zabbix-agent2
```

> [!warning] Primeira inicialização: não reinicie
> Na primeira subida o proxy cria o banco SQLite. O log para em `creating database ...`, e em VM com disco lento isso leva **de 2 a 3 minutos**. Termina quando aparecem as linhas `proxy #N started [...]`.
> Um `restart` durante a criação deixa o processo travado: `systemctl status` fica em `deactivating (stop-sigterm)`, e `stop`/`start` não respondem. Solução: `sudo kill -9 $(pgrep zabbix_proxy)`, `sudo rm -f /var/lib/zabbix/zabbix_proxy.db*`, `sudo systemctl reset-failed zabbix-proxy`, `sudo systemctl start zabbix-proxy`, e espere.

Até cadastrar no frontend, o log mostra: `proxy "PRX-CLIENTEA" not found` — esperado.

## 5. Cadastro no frontend

**Administração → Proxies → Criar proxy**

### Aba Proxy

| Campo | Valor |
|---|---|
| Nome do proxy | `PRX-CLIENTEA` |
| Grupo de proxies | vazio (ver item 8) |
| Modo do proxy | **Ativo** |
| Endereço do proxy | IP público do cliente, se fixo (restringe origem). Vazio = qualquer origem |
| Descrição | Cliente A — VM no Hyper-V do SRV01, contato fulano |

### Aba Criptografia

| Campo | Valor |
|---|---|
| Conexões do proxy | ☐ Sem criptografia · ☑ **PSK** · ☐ Certificado |
| Identidade PSK | `PSK-PRX-CLIENTEA` |
| PSK | conteúdo de `/etc/zabbix/zabbix_proxy.psk` |

Salvar. Em até ~10 s o log do proxy mostra `received configuration data from server`.

**Administração → Proxies**: coluna *Visto pela última vez* atualizando a cada poucos segundos, *Versão* `7.0.x` em verde.

## 6. Cadastro via API (escala para muitos clientes)

1. Crie um token: **Usuários → Tokens de API → Criar token de API** (usuário Super admin, com expiração).
2. Na máquina admin (ou no server), com `curl` e `jq`:

```bash
export ZBX_URL=https://zabbix.empresa.com.br/api_jsonrpc.php
export ZBX_TOKEN='cole-o-token'
bash register-proxy.sh CLIENTEA <PSK_HEX> [IP_PUBLICO_CLIENTE]
```

O script (`arquivos/scripts/register-proxy.sh`) cria o proxy ativo com PSK e o grupo de hosts `Clientes/CLIENTEA`, se não existirem.

Nunca deixe o token salvo no proxy do cliente.

## 7. Host do próprio proxy

**Coleta de dados → Hosts → Criar host**

| Campo | Valor |
|---|---|
| Nome do host | `PRX-CLIENTEA` |
| Templates | `Linux by Zabbix agent active`, `Zabbix proxy health` |
| Grupos | `Clientes/CLIENTEA`, `Proxies` |
| Interfaces | Agent `127.0.0.1` porta 10050 |
| Monitorado por | Proxy → `PRX-CLIENTEA` |
| Tags | `cliente` = `clientea` |

Demais hosts do cliente (servidores, switches, impressoras): [[14-cadastro-hosts|módulo 14]].

**Alerta de proxy fora do ar**: se o proxy cai, ele não consegue reportar a própria saúde. Quem avisa é o host **Zabbix server** (template `Zabbix server health`), que descobre todos os proxies e cria trigger de *last seen*. Confira em **Monitoramento → Últimos dados → host Zabbix server → filtro "proxy"**.

## 8. Proxy Groups — alta disponibilidade (novo no 7.0)

Cliente crítico com 2 proxies (`PRX-CLIENTEA-1`, `PRX-CLIENTEA-2`):

1. **Administração → Grupos de proxies → Criar**: nome `PG-CLIENTEA`, *Período de failover* `1m`, *Número mínimo de proxies* `1`.
2. Em cada proxy: *Grupo de proxies* = `PG-CLIENTEA`; preencha *Endereço para agentes ativos* (IP local do proxy na LAN, porta 10051).
3. Hosts: *Monitorado por* = **Grupo de proxies** `PG-CLIENTEA`. O server distribui hosts entre os proxies e redistribui se um cair.
4. Agents desses hosts listam os dois proxies:

```
Server=10.20.0.5,10.20.0.6
ServerActive=10.20.0.5;10.20.0.6
```

(`;` = mesmo cluster: o agent segue redirecionamento entre os proxies do grupo.)

Clientes com 1 proxy: não use grupo.

## 9. Comandos úteis no proxy

```bash
sudo zabbix_proxy -R config_cache_reload      # força buscar configuração agora
sudo zabbix_proxy -R diaginfo                 # diagnóstico (cache, filas) no log
sudo zabbix_proxy -R log_level_increase=trapper   # debug temporário
sudo zabbix_proxy -R log_level_decrease=trapper
sudo ls -lh /var/lib/zabbix/zabbix_proxy.db   # tamanho do banco local
```

## 10. Troubleshooting

Regra de ouro: o erro de inicialização está no **log** (`/var/log/zabbix/zabbix_proxy.log`). Se o log nem existe, está no `journalctl -u zabbix-proxy -n 30 --no-pager`. Explicação completa de cada caso: [[16-base-conhecimento-erros|módulo 16 — Base de erros]].

| Sintoma / log | Causa | Correção |
|---|---|---|
| `cannot open config file ... [13] Permission denied` (journalctl; log não existe) | Usuário `zabbix` não consegue ler o arquivo de configuração | `chown root:zabbix` + `chmod 640` na conf; teste com `sudo -u zabbix test -r ...` |
| `[Z3002] cannot create database ... unable to open database file` | `/var/lib/zabbix` não existe ou não pertence ao `zabbix` | `mkdir -p` + `chown zabbix:zabbix /var/lib/zabbix` |
| Log para em `creating database ...`; `systemctl` em `deactivating (stop-sigterm)` | Reiniciado durante a criação do SQLite | `kill -9`, apagar `zabbix_proxy.db*`, `reset-failed`, `start` uma vez e esperar uns 3 min |
| `Can't open PID file ... (yet?) after start` / `Failed with result 'protocol'` (journalctl) | O processo morreu logo ao iniciar | O motivo real está no log do proxy, nas linhas anteriores |
| `cannot connect to [[zabbix.empresa.com.br]:10051]` com `timed out` | Pacote descartado: firewall do cliente ou da empresa | `nc -zv` do proxy; liberar a saída 10051 no cliente; conferir o NAT na empresa |
| `connection error (POLLERR,POLLHUP)` / `nc`: `Connection refused` | Alguém respondeu RST: falta o encaminhamento (dst-nat) **no roteador da empresa**, ou ele aponta para o IP errado | `tcpdump` na placa de rede do server; compare com a regra da 443 do NPM ([[04-dns-npm-apache#2. NAT no firewall/roteador da empresa\|módulo 04]]) |
| `cannot process heartbeat from host "X": host not found` | O agent2 do proxy está com `Hostname` de outro cliente, ou o host ainda não foi criado | Corrija o `Hostname` no `zabbix_agent2.conf`; crie o host (§7) |
| `proxy "PRX-X" not found` | Nome divergente ou não cadastrado | `Hostname=` igual ao nome no frontend (diferencia maiúsculas) |
| `TLS handshake ... PSK identity` / `cannot connect ... SSL_ERROR` | PSK ou identidade diferentes | Compare `TLSPSKIdentity` e a chave nas duas pontas |
| `connection from "IP" rejected, allowed addresses: ...` (log do server) | *Endereço do proxy* no frontend não bate com IP público atual | Corrija ou esvazie o campo |
| Proxy "visto há X min" e dados atrasados | Link do cliente instável; buffer acumulando | Normal, envia quando volta. Veja `zabbix[proxy_buffer,...]` no template de saúde |
| Valores com hora errada / gráficos com buraco | Relógio do proxy | `chronyc tracking` |

## Checklist de validação (por cliente)

- [ ] `nc -zv zabbix.empresa.com.br 10051` OK a partir do proxy
- [ ] Log: `received configuration data from server`, sem erros TLS
- [ ] **Administração → Proxies**: visto há segundos, versão em verde, criptografia PSK
- [ ] Host `PRX-CLIENTEA` com dados em **Últimos dados**
- [ ] Teste de queda de link: no proxy, `sudo ufw deny out 10051/tcp` → alerta "last seen" dispara no server em ~10 min → `sudo ufw delete deny out 10051/tcp` → dados do período aparecem nos gráficos (buffer funcionou)

---

[[05-zabbix-agent2|← Módulo 05]] · [[Início|🏠 Início]] · [[07-organizacao-multicliente|Módulo 07 →]]
