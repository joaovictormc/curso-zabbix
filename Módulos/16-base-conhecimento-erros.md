---
modulo: 16
titulo: "Base de conhecimento — erros e soluções"
status: a-fazer
tempo_estimado: 30
nivel: referência
pre_requisitos: ["[[06-zabbix-proxy-clientes]]", "[[11-operacao-manutencao]]"]
tags: [zabbix, curso/modulo, tema/troubleshooting]
aliases: ["Módulo 16", "Base de erros", "Base de conhecimento"]
---
# 16 — Base de conhecimento: erros e soluções

> [!info] Módulo 16 · ⏱ ~30 min · Referência
> **Pré-requisitos:** [[06-zabbix-proxy-clientes]], [[11-operacao-manutencao]]
> **Progresso:** altere `status` nas propriedades (a-fazer → em-andamento → concluido). Painel: [[Progresso.base|📊 Progresso]]

Erros reais encontrados em implantações, com a causa e a correção. Procure pela **mensagem exata** (`Ctrl+F` no site ou `Ctrl+Shift+F` no Obsidian). No fim há um modelo para registrar casos novos.

## 1. Método: antes de mexer em qualquer coisa

1. **Leia o log do componente.** Server: `/var/log/zabbix/zabbix_server.log`. Proxy: `/var/log/zabbix/zabbix_proxy.log`. Agent: `/var/log/zabbix/zabbix_agent2.log`. Apache: `/var/log/apache2/zabbix-error.log`.
2. **Log vazio ou inexistente?** O processo morreu antes de abrir o log. Veja o systemd: `journalctl -u <serviço> -n 30 --no-pager`.
3. **Teste como o usuário do serviço**, não como root. `zabbix_proxy -T` e `cat` rodando como root passam mesmo quando o usuário `zabbix` não consegue ler o arquivo. Teste com `sudo -u zabbix test -r <arquivo>`.
4. **Leia o tipo de falha de rede** (tabela abaixo).
5. **Veja o pacote.** No destino, rode `tcpdump -ni <placa> tcp port <porta>` na **placa de rede**, não em `any`/`lo`. Se nada chega, o problema está antes (roteador, NAT). Se chega e volta RST, está no host (serviço parado, UFW).
6. **Mude uma coisa por vez** e não reinicie serviço em loop. Restart em sequência mascara o erro original e pode travar processos (ver §4).

| Resultado do `nc -vz host porta` | Significado |
|---|---|
| `succeeded` | Caminho de rede OK. O problema está em TLS, PSK ou nome |
| `Connection refused` | Algum equipamento respondeu RST: nada escutando, NAT ausente, ou firewall com `reject` |
| `timed out` | Pacote descartado em silêncio: firewall com `drop` (UFW, MikroTik), rota ou VPN |

## 2. Server e banco de dados

### Server conecta em `localhost` sem senha, mesmo com o IP certo no `zabbix_server.conf`

**Mensagem:** `connection to server at "localhost" ... fe_sendauth: no password supplied`

**Causa:** o `include` de `/etc/zabbix/zabbix_server.d/*.conf` fica no **fim** do `zabbix_server.conf`, e os valores do include **sobrescrevem** os do arquivo principal. O `10-local.conf` foi criado com `DBHost=localhost` e `DBPassword=` vazio, porque a variável `ZBX_DB_PASS` estava vazia quando o `tee` rodou.

**Correção:** veja onde cada parâmetro está definido e deixe-o em um lugar só, de preferência o `10-local.conf`:

```bash
grep -rnE '^\s*DB(Host|Port|Name|User|Password)' /etc/zabbix/zabbix_server.conf /etc/zabbix/zabbix_server.d/
```

