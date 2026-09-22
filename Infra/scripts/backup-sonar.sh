#!/usr/bin/env bash
# Service host: daily custom-format dump; atomic publish, 14-day retention.
set -euo pipefail
umask 077
DEST=/home/ubuntu/classet-sonar-backups
mkdir -p "$DEST"
exec 9>"$DEST/.lock"
flock -n 9 || exit 1
exec >>"$DEST/backup.log" 2>&1
file="$DEST/sonar-$(date +%Y%m%d-%H%M%S).dump"
tmp="$file.partial"
trap 'rm -f "$tmp"; echo "$(date -Is) backup failed"' ERR
docker exec classet-sonar-sonar-db-1 pg_dump -U sonar -d sonar -Fc > "$tmp"
test -s "$tmp"
docker exec -i classet-sonar-sonar-db-1 pg_restore -l < "$tmp" > "$DEST/.toc"
grep -q 'TABLE DATA' "$DEST/.toc"
mv "$tmp" "$file"
(cd "$DEST"; sha256sum "$(basename "$file")" > "$(basename "$file").sha256")
find "$DEST" -maxdepth 1 -type f \( -name 'sonar-*.dump' -o -name 'sonar-*.dump.sha256' \) -mtime +14 -delete
echo "$(date -Is) OK $(basename "$file") $(stat -c %s "$file") bytes"
