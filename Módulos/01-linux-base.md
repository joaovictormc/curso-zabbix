---
modulo: 1
titulo: "Linux Base: Ubuntu Server 24.04"
status: a-fazer
tempo_estimado: 60
nivel: básico
pre_requisitos: ["[[00-arquitetura]]"]
tags: [zabbix, curso/modulo, tema/linux]
aliases: ["Módulo 01", "Linux Base: Ubuntu Server 24.04"]
---
# 01 — Linux Base: Ubuntu Server 24.04

> [!info] Módulo 01 · ⏱ ~60 min · Nível básico
> **Pré-requisitos:** [[00-arquitetura]]
> **Progresso:** altere `status` nas propriedades (a-fazer → em-andamento → concluido). Painel: [[Progresso.base|📊 Progresso]]

Vale para o **servidor da empresa** e para os **proxies dos clientes** (troque hostname/IP).

## 1. Instalação do Ubuntu Server

ISO: `ubuntu-24.04.x-live-server-amd64.iso` (ubuntu.com/download/server).

Escolhas no instalador:

| Tela | Escolha |
|---|---|
| Idioma | English (logs e mensagens de erro pesquisáveis) |
| Teclado | Portuguese (Brazil) — layout ABNT2 |
| Tipo | Ubuntu Server (não o "minimized") |
| Rede | Pode deixar DHCP; fixamos depois via netplan |
| Storage | Use **LVM**. Servidor: crie depois um LV separado para `/var/lib/postgresql` |
| Perfil | Usuário administrador (ex.: `suporte`), hostname `zbx-srv01` |
| SSH | ✅ Install OpenSSH server |
| Snaps | Nenhum |

## 2. Atualização inicial

```bash
sudo apt update && sudo apt full-upgrade -y
sudo apt install -y vim curl wget gnupg ca-certificates lsb-release \
  net-tools dnsutils htop unzip jq bash-completion
sudo reboot
```

## 3. IP fixo (netplan)

Descubra a interface:

```bash
ip -br a
```

Desative a gestão de rede do cloud-init:

```bash
echo 'network: {config: disabled}' | sudo tee /etc/cloud/cloud.cfg.d/99-disable-network-config.cfg
sudo mv /etc/netplan/50-cloud-init.yaml /root/50-cloud-init.yaml.bak 2>/dev/null
```

Crie `/etc/netplan/01-static.yaml` (modelo em `arquivos/netplan/01-static.yaml`):

```yaml
network:
  version: 2
  renderer: networkd
  ethernets:
    ens18:                      # troque pelo nome da sua interface
      dhcp4: false
      addresses:
        - 192.168.10.10/24
      routes:
        - to: default
          via: 192.168.10.1
      nameservers:
        addresses: [192.168.10.1, 1.1.1.1]
```

```bash
sudo chmod 600 /etc/netplan/01-static.yaml
sudo netplan try        # aplica com rollback automático em 120s se perder acesso
```

Confirme com Enter. Teste:

```bash
ip -br a && ip r && resolvectl status | grep -A2 'DNS Servers'
ping -c2 1.1.1.1 && ping -c2 repo.zabbix.com
```

## 4. Hostname

```bash
sudo hostnamectl set-hostname zbx-srv01
sudo sed -i 's/^127.0.1.1.*/127.0.1.1 zbx-srv01/' /etc/hosts
grep -q '192.168.10.10' /etc/hosts || echo '192.168.10.10 zbx-srv01 zbx-srv01.empresa.local' | sudo tee -a /etc/hosts
hostnamectl
```

## 5. Região e fuso horário

```bash
sudo timedatectl set-timezone America/Sao_Paulo
timedatectl
```

Saída esperada: `Time zone: America/Sao_Paulo (-03, -0300)`.

## 6. Locale

Sistema em inglês (logs), mas **gere pt_BR** — o frontend do Zabbix só oferece português se o locale existir no SO:

```bash
sudo locale-gen pt_BR.UTF-8 en_US.UTF-8
sudo update-locale LANG=en_US.UTF-8
locale -a | grep -Ei 'pt_br|en_us'
```

Esperado: `pt_BR.utf8` e `en_US.utf8`.

> [!tip] Dica
> Prefere o sistema todo em português? `sudo update-locale LANG=pt_BR.UTF-8` e relogue.

Teclado ABNT2 (se não escolheu no instalador):

```bash
sudo dpkg-reconfigure keyboard-configuration
```

## 7. NTP com chrony (servidores do NTP.br)

Relógio errado = dados com timestamp errado, PSK/TLS falhando, gráficos com buracos. Obrigatório em server e proxies.

```bash
sudo apt install -y chrony
sudo sed -i 's/^pool /#pool /' /etc/chrony/chrony.conf
sudo tee /etc/chrony/sources.d/ntpbr.sources >/dev/null <<'EOF'
server a.st1.ntp.br iburst nts
server b.st1.ntp.br iburst nts
server c.st1.ntp.br iburst nts
server a.ntp.br iburst
EOF
sudo systemctl restart chrony
chronyc sources -v
chronyc tracking | grep -E 'System time|Leap'
```

Esperado: uma fonte marcada com `^*` e `Leap status: Normal`.

