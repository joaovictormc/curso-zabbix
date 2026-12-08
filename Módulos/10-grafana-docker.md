---
modulo: 10
titulo: "Grafana em Docker atrás do NPM"
status: a-fazer
tempo_estimado: 90
nivel: intermediário
pre_requisitos: ["[[04-dns-npm-apache]]", "[[07-organizacao-multicliente]]"]
tags: [zabbix, curso/modulo, tema/grafana, tema/docker]
aliases: ["Módulo 10", "Grafana em Docker atrás do NPM"]
---
# 10 — Grafana em Docker atrás do NPM

> [!info] Módulo 10 · ⏱ ~90 min · Nível intermediário
> **Pré-requisitos:** [[04-dns-npm-apache]], [[07-organizacao-multicliente]]
> **Progresso:** altere `status` nas propriedades (a-fazer → em-andamento → concluido). Painel: [[Progresso.base|📊 Progresso]]

Resultado: `https://grafana.empresa.com.br` com plugin Zabbix, dados via API token, uma **organização por cliente** (isolamento real).

```
Navegador ─443─▶ NPM ──(rede docker "proxy")──▶ grafana:3000
                                                   │ API (token)
                                                   ▼
                                  http://192.168.10.10:8080/api_jsonrpc.php
```

## 1. Arquivos

Na pasta `/opt/grafana` (modelos em `arquivos/grafana/`):

`.env`

```ini
GRAFANA_VERSION=12.0.2
GRAFANA_FQDN=grafana.empresa.com.br
GRAFANA_ADMIN_USER=admin
GRAFANA_ADMIN_PASSWORD=troque-esta-senha-longa
```

> [!tip] Dica
> Versão: use a última estável 12.x e confira compatibilidade do plugin em grafana.com/grafana/plugins/alexanderzobnin-zabbix-app. Fixe a versão — nunca `latest` em produção.

`docker-compose.yml`

```yaml
services:
  grafana:
    image: grafana/grafana:${GRAFANA_VERSION}
    container_name: grafana
    restart: unless-stopped
    environment:
      GF_SERVER_ROOT_URL: https://${GRAFANA_FQDN}
      GF_SERVER_DOMAIN: ${GRAFANA_FQDN}
      GF_SECURITY_ADMIN_USER: ${GRAFANA_ADMIN_USER}
      GF_SECURITY_ADMIN_PASSWORD: ${GRAFANA_ADMIN_PASSWORD}
      GF_SECURITY_COOKIE_SECURE: "true"
      GF_USERS_ALLOW_SIGN_UP: "false"
      GF_USERS_DEFAULT_LANGUAGE: pt-BR
      GF_AUTH_ANONYMOUS_ENABLED: "false"
      GF_DATE_FORMATS_DEFAULT_TIMEZONE: America/Sao_Paulo
      GF_PLUGINS_PREINSTALL: alexanderzobnin-zabbix-app
      TZ: America/Sao_Paulo
    volumes:
      - grafana-data:/var/lib/grafana
    networks:
      - proxy
    # sem "ports:" — só o NPM acessa, pela rede docker

volumes:
  grafana-data:

networks:
  proxy:
    external: true
```

```bash
sudo mkdir -p /opt/grafana && cd /opt/grafana
# crie .env e docker-compose.yml
sudo chmod 600 .env
docker compose up -d
docker compose logs -f grafana    # aguarde "HTTP Server Listen"
```

Plugin instalado?

```bash
docker compose exec grafana grafana cli plugins ls
```

Se não aparecer `alexanderzobnin-zabbix-app`:

```bash
docker compose exec grafana grafana cli plugins install alexanderzobnin-zabbix-app
docker compose restart grafana
```

## 2. Proxy Host no NPM

**Hosts → Proxy Hosts → Add**

| Campo | Valor |
|---|---|
| Domain Names | `grafana.empresa.com.br` |
| Scheme | `http` |
| Forward Hostname / IP | `grafana` (nome do container) |
| Forward Port | `3000` |
| Block Common Exploits | ✅ |
| **Websockets Support** | ✅ (Grafana Live) |
| SSL | Request new certificate, Force SSL, HTTP/2, HSTS |

Teste: `https://grafana.empresa.com.br` → login `admin` + senha do `.env`. Troque a senha no primeiro acesso.

