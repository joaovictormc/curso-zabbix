---
modulo: 4
titulo: "DNS HostGator + NPM + NAT"
status: a-fazer
tempo_estimado: 60
nivel: intermediário
pre_requisitos: ["[[02-zabbix-server-postgresql]]"]
tags: [zabbix, curso/modulo, tema/rede, tema/npm]
aliases: ["Módulo 04", "DNS HostGator + NPM + NAT"]
---
# 04 — DNS na HostGator + Nginx Proxy Manager + NAT

> [!info] Módulo 04 · ⏱ ~60 min · Nível intermediário
> **Pré-requisitos:** [[02-zabbix-server-postgresql]]
> **Progresso:** altere `status` nas propriedades (a-fazer → em-andamento → concluido). Painel: [[Progresso.base|📊 Progresso]]

Objetivo: `https://zabbix.empresa.com.br` publicado via NPM com certificado Let's Encrypt, e porta 10051 aberta para os proxies dos clientes.

```
Navegador ──443──▶ NAT ──▶ NPM (docker :443) ──http──▶ Apache 192.168.10.10:8080 ──▶ /usr/share/zabbix
Proxy cliente ──10051──▶ NAT ──▶ zabbix_server 192.168.10.10:10051   (não passa pelo NPM)
```

## 1. DNS na HostGator (cPanel)

Pré-requisito: o domínio usa os nameservers da HostGator (`ns*.hostgator.com.br`). Se o DNS estiver em outro lugar (Registro.br, Cloudflare), crie os registros lá — a lógica é a mesma.

cPanel → **Domínios → Zone Editor (Editor de Zona)** → no domínio `empresa.com.br` → **+ A Record**:

| Nome | Tipo | TTL | Endereço |
|---|---|---|---|
| `zabbix.empresa.com.br` | A | 3600 | `203.0.113.10` |
| `grafana.empresa.com.br` | A | 3600 | `203.0.113.10` |

> [!tip] Dica
> **Não** crie "Subdomínio" pelo menu *Domínios → Subdomínios* — isso cria pasta/site hospedado na HostGator e aponta o A para o servidor da HostGator. Queremos só o registro DNS.

Valide (de qualquer máquina):

```bash
dig +short zabbix.empresa.com.br @8.8.8.8
dig +short grafana.empresa.com.br @1.1.1.1
```

PowerShell: `Resolve-DnsName zabbix.empresa.com.br -Server 8.8.8.8`

Esperado: `203.0.113.10`. Propagação: minutos a poucas horas.

## 2. NAT no firewall/roteador da empresa

| Porta externa | Protocolo | Destino interno | Uso |
|---|---|---|---|
| 80 | TCP | 192.168.10.10:80 | NPM — validação Let's Encrypt + redireciona p/ HTTPS |
| 443 | TCP | 192.168.10.10:443 | NPM — HTTPS |
| 10051 | TCP | 192.168.10.10:10051 | Zabbix Server ← proxies dos clientes |

**Nunca** encaminhe 81 (painel NPM), 8080 (Apache), 5432 (PostgreSQL) ou 22.

Se o firewall permitir, restrinja 10051 por origem aos IPs públicos dos clientes (alias/lista "ZABBIX_CLIENTES").

> [!info] O NAT é só na empresa
> O proxy é **ativo**: é ele que abre a conexão, de dentro do cliente para a empresa. Por isso o encaminhamento da 10051 existe **somente no roteador da empresa** (onde está o server). No cliente basta liberar a saída TCP 10051, ou a porta externa escolhida.

### Exemplo MikroTik (com porta externa trocada)

```
# veja como está a regra da 443 do NPM e copie o padrão (interface WAN, destino)
/ip firewall nat print where dst-port~"443"

# 20051 de fora -> 10051 no server
/ip firewall nat add chain=dstnat action=dst-nat to-addresses=192.168.10.10 to-ports=10051 \
  protocol=tcp in-interface=<WAN> dst-port=20051 comment="ZABBIX - proxies"

# o contador tem que subir a cada tentativa do proxy
/ip firewall nat print stats where comment~"ZABBIX"

# depois que funcionar: só IPs fixos dos clientes
/ip firewall address-list add list=zbx-proxies address=<IP_PUBLICO_CLIENTE> comment="PRX-CLIENTEA"
/ip firewall nat set [find comment="ZABBIX - proxies"] src-address-list=zbx-proxies
```

