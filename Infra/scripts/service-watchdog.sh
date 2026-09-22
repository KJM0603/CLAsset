#!/bin/bash
# 서비스 서버가 통째로 멈췄는지 바깥(데이터 서버)에서 본다 (05 §15.13. Jira S15P21A607-205)
#
# 데이터 EC2 에서 cron 이 1분마다 부른다:  * * * * * /home/ubuntu/classet-ops/service-watchdog.sh
# (레포 파일의 사본이다. 데이터 서버 클론은 AI 담당이 갱신하므로 클론 경로를 쓰지 않는다. 갱신은 05 §15.13)
#
# 서비스 서버의 알림(Grafana)은 서비스 서버 안에서 돈다. EC2·Docker·nginx·Grafana 가 멈추면 알림을 보낼 쪽도 같이 멈춰서
# 아무 알림이 오지 않는다(05 §15.7). 이 스크립트는 사용자와 같은 공인 주소로 Grafana 상태 주소를 불러, 서비스 서버의 알림이
# 바깥에서 닿는지 본다. 연속 3번(약 3분) 닿지 않으면 Mattermost 로 알리고, 그대로면 4시간마다 다시 알리고, 닿으면 복구를 알린다.
# 사이트 첫 화면도 같이 불러 "서버가 통째로 멈췄는지 / Grafana 만 멈췄는지"를 알림에 적는다. 사이트만 실패하는 경우는
# 서비스 서버 Grafana 가 살아 있으므로 거기(Blackbox, 05 §15.9)서 알린다. 여기서 또 알리지 않는다.
#
# 이 감시가 멈추는 것은 서비스 서버 Grafana 가 본다. 돌 때마다 node_exporter 텍스트파일 지표에 시각을 남기고, 규칙
# "서비스 서버 바깥 감시 멈춤"이 10분 넘게 갱신이 없으면 울린다. 알림 경로(webhook 파일)가 없으면 지표를 갱신하지 않아
# 같은 규칙이 울린다. 알릴 수 없는 감시를 조용히 두지 않기 위해서다.
set -uo pipefail

DOMAIN=${WATCHDOG_DOMAIN:-j15a607.p.ssafy.io}
GRAFANA_URL=${WATCHDOG_GRAFANA_URL:-https://$DOMAIN/grafana/api/health}
SITE_URL=${WATCHDOG_SITE_URL:-https://$DOMAIN/}
# MATTERMOST_WEBHOOK_URL=... 한 줄. 서비스 서버 Infra/.env 와 같은 값이고 사용자가 넣는다 (권한 600)
ENV_FILE=${WATCHDOG_ENV_FILE:-/home/ubuntu/.config/classet/watchdog.env}
STATE_DIR=${WATCHDOG_STATE_DIR:-/home/ubuntu/classet-watchdog}
TEXTFILE_DIR=${WATCHDOG_TEXTFILE_DIR:-/var/lib/node_exporter/textfile}
DRY_RUN=${WATCHDOG_DRY_RUN:-0}   # 1 이면 보내지 않고 보낼 본문만 출력한다 (시험용. 알림 경로가 없어도 돈다)
THRESHOLD=3                      # 연속 몇 번 실패하면 알리나. 1분 간격이라 약 3분
REPEAT_SECONDS=14400             # 멈춘 채면 4시간마다 다시 알린다 (Grafana 알림 경로와 같은 간격)

mkdir -p "$STATE_DIR" || exit 1
LOG="$STATE_DIR/watchdog.log"
STATE="$STATE_DIR/state"
log() { echo "[$(date -Is)] $*" >> "$LOG"; }

# 앞 실행이 아직 돌면 이번은 건너뛴다 (두 곳 모두 시간 초과여도 20초라 보통은 겹치지 않는다)
exec 9>"$STATE_DIR/lock"
flock -n 9 || exit 0

# 끝의 CR 은 지운다 (Windows 에서 만든 파일이면 주소 끝에 붙어 전송이 계속 실패한다)
webhook=$(awk '/^MATTERMOST_WEBHOOK_URL=/ { sub(/^MATTERMOST_WEBHOOK_URL=/, ""); sub(/\r$/, ""); print; exit }' "$ENV_FILE" 2>/dev/null)
if [ -z "$webhook" ] && [ "$DRY_RUN" != 1 ]; then
  # 알릴 수 없으면 감시하지 않은 것으로 둔다 (지표를 갱신하지 않는다). 로그는 한 시간에 한 번만 남긴다
  [ "$(date +%M)" = 00 ] && log "알림 경로 없음: $ENV_FILE 에 MATTERMOST_WEBHOOK_URL 이 없다 (05 §15.13)"
  exit 1
fi

# URL 한 곳을 부른다. 200 이면 빈 출력, 아니면 실패 이유
probe() {
  local code rc
  code=$(curl -s -o /dev/null -w '%{http_code}' --connect-timeout 5 --max-time 10 "$1")
  rc=$?
  if [ "$rc" -ne 0 ]; then
    case "$rc" in
      6) echo "주소 조회 실패" ;;
      7) echo "연결 거부" ;;
      28) echo "시간 초과" ;;
      35 | 51 | 58 | 60) echo "TLS·인증서 오류" ;;
      *) echo "curl 종료 코드 $rc" ;;
    esac
  elif [ "$code" != 200 ]; then
    echo "HTTP $code"
  fi
}