## 3. Lado Zabbix: usuário de API somente leitura

Uma conta por cliente garante que a organização do cliente no Grafana **só enxerga os hosts dele**.

1. **Usuários → Papéis de usuário** → `Grafana API` (tipo *User*): desmarque todo acesso à interface; *Acesso à API* ✅; *Métodos da API* → modo **Permitir lista** → `*.get`, `apiinfo.version`.
2. **Usuários → Grupos de usuários** → `GRAFANA - CLIENTEA`: *Acesso ao frontend* = Desabilitado; permissão **Leitura** em `Clientes/CLIENTEA`.
3. **Usuários → Usuários** → `grafana-clientea`, papel `Grafana API`, grupo `GRAFANA - CLIENTEA`.
4. **Usuários → Tokens de API → Criar**: usuário `grafana-clientea`, descrição `Grafana org CLIENTEA`, expiração 1 ano. Copie o token (mostrado uma vez).

Para a visão da sua equipe (todos os clientes): `grafana-empresa` com leitura em `Clientes` + subgrupos e `Proxies`.

## 4. Lado Grafana: organização por cliente

Grafana OSS não restringe datasource por usuário — o isolamento é por **organização**.

1. **Administração → Geral → Organizações → Nova organização**: `CLIENTEA`.
2. Troque para a org `CLIENTEA` (menu do perfil → *Switch organization*).
3. **Administração → Plugins e dados → Plugins → Zabbix → Habilitar** (o app precisa ser habilitado em cada org).
4. **Conexões → Fontes de dados → Adicionar → Zabbix**:

| Campo | Valor |
|---|---|
| Nome | `Zabbix CLIENTEA` |
| URL | `http://192.168.10.10:8080/api_jsonrpc.php` (interno, evita hairpin NAT) |
| Auth type | **API token** |
| API token | token do `grafana-clientea` |
| Trends | ✅ Habilitado, *After* `7d`, *Range* `4d` |
| Cache TTL | `1h` |
| Timeout | `30` |

*Save & test* → "Zabbix API version: 7.0.x".

> [!tip] Dica
> O IP `192.168.10.10:8080` é alcançável do container porque a regra UFW libera `172.16.0.0/12 → 8080` ([[01-linux-base|módulo 01]]).

5. Aba **Dashboards** da fonte de dados → importe *Zabbix System Status* e *Zabbix Server Dashboard* como ponto de partida.

### 4.1 Um Zabbix, várias organizações

A fonte de dados é **por organização**: não existe uma fonte compartilhada entre orgs. Cada org recebe a **sua própria** fonte, todas apontando para o **mesmo server** (mesma URL), mas cada uma com o **token do cliente dela**. Quem limita o que cada org enxerga é o token (§3), não a URL.

```
                      ┌─ Org TESTI    → fonte "Zabbix TESTI"    → token grafana-testi    ─┐
Zabbix server (1) ◀───┼─ Org PACIFICO → fonte "Zabbix PACIFICO" → token grafana-pacifico ─┼── mesma URL
                      └─ Main Org.    → fonte "Zabbix EMPRESA"  → token grafana-empresa  ─┘   :8080/api_jsonrpc.php
```

**Antes, decida se precisa de várias orgs:**

| Quem vai abrir o Grafana | Modelo | Fontes de dados |
|---|---|---|
| Só a sua equipe | **Uma org só**, uma pasta por cliente; variável `group` filtrando o cliente | 1 (token `grafana-empresa`) |
| O cliente também (login próprio) | **Uma org por cliente** + a `Main Org.` para a equipe | 1 por org |

O Grafana OSS **não isola** fonte de dados por pasta ou por usuário. Se o cliente vai logar, a org separada é obrigatória.

**Manual** (poucos clientes): repita o §4 em cada org: trocar de org → habilitar o plugin → criar a fonte com o token do cliente. Os dashboards vêm por importação do JSON (§7.3).

**Automático** (provisionamento — recomendado a partir de 3 clientes):

