#!/usr/bin/env bash
# Backup do Zabbix Server: dump PostgreSQL/TimescaleDB + configurações.
# Instalação: sudo install -m 750 backup-zabbix.sh /usr/local/sbin/
# Cron:       30 2 * * * root /usr/local/sbin/backup-zabbix.sh >> /var/log/backup-zabbix.log 2>&1
set -euo pipefail

BACKUP_ROOT="${BACKUP_ROOT:-/backup/zabbix}"
RETENTION_DAYS="${RETENTION_DAYS:-7}"
NPM_DIR="${NPM_DIR:-/opt/npm}"
GRAFANA_DIR="${GRAFANA_DIR:-/opt/grafana}"
DEST="${BACKUP_ROOT}/$(date +%F)"

[[ $EUID -eq 0 ]] || { echo "Execute como root."; exit 1; }
install -d -m 700 "$DEST"
echo "[$(date '+%F %T')] Início -> $DEST"

# Banco (formato custom, comprimido). Avisos sobre FKs circulares do TimescaleDB são esperados.
sudo -u postgres pg_dump -Fc -Z 6 zabbix > "$DEST/zabbix.dump" 2> "$DEST/pg_dump.log" || {
  echo "ERRO no pg_dump — veja $DEST/pg_dump.log"; exit 1; }

# Configurações
tar czf "$DEST/configs.tar.gz" --ignore-failed-read \
  /etc/zabbix \
  /etc/apache2/sites-available/zabbix.conf \
  /etc/apache2/ports.conf \
  /etc/php/8.3/apache2/conf.d/99-zabbix.ini \
  /usr/lib/zabbix/alertscripts \
  /usr/lib/zabbix/externalscripts \
  /etc/postgresql/16/main/postgresql.conf \
  /etc/postgresql/16/main/pg_hba.conf \
  "$NPM_DIR" \
  "$GRAFANA_DIR" 2>/dev/null

# Volume do Grafana (se existir)
GF_VOL="$(docker volume ls -q 2>/dev/null | grep -E 'grafana-data$' | head -n1 || true)"
if [[ -n "$GF_VOL" ]]; then
  docker run --rm -v "${GF_VOL}:/data:ro" -v "${DEST}:/out" alpine \
    tar czf /out/grafana-data.tar.gz -C /data .
fi

chmod 600 "$DEST"/*
find "$BACKUP_ROOT" -mindepth 1 -maxdepth 1 -type d -mtime +"$RETENTION_DAYS" -exec rm -rf {} +

du -sh "$DEST"
echo "[$(date '+%F %T')] Fim. Lembre de copiar $BACKUP_ROOT para fora do servidor."