> [!tip] Dica
> Firewall bloqueando NTS (TCP 4460)? Remova `nts` das linhas.

## 8. Usuário administrativo e chave SSH

No **seu computador** (PowerShell no Windows):

```powershell
ssh-keygen -t ed25519 -C "suporte@empresa"
type $env:USERPROFILE\.ssh\id_ed25519.pub | ssh suporte@192.168.10.10 "mkdir -p ~/.ssh && cat >> ~/.ssh/authorized_keys && chmod 700 ~/.ssh && chmod 600 ~/.ssh/authorized_keys"
```

Teste login sem senha: `ssh suporte@192.168.10.10`.

## 9. Endurecimento do SSH

**Só depois de confirmar o login por chave.** Arquivo `/etc/ssh/sshd_config.d/99-hardening.conf` (modelo em `arquivos/ssh/`):

```
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
MaxAuthTries 3
LoginGraceTime 30
X11Forwarding no
AllowUsers suporte
```

```bash
sudo sshd -t && sudo systemctl restart ssh
```

Mantenha a sessão atual aberta e teste nova conexão em outro terminal antes de sair.

> [!warning] Trocar a porta do SSH no Ubuntu 24.04
> No 24.04 o SSH usa **socket activation**: quem escuta a porta é o `ssh.socket`, não o `ssh.service`. Depois de mudar `Port 2222` no `sshd_config`, o `systemctl restart ssh` sozinho **não** muda a porta. Rode:
> `sudo systemctl daemon-reload && sudo systemctl restart ssh.socket`
> Confira com `sudo ss -tlnp | grep ssh`. Libere a porta nova no UFW **antes** e só remova a 22 depois de testar.

## 10. Firewall (UFW)

### Servidor da empresa

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow from 192.168.10.0/24 to any port 22 proto tcp comment 'SSH LAN'
sudo ufw allow 10051/tcp comment 'Zabbix trapper (proxies/agents)'
sudo ufw allow from 172.16.0.0/12 to any port 8080 proto tcp comment 'NPM docker -> Apache'
sudo ufw allow from 192.168.10.0/24 to any port 8080 proto tcp comment 'Apache LAN (teste)'
sudo ufw enable
sudo ufw status numbered
```

> [!warning] Atenção
> **Docker ignora o UFW** para portas publicadas (`ports:` no compose). 80/443/81 do NPM ficam acessíveis independentemente do UFW. Por isso o painel 81 do NPM é publicado só no IP da LAN ([[04-dns-npm-apache|módulo 04]]).

> [!tip] Dica
> Restringir 10051 aos IPs públicos dos clientes (quando fixos):
> `sudo ufw delete allow 10051/tcp` e depois `sudo ufw allow from <IP_CLIENTE> to any port 10051 proto tcp comment 'Cliente A'`.

### Proxy de cliente

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow from 10.20.0.0/24 to any port 22 proto tcp comment 'SSH LAN'
sudo ufw allow from 10.20.0.0/24 to any port 10051 proto tcp comment 'Agents ativos'
sudo ufw allow from 10.20.0.0/24 to any port 162 proto udp comment 'SNMP traps'
sudo ufw enable
```

> [!warning] Acesso por VPN (WireGuard, OpenVPN)
> Quem acessa pela VPN chega com o IP do **túnel** (ex.: `10.10.1.x`), não com o da LAN. A regra "SSH LAN" não cobre esse acesso: o UFW descarta o pacote em silêncio e o PuTTY dá **timeout**. Libere a rede da VPN:
> `sudo ufw allow from 10.10.1.0/24 to any port 22 proto tcp comment 'SSH VPN'`
> Traps SNMP são **UDP** 162 (não TCP), e `default allow outgoing` deve continuar ativo: com saída bloqueada, o proxy não fala com o server.

## 11. Atualizações automáticas de segurança

```bash
sudo apt install -y unattended-upgrades
sudo dpkg-reconfigure -plow unattended-upgrades
```

Pacotes do Zabbix e TimescaleDB **não** devem atualizar sozinhos — travamos no [[02-zabbix-server-postgresql|módulo 02]] com `apt-mark hold`.

## 12. Ajustes úteis

```bash
# Histórico do bash com data/hora
echo 'export HISTTIMEFORMAT="%F %T "' | sudo tee /etc/profile.d/histtime.sh

# Journal persistente limitado a 500 MB
sudo mkdir -p /etc/systemd/journald.conf.d
printf '[Journal]\nStorage=persistent\nSystemMaxUse=500M\n' | sudo tee /etc/systemd/journald.conf.d/99-limit.conf
sudo systemctl restart systemd-journald
```

## Checklist de validação

- [ ] `ip -br a` mostra IP fixo correto; `ping repo.zabbix.com` responde
- [ ] `hostnamectl` mostra hostname correto
- [ ] `timedatectl` → `America/Sao_Paulo`, `System clock synchronized: yes`
- [ ] `locale -a` lista `pt_BR.utf8`
- [ ] `chronyc sources` com fonte `^*`
- [ ] Login SSH por chave funciona; por senha é recusado
- [ ] `sudo ufw status` ativo com regras esperadas

---

[[00-arquitetura|← Módulo 00]] · [[Início|🏠 Início]] · [[02-zabbix-server-postgresql|Módulo 02 →]]