1. Crie as orgs (uma vez). Pela interface, ou pela API do Grafana no próprio servidor:

   ```bash
   cd /opt/grafana && set -a && . ./.env && set +a
   curl -s -u "$GRAFANA_ADMIN_USER:$GRAFANA_ADMIN_PASSWORD" -H 'Content-Type: application/json' \
     -X POST http://127.0.0.1:3000/api/orgs -d '{"name":"CLIENTEA"}'; echo     # devolve o orgId
   curl -s -u "$GRAFANA_ADMIN_USER:$GRAFANA_ADMIN_PASSWORD" http://127.0.0.1:3000/api/orgs; echo   # lista id e nome
   ```

   Use a porta publicada no host (ex.: `127.0.0.1:3055`) ou rode o `curl` de dentro da rede Docker.

2. Tokens no `.env` (já é `chmod 600` e já entra no container pelo `env_file`):

   ```ini
   ZBX_API_URL=http://192.168.10.10:8080/api_jsonrpc.php
   ZBX_TOKEN_EMPRESA=...
   ZBX_TOKEN_CLIENTEA=...
   ```

3. `provisioning/plugins/zabbix.yaml` — habilita o app em cada org:

   ```yaml
   apiVersion: 1
   apps:
     - type: alexanderzobnin-zabbix-app
       org_id: 1          # Main Org.
     - type: alexanderzobnin-zabbix-app
       org_id: 2          # CLIENTEA
   ```

4. `provisioning/datasources/zabbix.yaml` — uma fonte por org:

   ```yaml
   apiVersion: 1
   datasources:
     - name: Zabbix EMPRESA
       uid: zbx-empresa
       orgId: 1
       type: alexanderzobnin-zabbix-datasource
       access: proxy
       url: $ZBX_API_URL
       editable: false
       jsonData: { authType: token, trends: true, trendsFrom: 7d, trendsRange: 4d, cacheTTL: 1h, timeout: 30 }
       secureJsonData: { apiToken: $ZBX_TOKEN_EMPRESA }

     - name: Zabbix CLIENTEA
       uid: zbx-clientea
       orgId: 2
       type: alexanderzobnin-zabbix-datasource
       access: proxy
       url: $ZBX_API_URL
       editable: false
       jsonData: { authType: token, trends: true, trendsFrom: 7d, trendsRange: 4d, cacheTTL: 1h, timeout: 30 }
       secureJsonData: { apiToken: $ZBX_TOKEN_CLIENTEA }
   ```

5. Monte a pasta no compose e recrie:

   ```yaml
       volumes:
         - grafana-data:/var/lib/grafana
         - ./provisioning:/etc/grafana/provisioning:ro
   ```

   ```bash
   docker compose up -d --force-recreate
   docker compose logs grafana | grep -iE 'provision|datasource' | tail
   ```

Cliente novo = criar a org, acrescentar o token no `.env` e um bloco em cada YAML, e `docker compose up -d --force-recreate`. As fontes provisionadas aparecem com cadeado (não editáveis pela interface) — mude sempre no YAML. Token vencido (expiração de 1 ano): troque só no `.env`.

> [!warning] Segredos
> Os tokens ficam **só** no `.env` do servidor. Não coloque tokens nos YAML, nas notas do Obsidian nem no JSON dos dashboards.

## 5. Dashboards: conceitos e editor de consultas do Zabbix

### 5.1 Vocabulário

| Termo | O que é |
|---|---|
| **Dashboard** | A tela. Fica numa **pasta** (uma por cliente ou por assunto) e tem intervalo de tempo e atualização próprios |
| **Painel** (*panel*) | Um quadro do dashboard: gráfico, número, tabela, lista de problemas |
| **Visualização** | O tipo do painel: *Time series*, *Stat*, *Gauge*, *Bar gauge*, *Table*, *State timeline*, *Text*, *Zabbix Problems* |
| **Consulta** (*query*) | O que o painel busca no Zabbix: grupo + host + item |
| **Variável** | Lista suspensa no topo (`$group`, `$host`) que filtra todos os painéis de uma vez |
| **Função** | Tratamento feito pelo plugin antes de desenhar: renomear a série, agrupar, somar, top 10 |
| **Transformação** | Tratamento feito pelo Grafana depois da consulta: juntar consultas, virar tabela, organizar colunas |
| **Override** | Exceção visual para uma série específica (ex.: "enviado" para baixo do eixo) |
| **Linha** (*row*) | Divisória que agrupa e recolhe painéis; pode **repetir** para cada host |

### 5.2 Editor de consultas do plugin Zabbix

Ao editar um painel, a aba **Query** mostra:

