---
modulo: 5
titulo: "Zabbix Agent 2 (Linux e Windows)"
status: a-fazer
tempo_estimado: 45
nivel: básico
pre_requisitos: ["[[02-zabbix-server-postgresql]]"]
tags: [zabbix, curso/modulo, tema/agent]
aliases: ["Módulo 05", "Zabbix Agent 2 (Linux e Windows)"]
---
# 05 — Zabbix Agent 2 (Linux e Windows)

> [!info] Módulo 05 · ⏱ ~45 min · Nível básico
> **Pré-requisitos:** [[02-zabbix-server-postgresql]]
> **Progresso:** altere `status` nas propriedades (a-fazer → em-andamento → concluido). Painel: [[Progresso.base|📊 Progresso]]

Nos clientes, o agent aponta para o **proxy do cliente**, nunca direto para o server da empresa.

> [!tip] Dica
> Aprofundamento — outras distros (Debian, RHEL), agent do próprio server, GPO, plugins, `UserParameter`: [[12-agentes-implantacao|módulo 12]]. Cadastro do host no frontend: [[14-cadastro-hosts|módulo 14]].

```
Host do cliente ──(ativo) 10051──▶ PRX-CLIENTEA 10.20.0.5 ──▶ Server empresa
                ◀─(passivo) 10050──
```

## Parâmetros que importam

| Parâmetro | Função | Valor no cliente |
|---|---|---|
| `Server` | Quem pode consultar o agent (modo passivo) | IP do proxy: `10.20.0.5` |
| `ServerActive` | Para onde o agent envia dados (modo ativo) | `10.20.0.5` |
| `Hostname` | Nome do host — **idêntico** ao cadastrado no Zabbix | `CLIENTEA-SRVAD01` |
| `HostMetadata` | Texto lido pelo autorregistro ([[07-organizacao-multicliente\|módulo 07]]) | `windows;clientea` |
| `TLSConnect/TLSAccept` | Criptografia agent↔proxy | `psk` (opcional na LAN) |

Padrão de nome sugerido: `<CLIENTE>-<HOSTNAME>` em maiúsculas → evita colisão entre clientes no server central.

## Linux (Ubuntu/Debian)

### Instalação manual

```bash
# Ubuntu 24.04 — para 22.04 troque ubuntu24.04 por ubuntu22.04; Debian 12: .../7.0/debian/.../zabbix-release_latest_7.0+debian12_all.deb
wget https://repo.zabbix.com/zabbix/7.0/ubuntu/pool/main/z/zabbix-release/zabbix-release_latest_7.0+ubuntu24.04_all.deb
sudo dpkg -i zabbix-release_latest_7.0+ubuntu24.04_all.deb
sudo apt update
sudo apt install -y zabbix-agent2
```

```bash
PROXY_IP=10.20.0.5
HOST_NAME="CLIENTEA-$(hostname -s | tr '[:lower:]' '[:upper:]')"
METADATA="linux;clientea"

sudo sed -i \
  -e "s/^Server=.*/Server=${PROXY_IP}/" \
  -e "s/^ServerActive=.*/ServerActive=${PROXY_IP}/" \
  -e "s/^Hostname=.*/Hostname=${HOST_NAME}/" \
  /etc/zabbix/zabbix_agent2.conf

echo "HostMetadata=${METADATA}" | sudo tee /etc/zabbix/zabbix_agent2.d/10-metadata.conf

sudo systemctl enable --now zabbix-agent2
sudo systemctl restart zabbix-agent2
```

Firewall do host (se UFW ativo):

```bash
sudo ufw allow from 10.20.0.5 to any port 10050 proto tcp comment 'Zabbix proxy'
```

### Instalação por script

`arquivos/scripts/install-agent2-linux.sh`:

```bash
sudo bash install-agent2-linux.sh 10.20.0.5 CLIENTEA
```

### Testes

```bash
zabbix_agent2 -t system.cpu.load[all,avg1]
zabbix_agent2 -t vfs.fs.size[/,pfree]
sudo tail -n 20 /var/log/zabbix/zabbix_agent2.log
```

Do **proxy** (teste do modo passivo):

```bash
sudo apt install -y zabbix-get
zabbix_get -s 10.20.0.21 -k agent.ping        # esperado: 1
zabbix_get -s 10.20.0.21 -k agent.hostname    # esperado: CLIENTEA-...
```

## Windows

Download: https://www.zabbix.com/download_agents → Windows → amd64 → **v7.0.x** → Agent 2 → OpenSSL → MSI.

### Instalação silenciosa (PowerShell como administrador)

```powershell
$Ver      = "7.0.21"          # confira a última 7.0.x no site
$ProxyIp  = "10.20.0.5"
$Cliente  = "CLIENTEA"
$HostName = "$Cliente-$($env:COMPUTERNAME.ToUpper())"
$Msi      = "zabbix_agent2-$Ver-windows-amd64-openssl.msi"

Invoke-WebRequest "https://cdn.zabbix.com/zabbix/binaries/stable/7.0/$Ver/$Msi" -OutFile "$env:TEMP\$Msi"

msiexec /i "$env:TEMP\$Msi" /qn /l*v "$env:TEMP\zabbix_agent2_install.log" `
  SERVER=$ProxyIp SERVERACTIVE=$ProxyIp HOSTNAME=$HostName `
  ENABLEPATH=1
```

