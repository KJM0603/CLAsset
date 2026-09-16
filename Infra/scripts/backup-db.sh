#!/bin/bash
# 서비스 서버 PostgreSQL 일일 백업 (S15P21A607-166. 절차·복구는 05 §17, 설계는 01 §10)
#
# cron 이 부른다:  30 4 * * * /home/ubuntu/S15P21A607/Infra/scripts/backup-db.sh
#
# 값(DB 비밀번호·webhook)은 컨테이너 환경변수와 서버 .env 에서만 읽고 로그·프로세스 인자에 남기지 않는다.
# 덤프는 custom 포맷(-Fc)이다. 압축돼 있고 pg_restore 로 테이블 단위 선택 복구가 된다.
set -uo pipefail

INFRA=/home/ubuntu/S15P21A607/Infra
DEST=/home/ubuntu/classet-backups
KEEP_DAYS=14
MIN_BYTES=1000000            # 정상 덤프는 14MB 대다. 이보다 작으면 뭔가 잘못된 것이다 (2026-09-16 실측)
COMPOSE="docker compose -f docker-compose.yml -f docker-compose.prod.yml"

STAMP=$(date +%Y%m%d-%H%M%S)
FILE="$DEST/classet-$STAMP.dump"
LOG="$DEST/backup.log"

mkdir -p "$DEST"

log() { echo "[$(date -Is)] $*" >> "$LOG"; }

# 실패가 조용히 지나가면 안 된다. 백업이 없는 줄 모르는 것이 가장 나쁜 상태다.
# Jenkins 배포 알림과 같은 Mattermost 채널로 보낸다 (05 §15.7)
fail() {
  log "실패: $1"
  local url
  url=$(grep -m1 '^MATTERMOST_WEBHOOK_URL=' "$INFRA/.env" 2>/dev/null | cut -d= -f2-)
  if [ -n "${url:-}" ]; then
    printf '{"text":":floppy_disk: **DB 백업 실패** — %s\\n로그: %s"}' "$1" "$LOG" > "$DEST/.alert.json"
    curl -fsS -o /dev/null --max-time 10 -X POST -H 'Content-Type: application/json' \
      -d @"$DEST/.alert.json" "$url" || log "알림 전송도 실패"
  fi
  exit 1
}

cd "$INFRA" || fail "Infra 디렉터리가 없다"

# 1) 덤프. db 컨테이너 안에서 실행하므로 호스트에 psql 이 없어도 된다
$COMPOSE exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$FILE" 2>>"$LOG" \
  || fail "pg_dump 실패 (로그 확인)"

# 2) 검증. 파일이 생겼다고 복구되는 것은 아니다. 목록을 읽어 TABLE DATA 가 있는지까지 본다
SIZE=$(stat -c %s "$FILE" 2>/dev/null || echo 0)
[ "$SIZE" -ge "$MIN_BYTES" ] || fail "덤프 크기가 작다 ($SIZE 바이트)"
TABLES=$($COMPOSE exec -T db pg_restore -l < "$FILE" 2>>"$LOG" | grep -c 'TABLE DATA')
[ "${TABLES:-0}" -ge 1 ] || fail "덤프에서 TABLE DATA 를 찾지 못했다"

# 3) 보관 기간이 지난 덤프 정리. 로그는 남긴다
find "$DEST" -maxdepth 1 -name 'classet-*.dump' -mtime "+$KEEP_DAYS" -delete

KEPT=$(find "$DEST" -maxdepth 1 -name 'classet-*.dump' | wc -l)
log "성공 $(basename "$FILE") ${SIZE} 바이트, TABLE DATA ${TABLES}개, 보관 ${KEPT}개"
