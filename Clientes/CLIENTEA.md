---
cliente: "CLIENTEA"
fase: implantando
proxy: "PRX-CLIENTEA"
ip_proxy: "10.20.0.5"
ip_publico: ""
rede_lan: "10.20.0.0/24"
hosts: 0
contato: ""
inicio: "2026-10-28"
tags: [cliente, exemplo]
---
# CLIENTEA (exemplo)

> [!example] Nota de exemplo
> Modelo preenchido usado nos módulos. Duplique via template **Cliente** para clientes reais.

## Dados técnicos

| Item | Valor |
|---|---|
| Proxy | `PRX-CLIENTEA` |
| Identidade PSK | `PSK-PRX-CLIENTEA` |
| Grupo de hosts | `Clientes/CLIENTEA` |
| Rede LAN | `10.20.0.0/24` |

## Implantação

- [x] Grupo `Clientes/CLIENTEA` criado
- [ ] Máquina do proxy preparada ([[01-linux-base]])
- [ ] `install-proxy.sh` executado ([[06-zabbix-proxy-clientes]])
- [ ] Proxy cadastrado e "visto" no frontend
- [ ] Ações de autorregistro ([[07-organizacao-multicliente]])
- [ ] Alertas ([[09-alertas]])
- [ ] Grafana ([[10-grafana-docker]])
