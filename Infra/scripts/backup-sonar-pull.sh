#!/usr/bin/env bash
# Data host: independent offsite copy, checksum validation, 30-day retention.
set -euo pipefail
umask 077
DEST=/home/ubuntu/classet-sonar-backups-offsite
SRC=/home/ubuntu/classet-sonar-backups
METRICS=/var/lib/node_exporter/textfile/classet_sonar_backup.prom
mkdir -p "$DEST"
exec 9>"$DEST/.lock"
flock -n 9 || exit 1
exec >>"$DEST/pull.log" 2>&1
mtime=0
metrics() {
  local tmp
  tmp=$(mktemp "${METRICS}.XXXXXX")
  printf 'classet_sonar_backup_last_run_success %s\nclasset_sonar_backup_newest_dump_mtime_seconds %s\n' "$1" "$mtime" > "$tmp"
  chmod 644 "$tmp"
  mv "$tmp" "$METRICS"
}
trap 'metrics 0; echo "$(date -Is) pull failed"' ERR
rsync -a --include='sonar-*.dump' --include='sonar-*.dump.sha256' --exclude='*' "classet-service:$SRC/" "$DEST/"
newest=$(ssh classet-service "find $SRC -maxdepth 1 -name 'sonar-*.dump' -printf '%f\\n' | sort | tail -1")
[[ "$newest" =~ ^sonar-[0-9]{8}-[0-9]{6}\.dump$ ]]
test -s "$DEST/$newest"
(cd "$DEST"; sha256sum -c "$newest.sha256")
remote=$(ssh classet-service "sha256sum $SRC/$newest")
local_hash=$(sha256sum "$DEST/$newest")
test "${remote%% *}" = "${local_hash%% *}"
mtime=$(stat -c %Y "$DEST/$newest")
test "$(( $(date +%s) - mtime ))" -lt 93600
find "$DEST" -maxdepth 1 -type f \( -name 'sonar-*.dump' -o -name 'sonar-*.dump.sha256' \) -mtime +30 -delete
metrics 1
echo "$(date -Is) OK $newest checksum verified"
