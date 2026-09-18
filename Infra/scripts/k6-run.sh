#!/bin/bash
# 서비스 서버 백테스트 API 부하 측정 (05 §20, 측정 규칙은 02).
#
# 사용:  VUS=10 DURATION=90s /home/ubuntu/S15P21A607/Infra/scripts/k6-run.sh
#        (스모크: VUS=1 DURATION=20s)
#        COMPARISON_GRAPHS=1 을 붙이면 비교 그래프 조회까지 넣는다 (05 §20.1)
#        K6_DIR 은 병합 전 커밋본을 시험할 때만 바꾼다 (서버 사본 sha256 을 커밋본과 대조, 05 §0)
#
# k6 컨테이너를 classet-net 에 붙여 backend:8080 에 직접 보낸다 (nginx·TLS 제외. 서버 측 p95 가 근거 지표라서).
# 실행 전후의 부하·자원·DB 크기를 env.txt 에, k6 출력을 k6.log 와 summary.json 에 남긴다.
# 끝나면 반드시 Infra/k6/cleanup.sql 로 테스트 데이터를 지운다 (05 §20.3).
set -uo pipefail

INFRA=/home/ubuntu/S15P21A607/Infra
K6_DIR=${K6_DIR:-$INFRA/k6}
DEST=/home/ubuntu/classet-k6
K6_IMAGE=${K6_IMAGE:-grafana/k6:2.2.0}      # 2026-09-17 pull 한 버전으로 고정. 바꾸면 05 §20.1 도 같이
VUS=${VUS:-10}
DURATION=${DURATION:-90s}
COMPARISON_GRAPHS=${COMPARISON_GRAPHS:-0}
BASE_URL=${BASE_URL:-http://backend:8080}
COMPOSE="docker compose -f docker-compose.yml -f docker-compose.prod.yml"

STAMP=$(date +%Y%m%d-%H%M%S)
OUT="$DEST/$STAMP"
mkdir -p "$OUT"

# 부하 전후 상태. 02 측정 규칙: 시각, load average, top 의 st, 자원, DB 크기
snapshot() {
  {
    echo "== $1 $(date -Is)"
    uptime
    top -bn1 | sed -n '3p'
    docker stats --no-stream --format '{{.Name}} cpu={{.CPUPerc}} mem={{.MemUsage}}' infra-backend-1 infra-db-1
    (cd "$INFRA" && $COMPOSE exec -T db sh -c \
      'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At -c "select '"'"'db_size='"'"' || pg_size_pretty(pg_database_size(current_database()))" -c "select '"'"'result_daily_value='"'"' || count(*) from result_daily_value"' </dev/null)
  } >> "$OUT/env.txt" 2>&1
}

# 같은 서버에서 다른 부하가 돌면 수치가 흔들린다. 막지는 않고 알려만 준다
OTHERS=$(docker ps --format '{{.Names}}' | grep -vE '^(infra-|classet-e2e-)' || true)
[ -n "$OTHERS" ] && echo "주의: 운영 외 컨테이너 실행 중 (Jenkins 빌드?): $OTHERS"

echo "출력: $OUT  (VUS=$VUS DURATION=$DURATION COMPARISON_GRAPHS=$COMPARISON_GRAPHS BASE_URL=$BASE_URL)"
{
  echo "== params VUS=$VUS DURATION=$DURATION COMPARISON_GRAPHS=$COMPARISON_GRAPHS K6_IMAGE=$K6_IMAGE"
  sha256sum "$K6_DIR/backtest-flow.js"
} >> "$OUT/env.txt"
snapshot before

docker run --rm --network classet-net --user "$(id -u):$(id -g)" \
  -v "$K6_DIR:/scripts:ro" -v "$OUT:/out" \
  -e BASE_URL="$BASE_URL" -e VUS="$VUS" -e DURATION="$DURATION" -e RUN_ID="$STAMP" -e COMPARISON_GRAPHS="$COMPARISON_GRAPHS" \
  "$K6_IMAGE" run --summary-trend-stats "avg,min,med,max,p(90),p(95),p(99)" --summary-export /out/summary.json /scripts/backtest-flow.js 2>&1 | tee "$OUT/k6.log"
RC=${PIPESTATUS[0]}

snapshot after

# 요약 한 줄 (k6 종료 코드 99 = threshold 미달, 실행 자체는 끝난 것)
if [ -f "$OUT/summary.json" ]; then
  python3 - "$OUT/summary.json" <<'PY'
import json, sys
s = json.load(open(sys.argv[1]))
m = s["metrics"]
def q(name, key):
    return m.get(name, {}).get(key)
bt = m.get("http_req_duration{name:backtest}", {})
print("backtest p50=%.0fms p95=%.0fms p99=%.0fms max=%.0fms" % (bt.get("med", 0), bt.get("p(95)", 0), bt.get("p(99)", 0), bt.get("max", 0)))
for name in ("graph", "graph_comparison"):
    t = m.get("http_req_duration{name:%s}" % name)
    if t:
        print("%s p50=%.0fms p95=%.0fms p99=%.0fms max=%.0fms" % (name, t.get("med", 0), t.get("p(95)", 0), t.get("p(99)", 0), t.get("max", 0)))
print("전체 요청 %d건, 실패율 %.2f%%, 반복 %d회" % (q("http_reqs", "count") or 0, 100 * (q("http_req_failed", "value") or 0), q("iterations", "count") or 0))
PY
fi
echo "k6 종료 코드: $RC (99 는 잠정 기준 미달, 0 은 통과)"
echo "다음: Grafana 확인(5분 뒤) → 정리: cd $INFRA && $COMPOSE exec -T db sh -c 'psql -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\" -v ON_ERROR_STOP=1' < k6/cleanup.sql"
exit "$RC"