Módulo: [[02-zabbix-server-postgresql#4. Configuração do Zabbix Server|02 §4]]. O passo agora tem uma trava que impede gerar o arquivo com a senha vazia.

### Outro PostgreSQL responde na 5432 local

**Sintoma:** o mesmo erro de senha, mesmo com o `DBHost` certo, ou o banco "errado" respondendo.

**Causa:** um container Docker publica `0.0.0.0:5432` no mesmo host.

**Correção:** `docker ps | grep 5432`. Restrinja o container a `127.0.0.1:5432` ou a outra porta. Nunca deixe `0.0.0.0:5432` exposto.

### `relation "users" does not exist` / `not a Zabbix database`

**Causa:** o schema não foi importado **nesse** banco. Isso acontece com banco novo, nome de banco errado ou importação feita em outro servidor.

**Correção:** importe o schema ([[02-zabbix-server-postgresql#13. Variante: banco remoto|02 §13.3]] para banco remoto):

```bash
zcat /usr/share/zabbix-sql-scripts/postgresql/server.sql.gz | psql -h <IP_BANCO> -U zabbix zabbix
```

### `psql: command not found` no server com banco remoto

**Causa:** só o servidor do banco tem o PostgreSQL instalado.

**Correção:** instale o cliente na **mesma versão principal** do banco. Para PG18, use o repositório PGDG: `sudo apt install -y postgresql-client-18`.

### Banco remoto: timeout, `no pg_hba.conf entry`, `password authentication failed`, `too many clients`

| Mensagem | Causa | Correção |
|---|---|---|
| Timeout na 5432 | Firewall do Windows ou `listen_addresses` | `New-NetFirewallRule` para 5432 só a partir do IP do server; `listen_addresses = '*'` |
| `no pg_hba.conf entry for host` | IP do server Zabbix não liberado | Linha `host zabbix zabbix <IP_SERVER>/32 scram-sha-256` + reload |
| `password authentication failed` | Senha divergente, ou caracteres especiais quebrando o heredoc ou o PHP | Use senha **alfanumérica longa**; atualize nos 3 lugares: `ALTER ROLE`, `10-local.conf`, `zabbix.conf.php` |
| `sorry, too many clients already` | `max_connections` baixo | ≥ 200, e não deixe o `timescaledb-tune` reduzir esse valor |

### TimescaleDB no Windows: `could not get pg_config: exec: "pg_config": executable file not found in %PATH%`

**Causa:** o `setup.exe` procura o `pg_config` no PATH.

**Correção:** no **mesmo** PowerShell (como Administrador):

```powershell
$env:Path = "C:\Program Files\PostgreSQL\18\bin;" + $env:Path
pg_config --version
.\setup.exe
```

Se depois ele reclamar de caminho vazio do `postgresql.conf`, informe o caminho completo: `C:\Program Files\PostgreSQL\18\data\postgresql.conf`. Se ainda falhar, coloque `shared_preload_libraries = 'timescaledb'` à mão nesse arquivo e reinicie o serviço.

### `Unsupported DB!` / versão do TimescaleDB não suportada

**Causa:** a extensão está acima da faixa suportada pela sua 7.0.x. O Zabbix 7.0 aceita só uma faixa de versões, que fica na página de requisitos.

**Correção:** use a versão suportada (2.29.x no curso). `AllowUnsupportedDBVersions=1` existe, mas só para teste e nunca em produção.

### Proxies recebem `Connection refused` e o server está "rodando"

**Causa:** o server fica preso em `database is down: reconnecting` e **não abre a 10051**.

**Correção:** resolva o banco primeiro. Confira com `ss -tlnp | grep 10051`.

## 3. Frontend, Apache, NPM e DNS

### Apache não sobe: `Address already in use ... :80`

**Causa:** o NPM em Docker ocupa as portas 80, 443 e 81 do host.

**Correção:** o Apache escuta só na 8080: `Listen 8080` no `ports.conf` e `<VirtualHost *:8080>`. Módulo: [[02-zabbix-server-postgresql|02]].

### `Invalid command 'RemoteIPHeader'`

**Causa:** o módulo `remoteip` do Apache não está habilitado.

**Correção:** `sudo a2enmod remoteip setenvif headers && sudo apachectl configtest && sudo systemctl restart apache2`.

### NPM: `502 Bad Gateway`

**Causa:** o *Forward Hostname* do NPM está como `localhost`/`127.0.0.1`, que dentro do container aponta para o próprio container. Ou então o UFW bloqueia a rede Docker na 8080.

**Correção:** use o **IP da LAN** do host, porta 8080, e `sudo ufw allow from 172.16.0.0/12 to any port 8080 proto tcp`.

### `docker exec` falha: `No such container`

**Causa:** o nome do container não é `npm`, porque o compose gera nomes como `npm-app-1`.

**Correção:** `docker ps --format '{{.Names}}'` e use o nome real.

### Docker ignora o UFW

Portas publicadas em `ports:` do compose ficam abertas **mesmo com o UFW negando**. Publique serviços internos só no IP da LAN (`192.168.10.10:81:81`) ou em `127.0.0.1`.

### Subdomínio não abre

**Correção:** no DNS da HostGator (cPanel → *Zone Editor*), crie um registro **A** `zabbix` apontando para o **IP público da empresa**. Teste com `getent hosts zabbix.empresa.com.br`. Dentro da LAN, use hairpin NAT ou DNS local ([[04-dns-npm-apache|04]]).

### Abre no 4G, dá timeout na LAN, mas o `nslookup` devolve o IP interno

**Causa:** o navegador usa **DNS seguro (DoH)**, que ignora o DNS da rede. Ele recebe o IP público e, sem hairpin NAT, a conexão dá timeout. O `nslookup` engana porque consulta o DNS da rede, e não o do navegador. O arquivo `hosts` funciona porque o navegador o lê antes de usar o DoH.

**Diagnóstico:** o `nslookup` mostra o IP interno, a página abre numa linha do `hosts` e em outro navegador, ou com o DoH desligado.

**Correção:**
- **Por máquina:** Chrome ou Edge → *Configurações → Privacidade e segurança → Segurança → Usar DNS seguro*: desligue, ou escolha *Com o provedor atual*.
- **Para a rede toda (recomendado):** hairpin NAT no roteador. Ele funciona com qualquer DNS, inclusive DoH:

  ```
  /ip firewall nat add chain=dstnat src-address=192.168.10.0/24 dst-address=203.0.113.10 protocol=tcp dst-port=80,443 \
      action=dst-nat to-addresses=192.168.10.10 comment="HAIRPIN NPM" place-before=0
  /ip firewall nat add chain=srcnat src-address=192.168.10.0/24 dst-address=192.168.10.10 protocol=tcp dst-port=80,443 \
      action=masquerade comment="HAIRPIN NPM"
  ```

- **Linha usada no teste:** não deixe a linha de teste no `hosts`. O notebook levado para fora da rede para de acessar o sistema.

### Login do Grafana em loop (volta para a tela de login)

**Causa:** `GF_SECURITY_COOKIE_SECURE=true` com acesso por `http://`. O navegador descarta o cookie de sessão. Cookies antigos de testes anteriores também causam o loop.

**Correção:**
- No NPM, ligue **Force SSL** e acesse por `https://`.
- O `GF_SERVER_ROOT_URL` tem que ser exatamente `https://<FQDN>`. Confira com `docker exec grafana env | grep GF_SERVER`.
- Teste numa aba anônima.

### Grafana: `Could not connect to given url` ao salvar a fonte de dados Zabbix

**Causa:** o container do Grafana não alcança a API do Zabbix (`http://<IP_LAN_SERVER>:8080/api_jsonrpc.php`). Em ordem de frequência:
1. O UFW bloqueia a faixa da rede Docker. A regra do curso libera `172.16.0.0/12`, mas a rede do compose pode estar em outra faixa.
2. A URL ainda tem o IP de exemplo do curso, em vez do IP do servidor.
3. O Apache não escuta na 8080 do IP da LAN (`ss` mostra só `127.0.0.1:8080`).
4. O caminho está errado: com o frontend em `/zabbix`, a URL é `.../zabbix/api_jsonrpc.php`.

**Diagnóstico** (no server):
```bash
REQ='{"jsonrpc":"2.0","method":"apiinfo.version","params":{},"id":1}'
URL=http://192.168.10.10:8080/api_jsonrpc.php        # ajuste o IP
sudo ss -tlnp | grep ':8080'
curl -s -X POST -H 'Content-Type: application/json-rpc' -d "$REQ" "$URL"; echo                       # do host
docker run --rm --network proxy curlimages/curl -s -m 5 -X POST -H 'Content-Type: application/json-rpc' \
  -d "$REQ" "$URL"; echo                                                                               # da rede do Grafana
sudo grep 'DPT=8080' /var/log/ufw.log | tail -3
```
Funciona do host e dá timeout pela rede Docker, com `[UFW BLOCK] ... DPT=8080` no log = UFW.

**Correção** (UFW liberando a faixa real da rede):
```bash
SUB=$(docker network inspect proxy --format '{{range .IPAM.Config}}{{.Subnet}}{{end}}'); echo "$SUB"
sudo ufw allow from "$SUB" to any port 8080 proto tcp comment 'Grafana -> Zabbix API'
```
No Grafana, **Save & test** deve mostrar `Zabbix API version: 7.0.x`. Troque `proxy` pelo nome da rede do seu compose (ex.: `rede_proxy`).

## 4. Proxy

### `cannot open config file "/etc/zabbix/zabbix_proxy.conf": [13] Permission denied`

**Onde aparece:** só no `journalctl -u zabbix-proxy`. O log do proxy nem chega a ser criado.

**Causa:** o arquivo foi recriado ou copiado com dono `root:root` e modo `600`/`640`. O `zabbix_proxy -T` passa porque roda como root.

**Correção:**

```bash
sudo chmod 755 /etc/zabbix
sudo chown root:zabbix /etc/zabbix/zabbix_proxy.conf && sudo chmod 640 /etc/zabbix/zabbix_proxy.conf
sudo chown zabbix:zabbix /etc/zabbix/zabbix_proxy.psk && sudo chmod 400 /etc/zabbix/zabbix_proxy.psk
sudo -u zabbix test -r /etc/zabbix/zabbix_proxy.conf && echo OK
```

### `[Z3002] cannot create database '/var/lib/zabbix/zabbix_proxy.db': unable to open database file`

**Causa:** `/var/lib/zabbix` não existe ou não pertence ao `zabbix`.

**Correção:** `sudo mkdir -p /var/lib/zabbix && sudo chown zabbix:zabbix /var/lib/zabbix`.

### Proxy travado em `creating database ...`

**Sintomas:**
- O log termina em `creating database ...` ou em `Got signal [signal:15(SIGTERM)...]. Exiting ...` e não sai disso.
- `systemctl status` mostra `deactivating (stop-sigterm)` há muito tempo.
- `stop` e `start` ficam presos e `pkill` não resolve.

**Causa:** na primeira subida, criar o SQLite leva **de 2 a 3 minutos** em VM com disco lento. Um `restart` nesse intervalo, por exemplo `enable --now` seguido de `restart`, interrompe a criação e o processo trava.

**Correção:**

```bash
sudo kill -9 $(pgrep zabbix_proxy)
sudo rm -f /var/lib/zabbix/zabbix_proxy.db*
sudo systemctl reset-failed zabbix-proxy
sudo systemctl start zabbix-proxy          # UMA vez; espere "proxy #N started"
```

Se travar de novo, crie o banco à mão: `sudo -u zabbix sqlite3 /var/lib/zabbix/zabbix_proxy.db < /usr/share/zabbix-sql-scripts/sqlite3/proxy.sql`. Isso exige os pacotes `sqlite3` e `zabbix-sql-scripts`.

### `Can't open PID file ... (yet?) after start` / `Failed with result 'protocol'`

**Causa:** sintoma, não causa. O processo morreu logo depois de iniciar, antes de gravar o PID.

**Correção:** o motivo real está no log do proxy, nas linhas anteriores. Confira também se `PidFile=` da conf é igual ao `PIDFile=` do serviço:

```bash
systemctl show zabbix-proxy -p PIDFile
grep ^PidFile /etc/zabbix/zabbix_proxy.conf
```

### `cannot connect to [[zabbix.empresa.com.br]:10051]: connection error (POLLERR,POLLHUP)` / `nc`: `Connection refused`

**Causa:** o pacote chega ao IP público da empresa, mas **não existe encaminhamento (dst-nat) da porta** no roteador da empresa, ou ele aponta para o IP errado. O roteador ou o modem responde RST.

**Diagnóstico:**
1. Rode no proxy: `nc -vz portquiz.net 10051`. Se conectar, a saída do cliente está OK.
2. Compare com a 443, que já funciona: `nc -vz <IP_PUBLICO_EMPRESA> 443`. Se a 443 abre e a 10051 não, falta só a regra da 10051.
3. No server, rode `sudo tcpdump -ni <placa> tcp port 10051`. Se nada chegar, confirma que é o NAT.

**Correção:** crie o encaminhamento **no roteador da empresa**, nunca no do cliente ([[04-dns-npm-apache#Exemplo MikroTik (com porta externa trocada)|04 — exemplo MikroTik]]). Se houver modem da operadora em modo roteador, crie o encaminhamento nele também.

Se a porta externa foi trocada (ex.: 20051), veja o caso abaixo antes de mexer no NAT.

### Porta externa trocada: o log mostra `:10051`, mas o NAT é na 20051

**Sintoma:**
- O log do proxy mostra `Unable to connect to [zabbix.empresa.com.br]:10051 [... connection error (POLLERR,POLLHUP)]`, seguido de `Still unable to connect...` a cada minuto.
- O log do server mostra só `Proxy "PRX-X" changed state from unknown to offline`.
- `nc -vz zabbix.empresa.com.br 20051` dá `succeeded`.

**Causa:** o dst-nat da empresa usa uma porta externa diferente de 10051, por segurança. Mas o proxy tem `Server=` **sem a porta** e por isso tenta a 10051, que não tem NAT. O server não registra nada porque a conexão nunca chega até ele.

**Diagnóstico** (no proxy):
```bash
grep '^Server=' /etc/zabbix/zabbix_proxy.conf            # sem ":porta" = usa 10051
sudo grep -m3 'cannot connect' /var/log/zabbix/zabbix_proxy.log
nc -vz -w3 zabbix.empresa.com.br 20051                    # succeeded = NAT OK na porta externa
```

**Correção:**
```bash
sudo sed -i -E 's/^Server=.*/Server=zabbix.empresa.com.br:20051/' /etc/zabbix/zabbix_proxy.conf
sudo systemctl restart zabbix-proxy
sudo tail -f /var/log/zabbix/zabbix_proxy.log             # some o "Unable to connect"
```

**Prevenção:**
- Trocou a porta externa no roteador? Atualize o `Server=` de **todos** os proxies remotos, porque os que ainda usam 10051 caem.
- Proxies na LAN da empresa continuam com `Server=<IP_LAN_SERVER>` na 10051.
- Para instalar com o script, passe a porta como 3º argumento: `sudo bash install-proxy.sh CLIENTEA zabbix.empresa.com.br 20051`. O script grava `Server=...:20051` e testa a conexão nessa porta.

### `cannot connect ...: timed out`

**Causa:** um firewall está descartando o pacote. Pode ser a saída bloqueada no cliente (UFW `default deny outgoing`, firewall do cliente) ou um `drop` na entrada da empresa.

**Correção:** no cliente, `sudo ufw default allow outgoing` e liberar a saída 10051 no firewall do cliente. Na empresa, revise a chain forward do roteador.

### Proxy "desconhecido" / "visto pela última vez: nunca"

O proxy ainda não completou nenhuma conexão. Siga a ordem:

1. Log do proxy: `cannot connect` → rede (casos acima). A linha `Still unable to connect...` só repete o erro: procure a **primeira** com `grep -m3 'cannot connect' /var/log/zabbix/zabbix_proxy.log`. Se o NAT da empresa usa address-list (`zbx-proxies`), o **IP público do cliente novo** precisa entrar na lista.
2. `proxy "PRX-X" not found` → o nome no frontend é diferente do `Hostname=`. A comparação diferencia maiúsculas.
3. Erro de TLS/PSK → a identidade ou a chave difere entre o proxy e o frontend.
4. Log do server: `connection from "IP" rejected, allowed addresses` → o campo *Endereço do proxy* não bate com o IP de origem.

### Proxy na mesma LAN do server

O *Endereço do proxy* no frontend é o **IP de origem que o server enxerga**. Proxy na LAN da empresa: `Server=<IP_LAN_SERVER>` no proxy e o **IP da LAN do proxy** no frontend. Proxy em cliente remoto: o **IP público do cliente** (`curl -s ifconfig.me` no proxy), ou campo vazio.

### `cannot process heartbeat from host "X": host not found`

**Causa:** o agent2 do próprio proxy foi copiado de outro cliente e se apresenta com o `Hostname` errado. Ou então o host ainda não foi criado no frontend.

**Correção:** `Hostname=PRX-CLIENTEA` no `zabbix_agent2.conf`, `restart` do agent2 e host `PRX-CLIENTEA` criado com *Monitorado por* = o próprio proxy.

### Configuração copiada de outro cliente

Antes de subir, confira: `Hostname`, `TLSPSKIdentity`, **chave PSK nova** (`openssl rand -hex 32`), `Server`, e o `Hostname` do agent2. Também não pode sobrar placeholder: `grep -n '{{' /etc/zabbix/zabbix_proxy.conf`. Nem CRLF: `grep -c $'\r' ...` deve dar 0.

## 5. Agentes

### Host "Zabbix server" com ZBX vermelho ou itens não suportados (ex.: `system.cpu.util[,steal]`)

**Causa:** o agent não está instalado no próprio server, ou não está configurado para falar com ele.

**Correção:** instale o agent2 no server com `Server=127.0.0.1`, `ServerActive=127.0.0.1` e `Hostname=Zabbix server`, que é o nome exato do host ([[12-agentes-implantacao|12]]).

### Host Windows passivo pelo proxy fica "offline" (ZBX vermelho)

**Causa, em ordem de frequência:**
1. O firewall do Windows descarta a 10050 (o `nc` dá `timed out`).
2. O `Server=` do agent não tem o IP do proxy, ou o agent não foi reiniciado (`Connection reset by peer`).
3. O agent exige PSK e o host não tem criptografia.

**Correção:** siga o roteiro do [[14-cadastro-hosts#Host passivo não fica verde — roteiro|módulo 14 §9]]. Teste sempre a partir do proxy, que é quem coleta, e não a partir do server.

**`cannot establish TCP connection to [[IP]:10050]: timed out` mesmo com a regra criada:**
- **Controlador de domínio ou máquina no domínio:** a GPO pode ignorar regras locais. Verifique com `Get-NetFirewallProfile -PolicyStore ActiveStore | Select Name, AllowLocalFirewallRules`. Se vier `False`, a regra precisa ir na GPO.
- **Endereço de origem diferente:** o `RemoteAddress` da regra precisa ser o IP com que o proxy sai. Veja com `ip route get <IP>` no proxy.
- **Antivírus com firewall próprio:** ESET, Kaspersky e Bitdefender têm firewall que ignora o do Windows.
- **Prova definitiva:** ative o log de bloqueios (`Set-NetFirewallProfile -All -LogBlocked True`) e procure o IP do proxy em `%windir%\System32\LogFiles\Firewall\pfirewall.log`.

### UserParameter funciona no teste e falha no agent, ou retorna vazio

**Causa comum:** o comando usa uma função do `gawk`, como `systime()`. O Ubuntu traz `mawk` por padrão, e algumas versões dele não têm essas funções.

**Correção:** prefira aritmética do shell, por exemplo `$(( $(date +%s) - ... ))`, e teste como o usuário do agent: `sudo -u zabbix zabbix_agent2 -t 'chave[param]'`.

## 6. SSH, UFW e VPN

### Mudei a porta do SSH e ela não muda (Ubuntu 24.04)

**Causa:** no 24.04 quem escuta a porta é o `ssh.socket` (socket activation).

**Correção:** `sudo systemctl daemon-reload && sudo systemctl restart ssh.socket`, e confira com `ss -tlnp | grep ssh`. Libere a porta nova no UFW antes de testar.

### SSH dá timeout pela VPN (WireGuard), mas funciona na LAN

**Causa:** pela VPN a origem é o IP do túnel (ex.: `10.10.1.x`), e a regra do UFW só libera a LAN.

**Correção:** `sudo ufw allow from 10.10.1.0/24 to any port 22 proto tcp comment 'SSH VPN'`. Diagnóstico: `timeout` indica descarte (UFW/MikroTik), `refused` indica porta sem serviço.

### Regras de UFW que não fazem nada

- Traps SNMP são **UDP** 162. Uma regra `162/tcp` é inútil.
- Uma regra genérica, como `10051` ou `162` sem origem e sem `proto`, libera para todo mundo e torna inúteis as regras restritas por origem. Revise com `sudo ufw status numbered` e apague com `sudo ufw delete <n>`.
- `default deny outgoing` quebra o proxy (saída 10051), o apt, o NTP e o DNS. Mantenha `default allow outgoing`.

## 7. Versões e upgrade

- **Server 8.0 com proxy 7.0:** o proxy continua enviando dados, mas **não recebe mudanças de configuração**. Atualize os proxies logo depois do server ([[11-operacao-manutencao|11]]).
- **Agents** antigos funcionam com server ou proxy mais novos. Atualize quando for conveniente.
- Antes de subir de versão principal, confira na página de requisitos as faixas de PostgreSQL e TimescaleDB suportadas.

## 8. Modelo para registrar um erro novo

Copie no fim da seção do componente:

```markdown
### <mensagem exata ou sintoma curto>

**Onde aparece:** <log / journalctl / frontend>
**Causa:** <o que realmente estava errado>
**Correção:**
<comandos>
**Data / cliente:** <AAAA-MM-DD, PRX-...>
```

> [!tip] Dica
> Nunca cole senha, PSK ou token de API aqui. Use `<SENHA>`, `<PSK>`.

---

[[15-bancos-de-dados|← Módulo 15]] · [[Início|🏠 Início]]
