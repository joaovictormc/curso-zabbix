---
cliente: "{{title}}"
fase: planejamento
proxy: "PRX-{{title}}"
ip_proxy: ""
ip_publico: ""
rede_lan: ""
hosts: 0
contato: ""
inicio: "{{date:YYYY-MM-DD}}"
tags: [cliente]
---
# {{title}}

> [!warning] Segredos
> Não guarde PSK, tokens ou senhas aqui. Registre só a **identidade** (`PSK-PRX-{{title}}`) e o local no cofre de senhas.

## Dados técnicos

| Item | Valor |
|---|---|
| Proxy | `PRX-{{title}}` |
| Identidade PSK | `PSK-PRX-{{title}}` |
| Grupo de hosts | `Clientes/{{title}}` |
| Acesso remoto ao proxy | |
| Hypervisor / máquina do proxy | |

## Implantação

Fases: `planejamento` → `implantando` → `monitorando` (propriedade `fase`).

- [ ] Grupo `Clientes/{{title}}` criado
- [ ] Máquina do proxy preparada ([[01-linux-base]])
- [ ] `install-proxy.sh` executado ([[06-zabbix-proxy-clientes]])
- [ ] Proxy cadastrado e "visto" no frontend
- [ ] Host `PRX-{{title}}` com templates de saúde
- [ ] Template `{{title}} - Macros`
- [ ] Ações de autorregistro Windows/Linux ([[07-organizacao-multicliente#3. Autorregistro de agentes]])
- [ ] Regra de descoberta da LAN
- [ ] Grupos de usuários Visualização/Notificação
- [ ] Ação de alertas + grupo Telegram ([[09-alertas]])
- [ ] Agents instalados (script/GPO)
- [ ] Org + dashboard no Grafana ([[10-grafana-docker]])

## Histórico

- {{date:YYYY-MM-DD}} — nota criada