Metadados para autorregistro + restart:

```powershell
$Conf = "C:\Program Files\Zabbix Agent 2\zabbix_agent2.conf"
Add-Content -Path $Conf -Value "HostMetadata=windows;$($Cliente.ToLower())"
Restart-Service "Zabbix Agent 2"
```

Firewall do Windows (porta passiva):

```powershell
if (-not (Get-NetFirewallRule -DisplayName "Zabbix Agent 2" -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule -DisplayName "Zabbix Agent 2" -Direction Inbound -Protocol TCP `
    -LocalPort 10050 -RemoteAddress $ProxyIp -Action Allow
}
```

Script completo: `arquivos/scripts/install-agent2-windows.ps1`

```powershell
powershell -ExecutionPolicy Bypass -File .\install-agent2-windows.ps1 -ProxyIp 10.20.0.5 -Cliente CLIENTEA
```

### Windows Server Core (sem área de trabalho)

O procedimento é o mesmo, porque o MSI roda em modo silencioso (`/qn`) e não precisa de interface gráfica. Muda só a forma de levar o script até o servidor:

| Forma | Comando |
|---|---|
| Remoto, do seu PC no domínio (sem logar no servidor) | `Invoke-Command -ComputerName SRV01 -FilePath .\install-agent2-windows.ps1 -ArgumentList 10.20.0.5, CLIENTEA` |
| Cópia pelo compartilhamento administrativo | `Copy-Item .\install-agent2-windows.ps1 \\SRV01\C$\Temp\` e, no console do Core, rodar o `powershell -ExecutionPolicy Bypass -File C:\Temp\install-agent2-windows.ps1 ...` |
| Colar no console | No console, `notepad C:\Temp\install-agent2-windows.ps1` (o Notepad existe no Core), colar o conteúdo e salvar |
| Servidor sem internet | Copie também o `.msi` e passe `-MsiPath C:\Temp\zabbix_agent2-7.0.X-windows-amd64-openssl.msi` |

O console do Core abre no `cmd`. Digite `powershell` antes de rodar os comandos. O `sconfig` mostra o IP e o nome do servidor.

### Distribuição em massa (domínio AD)

- GPO de inicialização de computador executando o `.ps1` a partir de um compartilhamento `\\srv\netlogon\zabbix\`; ou
- RMM/ferramenta de deploy do cliente com o mesmo comando `msiexec`.

O script é idempotente: se o serviço já existe, só ajusta a configuração.

### Testes

```powershell
Get-Service "Zabbix Agent 2"
& "C:\Program Files\Zabbix Agent 2\zabbix_agent2.exe" -c "C:\Program Files\Zabbix Agent 2\zabbix_agent2.conf" -t system.cpu.util
Get-Content "C:\Program Files\Zabbix Agent 2\zabbix_agent2.log" -Tail 20
```

## PSK entre agent e proxy (opcional)

Na LAN do cliente costuma ser dispensável. Use quando a rede do cliente não for confiável (Wi-Fi de visitantes, filiais via internet).

Linux:

```bash
openssl rand -hex 32 | sudo tee /etc/zabbix/zabbix_agent2.psk
sudo chown zabbix:zabbix /etc/zabbix/zabbix_agent2.psk && sudo chmod 640 /etc/zabbix/zabbix_agent2.psk
sudo tee /etc/zabbix/zabbix_agent2.d/20-tls.conf >/dev/null <<'EOF'
TLSConnect=psk
TLSAccept=psk
TLSPSKIdentity=PSK-CLIENTEA-AGENTS
TLSPSKFile=/etc/zabbix/zabbix_agent2.psk
EOF
sudo systemctl restart zabbix-agent2
```

No host (frontend): **Coleta de dados → Hosts → host → Criptografia** → Conexões com o host: PSK, Conexões do host: PSK, identidade e chave iguais.

Mesma PSK para todos os agents de um cliente é aceitável; PSK diferente por cliente é obrigatório.

## Erros comuns

| Mensagem no log | Causa | Correção |
|---|---|---|
| `no active checks on server [...]: host [X] not found` | `Hostname` diferente do cadastro, ou host não monitorado pelo proxy | Iguale nomes; confira campo *Monitorado por proxy* |
| `connection ... rejected, allowed hosts: ...` | IP do proxy fora de `Server=` | Ajuste `Server=` |
| `TLS handshake ... failed` | PSK/identidade divergente | Confira as duas pontas |
| `cannot connect to [[10.20.0.5]:10051]` | Firewall do proxy | `ufw allow from <rede> to any port 10051` no proxy |

## Checklist de validação

- [ ] `zabbix_get -s <host> -k agent.ping` do proxy → `1`
- [ ] Log do agent sem erros de active checks
- [ ] Host aparece com ícone **ZBX verde** em **Monitoramento → Hosts**

---

[[04-dns-npm-apache|← Módulo 04]] · [[Início|🏠 Início]] · [[06-zabbix-proxy-clientes|Módulo 06 →]]
