---
tags: [zabbix, referencia]
aliases: ["Glossario", "Termos"]
---
# 📖 Glossário

> [!tip] Deu erro?
> Mensagens de erro reais, com causa e correção: [[16-base-conhecimento-erros|🧯 Base de conhecimento de erros]].

| Termo | Significado | Onde |
|---|---|---|
| **Host** | Qualquer coisa monitorada (servidor, switch, site) | [[05-zabbix-agent2]] |
| **Item** | Uma métrica coletada (CPU, disco, ping) | [[08-monitoramento-pratico]] |
| **Trigger** | Expressão que vira problema (ex.: disco > 90%) | [[09-alertas]] |
| **Template** | Conjunto reutilizável de itens, triggers, gráficos | [[08-monitoramento-pratico]] |
| **LLD** | Descoberta de baixo nível: cria itens automaticamente (discos, interfaces, serviços) | [[08-monitoramento-pratico]] |
| **Grupo de hosts** | Agrupamento e fronteira de permissão — 1 por cliente | [[07-organizacao-multicliente]] |
| **Tag** | Rótulo chave=valor para filtros e ações | [[07-organizacao-multicliente]] |
| **Agent passivo** | Server/proxy consulta o agent na 10050 | [[00-arquitetura#Ativo × Passivo]] |
| **Agent ativo** | Agent envia dados para 10051 do proxy | [[00-arquitetura#Ativo × Passivo]] |
| **Proxy ativo** | Proxy do cliente conecta no server (só saída) | [[06-zabbix-proxy-clientes]] |
| **PSK** | Chave pré-compartilhada para criptografar proxy↔server | [[06-zabbix-proxy-clientes#3. Chave PSK]] |
| **Buffer híbrido** | Proxy 7.0 guarda dados em memória e cai para disco se preciso | [[06-zabbix-proxy-clientes#4. `zabbix_proxy.conf`]] |
| **Proxy Group** | Grupo de proxies com failover (novo no 7.0) | [[06-zabbix-proxy-clientes#8. Proxy Groups — alta disponibilidade (novo no 7.0)]] |
| **Autorregistro** | Agent novo se cadastra sozinho via `HostMetadata` | [[07-organizacao-multicliente#3. Autorregistro de agentes]] |
| **NVPS** | Novos valores por segundo — medida de carga | [[00-arquitetura#Dimensionamento]] |
| **Hypertable** | Tabela particionada no tempo pelo TimescaleDB | [[02-zabbix-server-postgresql]] |
| **Housekeeping** | Limpeza de dados antigos | [[02-zabbix-server-postgresql#12. Housekeeping com TimescaleDB]] |
| **NPM** | Nginx Proxy Manager — proxy reverso + Let's Encrypt | [[04-dns-npm-apache]] |
| **Hairpin NAT** | Acessar o IP público de dentro da própria LAN | [[04-dns-npm-apache]] |
| **MFA** | Autenticação de dois fatores (TOTP) nativa do 7.0 | [[04-dns-npm-apache#7. Endurecimento do acesso web]] |
| **Token de API** | Credencial para scripts e Grafana, sem senha | [[10-grafana-docker#3. Lado Zabbix: usuário de API somente leitura]] |
| **Escalonamento** | Passos de alerta que avançam se ninguém reconhecer | [[09-alertas#5. Ação por cliente com escalonamento]] |
| **dst-nat / port forward** | Regra do roteador que encaminha uma porta pública para um IP interno. Para proxies, existe só no roteador da empresa | [[04-dns-npm-apache#2. NAT no firewall/roteador da empresa]] |
| **RST / Connection refused** | Resposta "não tem nada aqui": serviço parado, NAT ausente ou firewall com `reject` | [[16-base-conhecimento-erros#1. Método: antes de mexer em qualquer coisa]] |
| **Timeout** | Pacote descartado em silêncio (firewall `drop`, rota, VPN) | [[16-base-conhecimento-erros#1. Método: antes de mexer em qualquer coisa]] |
| **Socket activation** | No Ubuntu 24.04 o `ssh.socket` escuta a porta, não o `ssh.service` | [[01-linux-base#9. Endurecimento do SSH]] |
| **Include (`.d/*.conf`)** | Arquivos lidos no fim da conf principal; sobrescrevem valores dela | [[02-zabbix-server-postgresql#4. Configuração do Zabbix Server]] |