Com porta trocada, os proxies usam `Server=zabbix.empresa.com.br:20051` ([[06-zabbix-proxy-clientes#4. `zabbix_proxy.conf`|módulo 06]]). Mantendo a 10051, basta `dst-port=10051`.

> [!tip] Testar se o pacote chega ao server
> No server, capture na placa de rede, e não em `any`: em `any` aparece só o tráfego local do agent e do frontend.
> `ip -br a` para ver o nome da placa, depois `sudo tcpdump -ni ens18 tcp port 10051`.
> **Nada aparece** = o NAT não existe ou aponta para o IP errado. **SYN chega e o server responde RST** = UFW ou `zabbix-server` parado. **SYN-ACK** = rede OK.

### Acesso de dentro da LAN da empresa (hairpin NAT)

Na LAN, `zabbix.empresa.com.br` resolve para o IP público. Se o roteador não suportar NAT loopback, a página não abre internamente. Soluções:

- Ative "NAT reflection / hairpin / loopback" no firewall (pfSense, OPNsense, MikroTik suportam); **ou**
- DNS local (AD, Pi-hole, roteador) com registro `zabbix.empresa.com.br → 192.168.10.10`.

## 3. Rede Docker compartilhada

NPM e Grafana ficam na mesma rede `proxy`, permitindo o NPM alcançar o Grafana pelo nome do container.

```bash
docker network create proxy
docker network inspect proxy -f '{{range .IPAM.Config}}{{.Subnet}}{{end}}'
```

Anote a subnet (ex.: `172.18.0.0/16`). Precisa estar coberta pela regra UFW `172.16.0.0/12 → 8080` ([[01-linux-base|módulo 01]]) e pelo `RemoteIPInternalProxy` do vhost Apache ([[02-zabbix-server-postgresql|módulo 02]]). Se o Docker atribuiu outra faixa, ajuste os dois.

## 4. Compose do NPM — ajustes recomendados

Compare com o seu `docker-compose.yml` atual (referência em `arquivos/npm/docker-compose.yml`):

```yaml
services:
  npm:
    image: jc21/nginx-proxy-manager:latest   # após validar, fixe a versão (ex.: :2.12.x)
    container_name: npm
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
      - "192.168.10.10:81:81"     # painel admin SOMENTE na LAN
    volumes:
      - ./data:/data
      - ./letsencrypt:/etc/letsencrypt
    networks:
      - proxy

networks:
  proxy:
    external: true
```

Pontos-chave:
- `192.168.10.10:81:81` → painel não fica acessível pelo IP público, mesmo com o Docker ignorando o UFW.
- Rede `proxy` externa → compartilhada com o Grafana ([[10-grafana-docker|módulo 10]]).
- Não publique 10051 no NPM: conflitaria com o `zabbix_server` no mesmo host.

```bash
cd /opt/npm          # pasta do seu compose
docker compose up -d
docker compose ps
```

## 5. Proxy Host do Zabbix no NPM

Painel `http://192.168.10.10:81` → **Hosts → Proxy Hosts → Add Proxy Host**.

### Aba Details

| Campo | Valor |
|---|---|
| Domain Names | `zabbix.empresa.com.br` |
| Scheme | `http` |
| Forward Hostname / IP | `192.168.10.10` |
| Forward Port | `8080` |
| Cache Assets | ❌ |
| Block Common Exploits | ✅ |
| Websockets Support | ❌ (não usado pelo Zabbix) |
| Access List | Publicly Accessible (ou lista restrita, ver item 7) |

### Aba SSL

| Campo | Valor |
|---|---|
| SSL Certificate | Request a new SSL Certificate |
| Force SSL | ✅ |
| HTTP/2 Support | ✅ |
| HSTS Enabled | ✅ |
| Email | seu e-mail |
| I Agree (Let's Encrypt ToS) | ✅ |

### Aba Advanced (Custom Nginx Configuration)

```nginx
client_max_body_size 32M;     # importação de templates/imagens
proxy_read_timeout 300s;      # relatórios e telas pesadas
proxy_send_timeout 300s;
```

O NPM já envia `X-Forwarded-Proto`, `X-Forwarded-For` e `X-Real-IP` — o vhost Apache usa esses cabeçalhos.

Salve. Erro na emissão do certificado = porta 80 não chega ao NPM ou DNS ainda não propagou. Teste: `curl -I http://zabbix.empresa.com.br` de fora (rede 4G).

## 6. Teste ponta a ponta

De uma rede externa (celular em 4G):

```bash
curl -sI https://zabbix.empresa.com.br | head -n 5
```

Esperado: `HTTP/2 200` e página de login no navegador com cadeado válido.

No servidor, confira o IP real nos logs:

```bash
sudo tail -n 5 /var/log/apache2/zabbix-access.log
```

Esperado: IP público do celular, **não** `172.18.x.x`.

Porta 10051 (de uma máquina externa ou de um cliente):

```bash
nc -zv zabbix.empresa.com.br 10051
```

PowerShell: `Test-NetConnection zabbix.empresa.com.br -Port 10051`

## 7. Endurecimento do acesso web

O frontend fica exposto na internet. Camadas recomendadas:

1. **MFA no Zabbix 7.0** — **Usuários → Autenticação → aba Configurações de MFA** → ✅ Habilitar → adicionar método **TOTP** (Google Authenticator, Microsoft Authenticator, Authy). Depois, em **Usuários → Grupos de usuários**, defina *Autenticação multifator* = `Padrão` para os grupos de administradores e técnicos.
2. **Bloqueio de força bruta** — **Administração → Geral → Outros**: tentativas de login `5`, intervalo de bloqueio `5m`.
3. **Access List no NPM** (opcional) — se só sua equipe acessa: **Access Lists → Add** → aba *Access* → `allow <IP público empresa>`, `allow <IPs técnicos>`, `deny all`. Associe ao Proxy Host. Clientes que acessam dashboards entram pelo Grafana ([[10-grafana-docker|módulo 10]]).
4. Senhas fortes e conta `Admin` desativada ([[02-zabbix-server-postgresql|módulo 02]]).

## Checklist de validação

- [ ] `dig` retorna o IP público para `zabbix.` e `grafana.`
- [ ] Painel NPM acessível só por `192.168.10.10:81` (não pelo IP público)
- [ ] `https://zabbix.empresa.com.br` abre com certificado válido, HTTP redireciona para HTTPS
- [ ] Log do Apache mostra IP real do visitante
- [ ] `Test-NetConnection zabbix.empresa.com.br -Port 10051` → `TcpTestSucceeded : True`
- [ ] MFA ativo para administradores

---

[[03-zabbix-server-mysql|← Módulo 03]] · [[Início|🏠 Início]] · [[05-zabbix-agent2|Módulo 05 →]]
