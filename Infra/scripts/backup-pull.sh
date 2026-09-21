#!/bin/bash
# 서비스 서버 DB 덤프를 데이터 서버로 끌어와 보관한다 (오프사이트 사본. 05 §17.7, 01 §10. Jira S15P21A607-165)
#
# 데이터 EC2 에서 cron 이 부른다:  0 5 * * * /home/ubuntu/S15P21A607/Infra/scripts/backup-pull.sh
#
# 서비스 서버 backup-db.sh(04:30) 가 만든 덤프를 30분 뒤 rsync 로 받고, 가장 새 파일의 sha256 을 양쪽에서 대조한다.
# 연결은 issue-handoff.sh 와 같은 전용 키·별칭 classet-service (05 §16.2). 서비스 서버에는 쓰지 않고 읽기만 한다.
# 결과는 node_exporter 텍스트파일 수집기로 내보내 Grafana 알림이 본다 (05 §15.7 "오프사이트 백업 오래됨").
# 이 서버에는 Mattermost webhook 이 없으므로 직접 알리지 않는다.
set -uo pipefail

REMOTE=${BACKUP_PULL_REMOTE:-classet-service}
SRC_DIR=/home/ubuntu/classet-backups
DEST=/home/ubuntu/classet-backups-offsite
KEEP_DAYS=30                       # 서비스 서버(14일)보다 길게. 원본이 지워진 뒤에도 사본은 남는다
MAX_AGE_HOURS=26                   # 04:30 백업이 빠졌으면 가장 새 덤프가 하루 넘게 오래된 것이다
TEXTFILE_DIR=/var/lib/node_exporter/textfile
LOG="$DEST/pull.log"

mkdir -p "$DEST"
log() { echo "[$(date -Is)] $*" >> "$LOG"; }

# 실행 결과를 지표 파일로 남긴다. 디렉터리가 없으면(텍스트파일 수집기 미설정) 조용히 건너뛴다
write_metrics() {  # $1 = 1 성공 / 0 실패
  [ -d "$TEXTFILE_DIR" ] || return 0
  local newest count bytes mtime tmp
  newest=$(ls -1t "$DEST"/classet-*.dump 2>/dev/null | head -1)
  count=$(find "$DEST" -maxdepth 1 -name 'classet-*.dump' | wc -l)
  bytes=$(find "$DEST" -maxdepth 1 -name 'classet-*.dump' -printf '%s\n' | awk '{s+=$1} END {print s+0}')
  mtime=0; [ -n "$newest" ] && mtime=$(stat -c %Y "$newest")
  tmp=$(mktemp)
  cat > "$tmp" <<EOF
# HELP classet_backup_offsite_last_run_timestamp_seconds backup-pull.sh 가 마지막으로 끝난 시각
# TYPE classet_backup_offsite_last_run_timestamp_seconds gauge
classet_backup_offsite_last_run_timestamp_seconds $(date +%s)
# HELP classet_backup_offsite_last_run_success 마지막 실행 성공 여부 (1 성공, 0 실패)
# TYPE classet_backup_offsite_last_run_success gauge
classet_backup_offsite_last_run_success $1
# HELP classet_backup_offsite_newest_dump_mtime_seconds 보관 중인 가장 새 덤프의 수정 시각 (= 서비스 서버 백업 시각)
# TYPE classet_backup_offsite_newest_dump_mtime_seconds gauge
classet_backup_offsite_newest_dump_mtime_seconds $mtime
# HELP classet_backup_offsite_dump_count 보관 중인 덤프 수
# TYPE classet_backup_offsite_dump_count gauge
classet_backup_offsite_dump_count $count
# HELP classet_backup_offsite_dump_bytes 보관 중인 덤프 총 바이트
# TYPE classet_backup_offsite_dump_bytes gauge
classet_backup_offsite_dump_bytes $bytes
EOF
  chmod 644 "$tmp" && mv -f "$tmp" "$TEXTFILE_DIR/classet_backup_offsite.prom"
}

fail() { log "실패: $1"; write_metrics 0; exit 1; }

# 1) 받기. 이미 있는 파일은 다시 받지 않는다 (덤프는 불변). 서비스 서버 쪽 삭제는 따라가지 않는다 (--delete 없음)
rsync -a --ignore-existing --include='classet-*.dump' --exclude='*' "$REMOTE:$SRC_DIR/" "$DEST/" 2>>"$LOG" \
  || fail "rsync 실패 (서비스 서버 접속 또는 전송)"

# 2) 가장 새 덤프의 sha256 을 양쪽에서 대조. 다르면 사본을 지우고 실패한다 (다음 실행이 다시 받는다)
newest=$(ssh "$REMOTE" "ls -1t $SRC_DIR/classet-*.dump 2>/dev/null | head -1") || fail "서비스 서버 목록 조회 실패"
[ -n "$newest" ] || fail "서비스 서버에 덤프가 없다"
name=$(basename "$newest")
[ -f "$DEST/$name" ] || fail "받은 뒤에도 사본이 없다: $name"
remote_sha=$(ssh "$REMOTE" "sha256sum $newest" | cut -d' ' -f1)
local_sha=$(sha256sum "$DEST/$name" | cut -d' ' -f1)
if [ "$remote_sha" != "$local_sha" ]; then
  rm -f "$DEST/$name"
  fail "sha256 불일치: $name (사본 삭제)"
fi

# 3) 신선도. rsync -a 가 원본 mtime 을 보존하므로 이 값이 서비스 서버 백업 시각이다
age_h=$(( ( $(date +%s) - $(stat -c %Y "$DEST/$name") ) / 3600 ))
[ "$age_h" -le "$MAX_AGE_HOURS" ] || fail "가장 새 덤프가 ${age_h}시간 전 것이다: $name (서비스 서버 백업 확인)"

# 4) 보관 기간이 지난 사본 정리. 로그는 남긴다
find "$DEST" -maxdepth 1 -name 'classet-*.dump' -mtime "+$KEEP_DAYS" -delete

kept=$(find "$DEST" -maxdepth 1 -name 'classet-*.dump' | wc -l)
log "성공 $name sha256 일치, ${age_h}시간 전 덤프, 보관 ${kept}개"
write_metrics 1
