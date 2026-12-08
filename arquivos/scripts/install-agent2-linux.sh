#!/usr/bin/env bash
# Instala/configura Zabbix Agent 2 (7.0) apontando para o proxy do cliente.
# Uso: sudo bash install-agent2-linux.sh <IP_PROXY> <CLIENTE>
# Ex.: sudo bash install-agent2-linux.sh 10.20.0.5 CLIENTEA
set -euo pipefail

PROXY_IP="${1:?informe o IP do proxy}"
CLIENTE="${2:?informe o nome curto do cliente}"
CLIENTE_UP="$(echo "$CLIENTE" | tr '[:lower:]' '[:upper:]')"
CLIENTE_LOW="$(echo "$CLIENTE" | tr '[:upper:]' '[:lower:]')"
HOST_NAME="${CLIENTE_UP}-$(hostname -s | tr '[:lower:]' '[:upper:]')"
CONF=/etc/zabbix/zabbix_agent2.conf

[[ $EUID -eq 0 ]] || { echo "Execute como root (sudo)."; exit 1; }

. /etc/os-release
case "$ID" in
  ubuntu) REL="zabbix-release_latest_7.0+ubuntu${VERSION_ID}_all.deb"; DIST=ubuntu ;;
  debian) REL="zabbix-release_latest_7.0+debian${VERSION_ID}_all.deb"; DIST=debian ;;
  *) echo "Distribuição não suportada por este script: $ID"; exit 1 ;;
esac

if ! dpkg -s zabbix-release >/dev/null 2>&1; then
  wget -q "https://repo.zabbix.com/zabbix/7.0/${DIST}/pool/main/z/zabbix-release/${REL}" -O "/tmp/${REL}"
  dpkg -i "/tmp/${REL}"
fi

apt-get update -qq
apt-get install -y zabbix-agent2

sed -i \
  -e "s/^Server=.*/Server=${PROXY_IP}/" \
  -e "s/^ServerActive=.*/ServerActive=${PROXY_IP}/" \
  -e "s/^Hostname=.*/Hostname=${HOST_NAME}/" \
  "$CONF"

echo "HostMetadata=linux;${CLIENTE_LOW}" > /etc/zabbix/zabbix_agent2.d/10-metadata.conf

if command -v ufw >/dev/null && ufw status | grep -q 'Status: active'; then
  ufw allow from "$PROXY_IP" to any port 10050 proto tcp comment 'Zabbix proxy'
fi

systemctl enable zabbix-agent2
systemctl restart zabbix-agent2

echo "OK: Hostname=${HOST_NAME}  Proxy=${PROXY_IP}  Metadata=linux;${CLIENTE_LOW}"