| Campo | Uso |
|---|---|
| **Query type** | `Metrics` (valores numéricos, o mais usado), `Text` (itens texto: versão, SO), `Problems` (lista de problemas), `Triggers` (contagem por severidade), `Item Id`, `Services` (SLA) |
| **Group** | Grupo de hosts. Aceita a variável `$group` |
| **Host** | Host ou `$host` |
| **Item tag** | Filtro por tag do item (ex.: `component: cpu`). Substitui as *Applications*, que não existem mais no 7.0 |
| **Item** | Nome do item, exato ou regex |
| **Functions** | Tratamentos do plugin (abaixo) |
| **Options** | *Show disabled items*, *Use Zabbix value mapping* (mostra "Disponível" em vez de `1`), *Disable data alignment* |

**Regex entre barras.** Qualquer campo que começa e termina com `/` vira expressão regular:

| Filtro | Pega |
|---|---|
| `/.*/` | Tudo |
| `/CPU utilization/` | Itens que **contêm** o texto |
| `/^ICMP ping$/` | Exatamente "ICMP ping" (sem pegar *ICMP ping loss*) |
| `/FS \[.*\]: Space: Used, in %/` | Uso de todos os discos. Colchetes precisam de `\` |
| `/^(SRV-AD01\|SRV-ARQ01)$/` | Dois hosts específicos |

> [!important] Nomes de itens ficam em inglês
> O frontend em pt_BR traduz só a interface. Os **nomes dos itens** dos templates continuam em inglês (`CPU utilization`, `Memory utilization`, `FS [C:]: Space: Used, in %`). Para conferir o nome exato: Zabbix → **Monitoramento → Últimos dados** → filtre o host.

**Funções mais úteis** (botão **+ Function** na consulta):

| Grupo | Função | Exemplo de uso |
|---|---|---|
| Alias | `setAlias($__zbx_host_name)` | Série com o nome do host, em vez de "host: item" |
| Alias | `replaceAlias(/FS \[(.*)\]: .*/, $1)` | Deixa só a letra/ponto de montagem do disco |
| Filter | `top(10, avg)` | Os 10 maiores (ex.: CPU dos 10 hosts mais carregados) |
| Filter | `bottom(5, min)` | Os 5 menores (ex.: espaço livre) |
| Aggregate | `sumSeries()` | Soma tudo numa série (ex.: tráfego total do cliente) |
| Aggregate | `aggregateBy(1h, avg)` | Média de hora em hora de todas as séries juntas |
| Transform | `groupBy(5m, avg)` | Suaviza o gráfico em blocos de 5 min |
| Transform | `scale(8)` | Multiplica (ex.: bytes → bits) |
| Trends | `trendValue(max)` | Em períodos longos (trends), usa o máximo da hora em vez da média |
| Time | `timeShift(7d)` | Mesma série de 7 dias atrás, para comparar |

Variáveis de alias: `$__zbx_host_name` (nome visível), `$__zbx_host` (nome técnico), `$__zbx_item` (nome do item), `$__zbx_item_key` (chave).

> [!tip] Teste a consulta no Explore
> Menu **Explore** → fonte `Zabbix CLIENTEA` → monte a consulta e veja os dados antes de criar o painel. No painel, **Inspect → Query** mostra a requisição e a resposta da API.

## 6. Montar o dashboard do cliente, passo a passo

Exemplo: dashboard **"CLIENTEA — Visão geral"** com servidores Windows/Linux, um firewall MikroTik e switches.

### 6.1 Pasta e dashboard

1. Na org `CLIENTEA`: **Dashboards → Novo → Nova pasta** → `CLIENTEA`.
2. Dentro da pasta: **Novo → Novo dashboard** → ícone de engrenagem (**Configurações**):

   | Campo | Valor |
   |---|---|
   | Título | `CLIENTEA — Visão geral` |
   | Tags | `clientea`, `visao-geral` |
   | Fuso horário | `Navegador` (ou `America/Sao_Paulo`) |
   | Atualização automática | `1m` (o Zabbix coleta de minuto em minuto; menos que isso só gasta API) |
   | Intervalo padrão | `Últimas 24 horas` (ajuste no seletor de tempo antes de salvar) |

3. **Salvar** (`Ctrl+S`).

> [!note] Grafana 12 com o novo layout
> Se a edição abrir um painel lateral (layout novo do Grafana 12), os campos são os mesmos, só mudam de lugar. *Configurações*, *Variáveis* e *Adicionar → Visualização* ficam no painel lateral de edição.

### 6.2 Variáveis

**Configurações → Variáveis → Nova variável**, na ordem abaixo (cada uma depende da anterior):

| Nome | Tipo | Configuração | Opções |
|---|---|---|---|
| `ds` | **Data source** | Tipo `Zabbix` | — |
| `group` | **Query** | Fonte `${ds}` → Query type `Group` → Group `/Clientes\/CLIENTEA.*/` | Multi-valor, *Include All* |
| `host` | **Query** | Fonte `${ds}` → Query type `Host` → Group `$group` → Host `/.*/` | Multi-valor, *Include All* |
| `iface` | **Query** | Fonte `${ds}` → Query type `Item` → Group `$group`, Host `$host`, Item `/Interface .*: Bits received/` | **Regex** da variável: `/Interface (.*): Bits received/`; Multi-valor, *Include All* |

- A variável **`ds`** faz o dashboard funcionar em qualquer org: ao importar no cliente B, ela pega a fonte de dados de lá. Use `${ds}` como fonte em **todos** os painéis.
- A **Regex** da variável `iface` extrai só o nome da interface (`ether1`, `sfp-sfpplus1`) para a lista ficar legível.
- Rótulos amigáveis: campo *Label* → `Grupo`, `Host`, `Interface`.

### 6.3 Painéis da linha "Visão geral"

Adicione uma **linha** (*Adicionar → Linha*) chamada `Visão geral` e crie os painéis abaixo (*Adicionar → Visualização*).

**A) Problemas ativos** — visualização **Zabbix Problems**

- Query type `Problems` · Group `$group` · Host `$host`.
- Opções da consulta: *Minimum severity* `Average`; *Show problems* `Problems`; *Acknowledged* `all`; *Limit* `100`.
- Opções do painel: *Layout* `Table`; mostrar *Host*, *Severity*, *Age*, *Info*; *Font size* 100%; *Highlight new events* ✅.
- Largura total, altura ~8.

**B) Hosts disponíveis** — visualização **Stat**

- Query type `Metrics` · Group `$group` · Host `$host` · Item `/^Zabbix agent availability$/` (servidores) e uma segunda consulta com Item `/^ICMP ping$/` (equipamentos SNMP).
- Opções da consulta: *Use Zabbix value mapping* ✅.
- *Value mappings* do painel (caso o mapeamento não venha): `1` → `Online` (verde); `0` → `Offline` (vermelho); `2` → `Desconhecido` (cinza).
- *Text mode* `Value and name`; *Color mode* `Background`; *Calculation* `Last *`.
- Função `setAlias($__zbx_host_name)`. Um quadrado por host, verde ou vermelho: leitura imediata na TV.

**C) Contagem de problemas por severidade** — visualização **Stat**

- Query type `Triggers` · Group `$group` · Host `$host` · *Min severity* `Warning` · *Count* ✅.
- Ou uma consulta para cada severidade (`High`, `Average`, `Warning`) com cores fixas.
- *Thresholds*: base verde; `1` vermelho. Zero problemas = verde.

### 6.4 Linha "Servidores"

**D) CPU por host** — **Time series**

- Item `/CPU utilization/` · Função `setAlias($__zbx_host_name)`.
- *Unit* `Percent (0-100)`; *Min* `0`; *Max* `100`.
- *Thresholds* `80` amarelo, `90` vermelho; *Show thresholds* `As lines (dashed)`.
- *Legend*: `Table`, à direita, *Values* `Mean`, `Max`, `Last *`. Clique na coluna para ordenar.
- *Tooltip* `All` com ordenação decrescente.

**E) Memória por host** — igual ao D, com Item `/^Memory utilization$/`.

**F) Disco mais cheio** — **Bar gauge**

- Item `/FS \[.*\]: Space: Used, in %/`.
- Função `replaceAlias(/^(.*): FS \[(.*)\]: .*$/, $1 $2)` → "SRV-AD01 C:".
- *Calculation* `Last *`; *Unit* `Percent (0-100)`; *Min/Max* `0`/`100`.
- *Display mode* `Gradient`; *Orientation* `Horizontal`; *Thresholds* `80` amarelo, `90` vermelho.
- Muitos discos? Função `top(10, avg)` para mostrar só os 10 mais cheios.

**G) Top 10 CPU (todos os servidores)** — **Bar gauge**: Item `/CPU utilization/`, funções `top(10, avg)` + `setAlias($__zbx_host_name)`, *Calculation* `Mean`.

**H) Tabela resumo** — **Table**, uma linha por host:

1. Três consultas: `A` CPU (`/CPU utilization/`), `B` Memória (`/^Memory utilization$/`), `C` Uptime (`/^System uptime$/`). Todas com `setAlias($__zbx_host_name)`.
2. Aba **Transform**:
   - **Reduce** → *Mode* `Series to rows` → *Calculations* `Last *`. Cada consulta vira linhas "host | valor".
   - **Join by field** (ou *Merge*) para juntar CPU, memória e uptime pelo campo do host.
   - **Organize fields**: renomeie para `Host`, `CPU %`, `Memória %`, `Uptime`.
3. *Overrides*: coluna `CPU %` e `Memória %` → *Cell type* `Gauge` com thresholds 80/90; coluna `Uptime` → *Unit* `seconds (s)` (mostra "12 dias").

### 6.5 Linha "Rede"

**I) Tráfego por interface** — **Time series**

- Host do firewall (ou `$host`) · Item `/Interface ($iface): Bits (received|sent)/`.
- *Unit* `bits/sec (SI)`; *Fill opacity* `10`.
- **Override**: *Fields with name matching regex* `/.*sent.*/` → *Transform* `Negative Y`. O upload fica abaixo do eixo, o download acima.
- Função `replaceAlias(/Interface (.*): Bits (.*)/, $1 $2)`.

**J) Status das portas** — **State timeline**: Item `/Interface ($iface).*: Operational status/`, *Use Zabbix value mapping* ✅. Mostra faixas verdes/vermelhas de quando a porta caiu.

**K) Latência e perda** — **Time series**: Itens `/^ICMP response time$/` (unit `seconds`) e `/^ICMP loss$/` (unit `percent`, eixo à direita via override *Axis placement* `Right`).

### 6.6 Repetição por host

Para ter um "mini-dashboard" de cada servidor sem criar painéis um a um:

1. Crie uma linha `Host: $host`.
2. Nas opções da linha: **Repeat for** → `host`.
3. Dentro dela, painéis que usam `Host $host` (CPU, memória, disco, uptime).
4. Ao escolher vários hosts (ou *All*) na lista, o Grafana gera uma linha para cada host.

Limite a seleção a ~20 hosts: cada repetição faz consultas próprias na API do Zabbix.

### 6.7 Painel de identificação (opcional)

Visualização **Text** (modo Markdown) no topo:

```markdown
### Cliente A — Ambiente monitorado
Contato TI: (11) 0000-0000 · Plantão: suporte@empresa.com.br
```

## 7. Padrões, desempenho e reaproveitamento

### 7.1 Padrões visuais

| Tipo de dado | Unidade | Thresholds |
|---|---|---|
| CPU, memória, disco % | `Percent (0-100)` | 80 amarelo, 90 vermelho |
| Tráfego | `bits/sec (SI)` | — |
| Latência | `seconds (s)` | 0,1 amarelo, 0,3 vermelho |
| Perda de pacotes | `Percent (0-100)` | 1 amarelo, 5 vermelho |
| Uptime | `seconds (s)` | — |
| Disponibilidade | Value mapping | 1 verde, 0 vermelho |

Use sempre as mesmas cores para os mesmos significados em todos os clientes.

### 7.2 Desempenho

- **Trends** na fonte de dados (§4) ✅: acima de 7 dias o plugin lê médias horárias, muito mais leve.
- Em cada consulta, **Query options → Min interval** `1m`; *Max data points* padrão.
- Evite `Item /.*/` com `Host /.*/`: traz milhares de séries e trava o navegador.
- Painéis "estáticos" (tabelas, problemas) não precisam de atualização a cada 1 min em dashboards de consulta; em TV, mantenha `1m`.
- Se o dashboard ficar lento: **Inspect → Query** mostra quanto tempo cada consulta levou.

### 7.3 Exportar e usar em outros clientes

> [!tip] Modelo pronto
> `arquivos/grafana/dashboards/zabbix-visao-geral-cliente.json` já traz as variáveis `ds`/`group`/`host`/`iface` e os painéis do §6. Importe direto em cada org: **Dashboards → Novo → Importar → Upload** → pasta do cliente. Não precisa editar nada. O grupo usa `/.*/`, e o token de cada org só enxerga os grupos do próprio cliente.

1. No dashboard pronto: **Exportar → Exportar como JSON** → ✅ *Exportar externamente*.
2. Na org do outro cliente: **Dashboards → Novo → Importar** → cole o JSON → escolha a fonte `Zabbix CLIENTEB` → pasta `CLIENTEB`.
3. Ajuste a regex da variável `group` (`/Clientes\/CLIENTEB.*/`).

Guarde os JSON em `arquivos/grafana/dashboards/` (sem tokens: o JSON não contém credenciais da fonte de dados).

### 7.4 TV e compartilhamento

| Uso | Como |
|---|---|
| TV no NOC / recepção | URL do dashboard + `&kiosk` (esconde menus). Crie um usuário Viewer só para a TV |
| Rodízio de telas | **Dashboards → Playlists** → adicione os dashboards → intervalo `1m` → *Start playlist* em modo kiosk |
| Link para o cliente | Usuário Viewer na org dele (§8). **Não** use *Public dashboards/Externally shared* com dados de cliente |
| Foto do momento | *Compartilhar → Snapshot* (guarda os dados daquele instante; defina expiração) |

### 7.5 Problemas comuns

| Sintoma | Causa | Correção |
|---|---|---|
| *No data* | Nome do item diferente (inglês, colchetes sem `\`) | Confira em *Últimos dados* no Zabbix; teste no Explore |
| Variável `host` vazia | Regex do `group` errada ou token sem permissão no grupo | Teste a regex; confira o grupo do usuário de API (§3) |
| Painel de problemas vazio, mas há problemas no Zabbix | Severidade mínima alta demais ou papel do token sem `problem.get`/`trigger.get` | Ajuste a severidade; papel com `*.get` (§3) |
| Séries com nome "SRV01: CPU utilization" | Sem função de alias | `setAlias($__zbx_host_name)` |
| Gráfico de 30 dias "achatado" | Trends com média horária esconde picos | Função `trendValue(max)` |
| Valores `1`/`0` em vez de texto | Mapeamento desligado | *Use Zabbix value mapping* ✅ ou *Value mappings* no painel |
| Dashboard importado sem dados | Fonte fixa da org de origem | Use a variável `ds`; ao importar, escolha a fonte da org |

## 8. Usuários do cliente

1. **Administração → Usuários → Novo usuário** (`gestor@clientea.com.br`).
2. Adicione à org `CLIENTEA` com papel **Viewer**; remova da org principal (`Main Org.`).
3. Cliente vê só dashboards da org dele, com dados limitados pelo token do Zabbix.

## 9. Backup e atualização

```bash
# Backup do volume
docker run --rm -v grafana_grafana-data:/data -v /backup:/backup alpine \
  tar czf /backup/grafana-$(date +%F).tar.gz -C /data .

# Atualização: ajuste GRAFANA_VERSION no .env, depois
docker compose pull && docker compose up -d
```

O nome do volume segue `<pasta>_grafana-data` — confira com `docker volume ls`.

## Checklist de validação

- [ ] `https://grafana.empresa.com.br` com certificado válido; porta 3000 **não** publicada (`docker ps`)
- [ ] Plugin Zabbix habilitado; *Save & test* OK com API token
- [ ] Org `CLIENTEA` enxerga só hosts do cliente A (tente consultar host do cliente B: não aparece)
- [ ] Usuário Viewer do cliente sem acesso a *Explore* e a outras orgs
- [ ] Dashboard com variáveis `ds`, `group`, `host` funcionando (trocar o host muda todos os painéis)
- [ ] Painel de problemas, mapa de disponibilidade (Stat) e CPU/memória/disco com thresholds 80/90
- [ ] Tráfego com upload em Y negativo e nomes de séries legíveis (alias)
- [ ] JSON exportado e importado em uma segunda org, trocando só a fonte de dados

---

[[09-alertas|← Módulo 09]] · [[Início|🏠 Início]] · [[11-operacao-manutencao|Módulo 11 →]]