# 표준입력 → {"text":"..."}. 본문은 이 스크립트가 만든 문구뿐이라 역슬래시·따옴표·줄바꿈만 이스케이프한다
json_text() {
  printf '{"text":"'
  awk 'BEGIN { ORS = "" } { gsub(/\\/, "\\\\"); gsub(/"/, "\\\""); if (NR > 1) print "\\n"; print }'
  printf '"}'
}

send() {  # $1 = 본문 (Mattermost 마크다운)
  local payload
  payload=$(printf '%s' "$1" | json_text)
  if [ "$DRY_RUN" = 1 ]; then
    echo "[DRY_RUN] $payload"
    return 0
  fi
  # webhook 주소는 명령 인자로 넘기지 않는다 (ps 에 보인다). curl 설정을 표준입력으로 준다
  printf 'url = "%s"\n' "$webhook" | curl -fsS -o /dev/null --max-time 10 -K - \
    -X POST -H 'Content-Type: application/json' --data-binary "$payload"
}

grafana=$(probe "$GRAFANA_URL")
site=$(probe "$SITE_URL")
now=$(date +%s)

fails=0; alerted=0; since=0; last_sent=0
if [ -f "$STATE" ]; then
  read -r fails alerted since last_sent < "$STATE"
  for v in "$fails" "$alerted" "$since" "$last_sent"; do
    case "$v" in
      '' | *[!0-9]*) log "상태 파일을 읽지 못해 처음부터 센다: $(head -c 80 "$STATE")"; fails=0; alerted=0; since=0; last_sent=0; break ;;
    esac
  done
fi

if [ -z "$grafana" ]; then
  if [ "$alerted" = 1 ]; then
    # 복구 알림을 보냈을 때만 상태를 비운다. 못 보냈으면 그대로 두어 다음 실행에서 다시 보낸다
    if send ":white_check_mark: **서비스 서버 감시가 다시 닿아요** 약 $(( (now - since + 59) / 60 ))분 동안 닿지 않았어요 (사이트: ${site:-정상})"; then
      log "복구 알림 보냄 (연속 실패 ${fails}번 뒤)"
      fails=0; alerted=0; since=0; last_sent=0
    else
      log "복구 알림 전송 실패 (다음 실행에서 다시 보낸다)"
    fi
  else
    [ "$fails" -gt 0 ] && log "회복: 연속 실패 ${fails}번 뒤 정상 (알림 전)"
    fails=0; alerted=0; since=0; last_sent=0
  fi
else
  [ "$fails" -eq 0 ] && since=$now
  fails=$((fails + 1))
  log "실패 ${fails}번째: Grafana ${grafana} / 사이트 ${site:-정상}"
  if [ "$fails" -ge "$THRESHOLD" ] && { [ "$alerted" = 0 ] || [ $((now - last_sent)) -ge "$REPEAT_SECONDS" ]; }; then
    mins=$(( (now - since + 59) / 60 ))
    if [ -n "$site" ]; then
      head=":rotating_light::rotating_light: **서비스 서버에 접속이 안 돼요** :rotating_light::rotating_light: 약 ${mins}분째 사이트와 Grafana 가 모두 응답하지 않아요"
    else
      head=":warning: **서비스는 응답하는데 Grafana 가 응답하지 않아요** :warning: 약 ${mins}분째예요. 그동안 서비스 서버의 다른 알림이 오지 않아요"
    fi
    msg="${head}
사이트: ${site:-정상} / Grafana: ${grafana}
서비스 서버가 멈추면 그 안의 Grafana 알림도 오지 않아서, 데이터 서버의 바깥 감시가 대신 보낸 알림이에요 (05 §15.13)
:point_right: https://${DOMAIN}/"
    if send "$msg"; then
      alerted=1
      last_sent=$now
      log "알림 보냄 (연속 실패 ${fails}번)"
    else
      log "알림 전송 실패 (다음 실행에서 다시 보낸다)"
    fi
  fi
fi
echo "$fails $alerted $since $last_sent" > "$STATE"

# 이번 실행 결과를 지표로 남긴다. 디렉터리가 없으면(텍스트파일 수집기 미설정) 건너뛴다.
# 같은 디렉터리에 .prom 이 아닌 임시 파일로 쓰고 이름을 바꾼다 (수집기는 *.prom 만 읽는다)
if [ -d "$TEXTFILE_DIR" ]; then
  tmp=$(mktemp "$TEXTFILE_DIR/.classet_service_watchdog.XXXXXX") || exit 1
  cat > "$tmp" <<EOF
# HELP classet_service_watchdog_last_run_timestamp_seconds service-watchdog.sh 가 마지막으로 끝난 시각 (알림 경로가 있을 때만 갱신)
# TYPE classet_service_watchdog_last_run_timestamp_seconds gauge
classet_service_watchdog_last_run_timestamp_seconds $now
# HELP classet_service_watchdog_consecutive_failures 서비스 서버 Grafana 에 연속으로 닿지 않은 횟수
# TYPE classet_service_watchdog_consecutive_failures gauge
classet_service_watchdog_consecutive_failures $fails
# HELP classet_service_watchdog_probe_success 바깥에서 부른 결과 (1 성공, 0 실패)
# TYPE classet_service_watchdog_probe_success gauge
classet_service_watchdog_probe_success{target="grafana"} $([ -z "$grafana" ] && echo 1 || echo 0)
classet_service_watchdog_probe_success{target="site"} $([ -z "$site" ] && echo 1 || echo 0)
EOF
  chmod 644 "$tmp" && mv -f "$tmp" "$TEXTFILE_DIR/classet_service_watchdog.prom"
fi
