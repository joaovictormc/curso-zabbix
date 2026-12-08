#!/usr/bin/env bash
# Instala Zabbix Proxy 7.0 (SQLite, modo ativo, PSK) + Agent 2 no host do cliente.
# Uso: sudo bash install-proxy.sh <CLIENTE> <SERVER_FQDN> [PORTA_EXTERNA]
# Ex.: sudo bash install-proxy.sh CLIENTEA zabbix.empresa.com.br          (porta 10051)
#      sudo bash install-proxy.sh CLIENTEA zabbix.empresa.com.br 20051    (NAT com porta trocada)
set -euo pipefail

CLIENTE="$(echo "${1:?informe o nome curto do cliente}" | tr '[:lower:]' '[:upper:]')"
SERVER_FQDN="${2:?informe o FQDN do Zabbix Server}"
SERVER_PORT="${3:-10051}"
[[ "$SERVER_PORT" =~ ^[0-9]{1,5}$ ]] || { echo "Porta inválida: $SERVER_PORT"; exit 1; }
PROXY_NAME="PRX-${CLIENTE}"
PSK_IDENTITY="PSK-${PROXY_NAME}"
PSK_FILE=/etc/zabbix/zabbix_proxy.psk
PROXY_CONF=/etc/zabbix/zabbix_proxy.conf
AGENT_CONF=/etc/zabbix/zabbix_agent2.conf

[[ $EUID -eq 0 ]] || { echo "Execute como root (sudo)."; exit 1; }
[[ "$CLIENTE" =~ ^[A-Z0-9_-]+$ ]] || { echo "Nome do cliente: use só letras, números, _ ou -"; exit 1; }

echo ">> Testando acesso a ${SERVER_FQDN}:${SERVER_PORT}"
if ! timeout 5 bash -c "</dev/tcp/${SERVER_FQDN}/${SERVER_PORT}" 2>/dev/null; then
  echo "AVISO: sem conexão com ${SERVER_FQDN}:${SERVER_PORT}. Verifique DNS/NAT/firewall. Continuando instalação."
fi

. /etc/os-release
case "$ID" in
  ubuntu) REL="zabbix-release_latest_7.0+ubuntu${VERSION_ID}_all.deb"; DIST=ubuntu ;;
  debian) REL="zabbix-release_latest_7.0+debian${VERSION_ID}_all.deb"; DIST=debian ;;
  *) echo "Distribuição não suportada: $ID"; exit 1 ;;
esac

if ! dpkg -s zabbix-release >/dev/null 2>&1; then
  wget -q "https://repo.zabbix.com/zabbix/7.0/${DIST}/pool/main/z/zabbix-release/${REL}" -O "/tmp/${REL}"
  dpkg -i "/tmp/${REL}"
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y zabbix-proxy-sqlite3 zabbix-agent2 zabbix-get zabbix-sender \
  fping snmp sqlite3

install -d -o zabbix -g zabbix -m 750 /var/lib/zabbix

if [[ ! -s "$PSK_FILE" ]]; then
  openssl rand -hex 32 > "$PSK_FILE"
fi
chown zabbix:zabbix "$PSK_FILE"
chmod 400 "$PSK_FILE"

[[ -f "${PROXY_CONF}.orig" ]] || cp "$PROXY_CONF" "${PROXY_CONF}.orig"

cat > "$PROXY_CONF" <<EOF
############ Identidade
ProxyMode=0
Server=${SERVER_FQDN}:${SERVER_PORT}
Hostname=${PROXY_NAME}

############ Arquivos de sistema
LogFile=/var/log/zabbix/zabbix_proxy.log
LogFileSize=10
PidFile=/run/zabbix/zabbix_proxy.pid
SocketDir=/run/zabbix

############ Banco local
DBName=/var/lib/zabbix/zabbix_proxy.db

############ Buffer
ProxyBufferMode=hybrid
ProxyMemoryBufferSize=32M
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
FpingLocation=$(command -v fping || echo /usr/bin/fping)
CacheSize=64M
HistoryCacheSize=32M
EnableRemoteCommands=0
LogRemoteCommands=1

############ Criptografia com o server
TLSConnect=psk
TLSPSKIdentity=${PSK_IDENTITY}
TLSPSKFile=${PSK_FILE}
EOF
chown root:zabbix "$PROXY_CONF"
chmod 640 "$PROXY_CONF"

sed -i \
  -e 's/^Server=.*/Server=127.0.0.1/' \
  -e 's/^ServerActive=.*/ServerActive=127.0.0.1/' \
  -e "s/^Hostname=.*/Hostname=${PROXY_NAME}/" \
  "$AGENT_CONF"

if command -v ufw >/dev/null && ufw status | grep -q 'Status: active'; then
  LAN_CIDR="$(ip -o -f inet route show scope link | awk 'NR==1{print $1}')"
  if [[ -n "$LAN_CIDR" ]]; then
    ufw allow from "$LAN_CIDR" to any port 10051 proto tcp comment 'Zabbix agents ativos'
    ufw allow from "$LAN_CIDR" to any port 162 proto udp comment 'SNMP traps'
  fi
fi

systemctl enable zabbix-proxy zabbix-agent2
systemctl restart zabbix-proxy zabbix-agent2

cat <<EOF

=====================================================================
 Proxy instalado. Cadastre no frontend (Administração → Proxies):
   Nome do proxy : ${PROXY_NAME}
   Modo          : Ativo
   Criptografia  : Conexões do proxy = PSK
   Identidade PSK: ${PSK_IDENTITY}
   PSK           : $(cat "$PSK_FILE")
 Ou via API:  bash register-proxy.sh ${CLIENTE} $(cat "$PSK_FILE")
 Acompanhe:   tail -f /var/log/zabbix/zabbix_proxy.log
=====================================================================
EOF
