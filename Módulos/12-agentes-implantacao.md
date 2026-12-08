---
modulo: 12
titulo: "Agentes: cenários, distribuições e implantação em massa"
status: a-fazer
tempo_estimado: 60
nivel: intermediário
pre_requisitos: ["[[05-zabbix-agent2]]", "[[06-zabbix-proxy-clientes]]"]
tags: [zabbix, curso/modulo, tema/agent]
aliases: ["Módulo 12", "Agentes: cenários, distribuições e implantação em massa"]
---
# 12 — Agentes: cenários, distribuições e implantação em massa

> [!info] Módulo 12 · ⏱ ~60 min · Nível intermediário
> **Pré-requisitos:** [[05-zabbix-agent2]], [[06-zabbix-proxy-clientes]]
> **Progresso:** altere `status` nas propriedades (a-fazer → em-andamento → concluido). Painel: [[Progresso.base|📊 Progresso]]

Complementa o [[05-zabbix-agent2|módulo 05]] (instalação básica). Aqui: para onde cada agent aponta, ativo × passivo na prática, outras distribuições, o agent do próprio server, plugins, `UserParameter`, comandos remotos e atualização.

## 1. Agent ou Agent 2?

| | Zabbix agent (clássico) | **Zabbix Agent 2** |
|---|---|---|
| Linguagem | C | Go |
| Plugins (PostgreSQL, MySQL, MSSQL, MongoDB, Docker…) | Não | **Sim** |
| Checks ativos | Sequenciais | Concorrentes (não trava se um item demora) |
| Sistemas antigos (Windows 2008, CentOS 6, arquiteturas raras) | **Sim** | Limitado |

Padrão do curso: **Agent 2**. Use o clássico só onde o Agent 2 não existe. Os dois usam as mesmas portas e os mesmos templates `... by Zabbix agent` / `... by Zabbix agent active`. **Nunca instale os dois no mesmo host** — disputam a porta 10050.

## 2. Para onde o agent aponta

| Onde está o host | `Server=` (passivo) | `ServerActive=` (ativo) | *Monitorado por* no frontend |
|---|---|---|---|
| O próprio server Zabbix | `127.0.0.1` | `127.0.0.1` | Server |
| LAN da empresa (mesma rede do server) | IP do server, ex.: `192.168.10.10` | `192.168.10.10` | Server |
| Cliente com 1 proxy | IP **LAN** do proxy, ex.: `10.20.0.5` | `10.20.0.5` | Proxy `PRX-CLIENTEA` |
| Cliente com 2 proxies (Proxy Group) | `10.20.0.5,10.20.0.6` | `10.20.0.5;10.20.0.6` | Grupo de proxies `PG-CLIENTEA` |
| O host do próprio proxy | `127.0.0.1` | `127.0.0.1` | Proxy `PRX-CLIENTEA` |

> [!warning] Atenção
> Agent de cliente **nunca** aponta para o server da empresa pela internet. Todo o tráfego do cliente sai pelo proxy (porta 10051, PSK). O `Monitorado por` no frontend tem de bater com o `Server=`/`ServerActive=` do agent — senão aparece `host not found` ou `connection rejected`.

## 3. Passivo × ativo na prática

| | Passivo | Ativo |
|---|---|---|
| Quem abre a conexão | Proxy/server → agent, TCP **10050** | Agent → proxy/server, TCP **10051** |
| Templates | `Windows by Zabbix agent`, `Linux by Zabbix agent` | `... by Zabbix agent active` |
| Interface Agent no host | **Obrigatória** (IP + 10050) | Não precisa |
| Firewall do host | Liberar 10050 de entrada vindo do proxy | Nada de entrada |
| Logs (`log[]`, `eventlog[]`) | Não funciona | **Só funciona no ativo** |
| `zabbix_get` e "Executar agora" | Funciona | Não funciona (item ativo) |

Recomendação para clientes: **templates ativos** + `Server=` preenchido mesmo assim (permite `zabbix_get` para diagnóstico).

Desde o 6.4 o agent ativo envia **heartbeat** (`HeartbeatFrequency=60`, padrão). É isso que deixa o ícone **ZBX** verde/vermelho para hosts só com checks ativos. Se o ícone fica cinza num host ativo, o agent nunca falou com o proxy: confira `Hostname`, `ServerActive` e o firewall do proxy na 10051.

## 4. Outras distribuições

O pacote do repositório Zabbix 7.0 é igual em todas; muda só o repositório.

> [!tip] Dica
> URL deu 404? Copie a correta em https://www.zabbix.com/download → 7.0 LTS → sua distro → *Agent 2*.

**Debian 12**

