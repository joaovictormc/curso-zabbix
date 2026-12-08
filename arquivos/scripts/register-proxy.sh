#!/usr/bin/env bash
# Cadastra proxy ativo com PSK + grupo de hosts do cliente via API do Zabbix 7.0.
# Rode na sua máquina admin ou no server — NUNCA deixe o token no proxy do cliente.
# Requer: curl, jq
# Uso:
#   export ZBX_URL=https://zabbix.empresa.com.br/api_jsonrpc.php
#   export ZBX_TOKEN='token-de-api'
#   bash register-proxy.sh <CLIENTE> <PSK_HEX> [IP_PUBLICO_CLIENTE]
set -euo pipefail

: "${ZBX_URL:?defina ZBX_URL}"
: "${ZBX_TOKEN:?defina ZBX_TOKEN}"
CLIENTE="$(echo "${1:?informe o cliente}" | tr '[:lower:]' '[:upper:]')"
PSK="${2:?informe a PSK (hex)}"
ALLOWED="${3:-}"
PROXY_NAME="PRX-${CLIENTE}"
GROUP_NAME="Clientes/${CLIENTE}"

[[ "$PSK" =~ ^[0-9a-fA-F]{32,512}$ ]] || { echo "PSK inválida: precisa ser hex com 32+ caracteres"; exit 1; }

api() {
  local method="$1" params="$2" resp
  resp="$(curl -sS -X POST "$ZBX_URL" \
    -H 'Content-Type: application/json-rpc' \
    -H "Authorization: Bearer ${ZBX_TOKEN}" \
    -d "$(jq -nc --arg m "$method" --argjson p "$params" '{jsonrpc:"2.0",method:$m,params:$p,id:1}')")"
  if echo "$resp" | jq -e '.error' >/dev/null; then
    echo "Erro em ${method}: $(echo "$resp" | jq -r '.error.message + " " + .error.data')" >&2
    exit 1
  fi
  echo "$resp" | jq -c '.result'
}

# Grupos de hosts (pai e filho)
for g in "Clientes" "$GROUP_NAME"; do
  found="$(api hostgroup.get "$(jq -nc --arg n "$g" '{filter:{name:[$n]},output:["groupid"]}')")"
  if [[ "$found" == "[]" ]]; then
    api hostgroup.create "$(jq -nc --arg n "$g" '{name:$n}')" >/dev/null
    echo "Grupo criado: $g"
  else
    echo "Grupo já existe: $g"
  fi
done

# Proxy
found="$(api proxy.get "$(jq -nc --arg n "$PROXY_NAME" '{filter:{name:[$n]},output:["proxyid"]}')")"
if [[ "$found" != "[]" ]]; then
  echo "Proxy ${PROXY_NAME} já existe (id $(echo "$found" | jq -r '.[0].proxyid')). Nada a fazer."
  exit 0
fi

# operating_mode 0 = ativo; tls_accept 2 = aceita conexões do proxy somente com PSK
params="$(jq -nc \
  --arg name "$PROXY_NAME" \
  --arg id "PSK-${PROXY_NAME}" \
  --arg psk "$PSK" \
  --arg addr "$ALLOWED" \
  --arg desc "Proxy do cliente ${CLIENTE}" \
  '{name:$name, operating_mode:0, tls_accept:2, tls_psk_identity:$id, tls_psk:$psk,
    allowed_addresses:$addr, description:$desc}')"

result="$(api proxy.create "$params")"
echo "Proxy criado: ${PROXY_NAME} (id $(echo "$result" | jq -r '.proxyids[0]'))"