```bash
wget https://repo.zabbix.com/zabbix/7.0/debian/pool/main/z/zabbix-release/zabbix-release_latest_7.0+debian12_all.deb
sudo dpkg -i zabbix-release_latest_7.0+debian12_all.deb
sudo apt update && sudo apt install -y zabbix-agent2
```

**Ubuntu 22.04**: igual ao [[05-zabbix-agent2|módulo 05]], trocando `ubuntu24.04` por `ubuntu22.04`.

**RHEL / Rocky / AlmaLinux 9** (para 8 troque `9`/`el9` por `8`/`el8`):

```bash
# Se o EPEL estiver ativo, impeça que ele forneça pacotes zabbix (versão errada)
sudo sed -i '/^\[epel\]/a excludepkgs=zabbix*' /etc/yum.repos.d/epel.repo 2>/dev/null

sudo rpm -Uvh https://repo.zabbix.com/zabbix/7.0/rhel/9/x86_64/zabbix-release-latest-7.0.el9.noarch.rpm
sudo dnf clean all
sudo dnf install -y zabbix-agent2
```

Configuração: mesmo `sed` do módulo 05. Firewall (firewalld):

```bash
sudo firewall-cmd --permanent --add-rich-rule='rule family="ipv4" source address="10.20.0.5/32" port port="10050" protocol="tcp" accept'
sudo firewall-cmd --reload
sudo systemctl enable --now zabbix-agent2
```

SELinux bloqueando algo (comum com `UserParameter` que chama scripts): `sudo ausearch -m avc -ts recent | grep zabbix`.

## 5. Agent do próprio server Zabbix

O host padrão **Zabbix server** consulta um agent em `127.0.0.1:10050`. Sem agent instalado e rodando no server, aparece no log:
`Zabbix agent item "system.cpu.util[,steal]" on host "Zabbix server" failed: first network error`.

```bash
sudo apt install -y zabbix-agent2
sudo sed -i \
  -e 's/^Server=.*/Server=127.0.0.1/' \
  -e 's/^ServerActive=.*/ServerActive=127.0.0.1/' \
  -e 's/^Hostname=.*/Hostname=Zabbix server/' \
  /etc/zabbix/zabbix_agent2.conf
sudo systemctl enable --now zabbix-agent2
sudo systemctl restart zabbix-agent2
zabbix_get -s 127.0.0.1 -k agent.ping        # 1  (apt install zabbix-get)
```

No frontend, o host **Zabbix server** já vem com interface Agent `127.0.0.1:10050`. O `Hostname` precisa ser exatamente `Zabbix server` (com espaço), igual ao nome do host.

## 6. Windows: parâmetros do MSI e GPO

Propriedades do MSI mais usadas (`msiexec /i ... /qn PROPRIEDADE=valor`):

| Propriedade | Exemplo |
|---|---|
| `SERVER` | `10.20.0.5` |
| `SERVERACTIVE` | `10.20.0.5` |
| `HOSTNAME` | `CLIENTEA-SRVAD01` |
| `TLSCONNECT` / `TLSACCEPT` | `psk` |
| `TLSPSKIDENTITY` / `TLSPSKVALUE` | identidade / chave hex |
| `ENABLEPATH` | `1` (coloca o binário no PATH) |
| `INSTALLFOLDER` | padrão `C:\Program Files\Zabbix Agent 2\` |

### GPO de inicialização (domínio AD do cliente)

1. Copie `install-agent2-windows.ps1` e o `.msi` para `\\<dominio>\NETLOGON\zabbix\`.
2. **Gerenciamento de Política de Grupo** → nova GPO `Zabbix Agent 2` vinculada à OU dos servidores.
3. *Configuração do Computador → Políticas → Configurações do Windows → Scripts → Inicialização* → aba **Scripts do PowerShell** → adicionar o `.ps1` com parâmetros `-ProxyIp 10.20.0.5 -Cliente CLIENTEA`.
4. Teste numa máquina: `gpupdate /force` e reinicie. Confira `Get-Service "Zabbix Agent 2"`.

> [!tip] Dica
> Script de inicialização roda como **SYSTEM** — o compartilhamento precisa de leitura para *Computadores do Domínio*. Se o cliente usa RMM, prefira o RMM: dá retorno de sucesso/erro por máquina.

## 7. Plugins do Agent 2

Linux — alguns plugins são pacotes separados:

```bash
sudo apt install -y zabbix-agent2-plugin-postgresql   # PostgreSQL
sudo apt install -y zabbix-agent2-plugin-mssql        # SQL Server
sudo apt install -y zabbix-agent2-plugin-mongodb      # MongoDB
sudo systemctl restart zabbix-agent2
```

MySQL, Redis, Docker, Memcached, Oracle e outros já vêm embutidos. Windows: plugins carregáveis (MSSQL, PostgreSQL, MongoDB) vêm em MSI separado na mesma página de download do agent.

Credenciais ficam em **macros do host** (ex.: `{$PG.PASSWORD}` do tipo *Texto secreto*), não no arquivo do agent. Usuário de banco de monitoramento: somente leitura.

## 8. Itens próprios com `UserParameter`

Arquivo em `zabbix_agent2.d/` (Linux: `/etc/zabbix/zabbix_agent2.d/`, Windows: `C:\Program Files\Zabbix Agent 2\zabbix_agent2.d\`).

Linux — `/etc/zabbix/zabbix_agent2.d/custom.conf`:

```
# Quantidade de atualizações pendentes
UserParameter=custom.apt.updates,apt-get -s upgrade 2>/dev/null | grep -c '^Inst'
# Idade em horas do último arquivo de backup (parâmetro = pasta)
UserParameter=custom.backup.age[*],f=$(find "$1" -type f -printf '%T@\n' 2>/dev/null | sort -n | tail -1 | cut -d. -f1); echo $(( ($(date +%s) - ${f:-0}) / 3600 ))
```

Windows — `custom.conf`:

```
UserParameter=custom.win.updates,powershell -NoProfile -Command "(New-Object -ComObject Microsoft.Update.Session).CreateUpdateSearcher().Search('IsInstalled=0').Updates.Count"
```

Teste antes de criar o item:

```bash
sudo systemctl restart zabbix-agent2
zabbix_agent2 -t custom.apt.updates
zabbix_agent2 -t 'custom.backup.age[/srv/backup]'
```

No frontend: item tipo *Zabbix agent (ativo)*, chave `custom.apt.updates`. Comandos lentos (busca de updates no Windows): no 7.0 o **timeout é por item** — aumente no próprio item (até 10 min) em vez de mexer no `Timeout` global.

> [!warning] Atenção
> `[*]` passa parâmetros do frontend para o shell. Não permita caracteres especiais (`UnsafeUserParameters=0`, padrão) e nunca rode o agent como root.

## 9. Comandos remotos (`system.run`)

Desativados por padrão no 7.0. Para habilitar num host específico (ex.: reiniciar serviço automaticamente por ação):

```
AllowKey=system.run[systemctl restart nginx]
DenyKey=system.run[*]
```

Libere **só o comando exato**. Em clientes, mantenha desligado por padrão: um usuário com permissão de escrita no Zabbix passaria a executar comandos nos servidores do cliente.

## 10. Atualização dos agents

- Server 7.0 aceita agents mais antigos (5.x, 6.x). Não há pressa em atualizar todos após upgrade do server.
- Agent **mais novo** que o proxy/server: evite.
- Linux: `sudo apt install --only-upgrade zabbix-agent2` (ou `dnf upgrade zabbix-agent2`). A configuração em `zabbix_agent2.d/` é preservada.
- Windows: rode o `install-agent2-windows.ps1` com a nova `$Ver`. Antes, guarde uma cópia do `zabbix_agent2.conf`.

Versões em uso: **Relatórios → Informações do sistema** não lista agents; use o item `agent.version` (já presente nos templates) em **Monitoramento → Últimos dados**, filtro `version`.

## 11. Troubleshooting

| Sintoma | Causa | Correção |
|---|---|---|
| Ícone ZBX cinza, host só ativo | Agent nunca conectou | `Hostname` igual ao frontend; `ServerActive` = proxy; firewall do proxy 10051 |
| `host [X] not found` no log do proxy | Host não criado, ou criado com *Monitorado por* outro proxy/server | Crie o host ou ajuste *Monitorado por* ([[14-cadastro-hosts\|módulo 14]]) |
| `connection from "IP" rejected, allowed hosts: ...` (log do agent) | IP de quem consulta fora do `Server=` | Inclua o IP do proxy em `Server=` |
| `first network error, wait for 15 seconds` (log do server/proxy) | 10050 fechada ou agent parado | `zabbix_get` do proxy; firewall do host |
| `Unsupported item key` | Chave errada ou plugin ausente | `zabbix_agent2 -t <chave>` no host |
| `Timeout while executing a shell script` | `UserParameter` lento | Aumente o timeout **do item** |
| Dois agents no mesmo host | Agent clássico + Agent 2 | Remova um; só um escuta a 10050 |

## Checklist de validação

- [ ] Host "Zabbix server" com ZBX verde (agent do próprio server instalado)
- [ ] Um host Linux de outra distribuição (Debian/RHEL) com dados
- [ ] GPO ou RMM testado numa máquina Windows do cliente
- [ ] Um `UserParameter` próprio testado com `zabbix_agent2 -t` e coletando no frontend
- [ ] `system.run` desligado em todos os agents de clientes (padrão)

---

[[11-operacao-manutencao|← Módulo 11]] · [[Início|🏠 Início]] · [[13-snmp|Módulo 13 →]]
