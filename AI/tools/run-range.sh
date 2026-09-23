#!/usr/bin/env bash
# 여러 달을 순차 실행하고 달마다 완료 보고를 남긴다.
#
#   bash AI/tools/run-range.sh 2026-07 2015-03          # 역순
#   RUN_GMS=1 bash AI/tools/run-range.sh 2020-01 2020-12 # 정순, GMS 포함
#   SPARK_MASTER=yarn SPARK_IO=hdfs TWO_NODE=1 EXECUTORS=3 EXECUTOR_CORES=2 \
#     EXECUTOR_MEMORY=1536m EXECUTOR_PYSPARK_MEMORY=1536m EXECUTOR_MEMORY_OVERHEAD=384m \
#     bash AI/tools/run-range.sh 2018-03 2015-03          # 2노드 (Infra/docs/08 §11)
#
# 환경변수는 run-month.sh 로 그대로 넘어간다.  단 BASE·RUN_ID·HDFS_MONTH_DIR 는 달마다
# 달라야 하므로 여기서는 받지 않는다.  $DATA_ROOT/STOP-range 파일을 만들면 지금
# 달을 마치고 멈춘다(지우고 같은 명령으로 이어서 돈다).
#
# 시작이 끝보다 뒤면 역순으로 돈다.  과거 기사는 원 출처가 사라져 본문 확보가
# 어렵기 때문에(2020년 실측 55% 실패) 최근부터 역순으로 도는 편이 쓸 만한
# 결과를 먼저 낸다.
#
# 한 달이 실패해도 멈추지 않고 다음 달로 간다.  각 달은 멱등하므로 나중에
# 같은 명령으로 이어서 채울 수 있다.
set -uo pipefail

FROM="${1:-}"
TO="${2:-}"
if [[ ! "$FROM" =~ ^[0-9]{4}-[0-9]{2}$ || ! "$TO" =~ ^[0-9]{4}-[0-9]{2}$ ]]; then
  echo "사용법: $0 <시작 YYYY-MM> <끝 YYYY-MM>" >&2
  exit 2
fi

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DATA_ROOT="${DATA_ROOT:-/home/ubuntu/classet-data}"
# Spark 를 마친 달의 입력을 지워 디스크를 회수한다.  137개월이면 입력만
# 약 56GB 라 그냥 두면 쌓인다.  GCS 에 원본이 남아 있어 다시 받을 수 있다.
PRUNE_INPUT="${PRUNE_INPUT:-1}"
STOP_FILE="$DATA_ROOT/STOP-range"

for v in BASE RUN_ID HDFS_MONTH_DIR; do
  if [[ -n "${!v:-}" ]]; then
    echo "$v 가 환경에 있다($v=${!v}). 모든 달이 같은 경로를 쓰게 되므로 run-range 에서는 받지 않는다." >&2
    exit 2
  fi
done
if [[ -e "$STOP_FILE" ]]; then
  echo "$STOP_FILE 가 있다. 지우고 다시 실행하라." >&2
  exit 2
fi

months() {
  local a="$1" b="$2" step=1 cur
  local ai=$(( 10#${a%-*} * 12 + 10#${a#*-} - 1 ))
  local bi=$(( 10#${b%-*} * 12 + 10#${b#*-} - 1 ))
  (( ai > bi )) && step=-1
  cur=$ai
  while :; do
    printf '%04d-%02d\n' $(( cur / 12 )) $(( cur % 12 + 1 ))
    (( cur == bi )) && break
    cur=$(( cur + step ))
  done
}

MONTHS=($(months "$FROM" "$TO"))
TOTAL=${#MONTHS[@]}
RUN0=$(date +%s)
declare -i DONE=0 FAILED=0

echo "════════════════════════════════════════════════════════════════════"
echo " 범위 $FROM → $TO  ($TOTAL 개월)   시작 $(TZ=Asia/Seoul date '+%F %H:%M:%S')"
echo " GMS $( [[ -n "${RUN_GMS:-}" ]] && echo 켜짐 || echo 꺼짐 )"
echo " Spark ${SPARK_MASTER:-local[4]} / 입출력 ${SPARK_IO:-local}$( [[ -n "${TWO_NODE:-}" ]] && echo ' / 2노드' )"
[[ -n "${GMS_CAMPAIGN_MAX_CREDITS:-}" ]] && echo " 크레딧 상한 ${GMS_CAMPAIGN_MAX_CREDITS} (캠페인 누적)"
echo "════════════════════════════════════════════════════════════════════"

for MONTH in "${MONTHS[@]}"; do
  if [[ -e "$STOP_FILE" ]]; then
    echo ""
    echo "STOP 파일 발견 — $MONTH 전에 멈춘다 ($STOP_FILE)"
    break
  fi
  DONE+=1
  M0=$(date +%s)
  echo ""
  echo "──────── [$DONE/$TOTAL] $MONTH  $(TZ=Asia/Seoul date '+%F %H:%M:%S') ────────"
  bash "$HERE/run-month.sh" "$MONTH" > "$DATA_ROOT/run-$MONTH.log" 2>&1
  RC=$?
  ELAPSED=$(( $(date +%s) - M0 ))

  BASE="$DATA_ROOT/rehearsal-$MONTH"
  PYTHONIOENCODING=utf-8 python3 - "$BASE" "$MONTH" "$RC" "$ELAPSED" "$DATA_ROOT" <<'PY'
import json, pathlib, sys, collections
base, month, rc, elapsed, root = pathlib.Path(sys.argv[1]), sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), sys.argv[5]

def load(path):
    try:
        return json.loads(pathlib.Path(path).read_text(encoding='utf-8'))
    except Exception:
        return {}

timings = load(base / 'timings.json')
order = ('dry_run_detail', 'dry_run_population', 'export_detail', 'export_population',
         'download_detail', 'download_population', 'hdfs_put', 'spark', 'hdfs_get', 'intake', 'gms')
rows = [(k, timings[k]['seconds']) for k in order
        if isinstance(timings.get(k), dict) and (timings[k].get('seconds') or 0) > 0]
print('  단계별 소요')
for name, seconds in rows:
    print('    %-20s %8.1f초' % (name, seconds))
print('    %-20s %8.1f초  (벽시계 %d분 %d초)' % ('합계', sum(s for _, s in rows), elapsed // 60, elapsed % 60))

spark = load(base / 'spark-run.json')
inp = timings.get('input') or {}
scan = timings.get('scan_bytes') or {}
print('  규모')
print('    입력 %s파일 %s행 | 스캔 %.1f GB | 군집 %s | 후보 %s'
      % (inp.get('detailFiles', '-'), inp.get('detailRows', '-'),
         (scan.get('total') or 0) / 1e9, spark.get('clusterCount', '-'), spark.get('candidateCount', '-')))
mode = timings.get('spark_mode') or {}
if mode:
    print('    실행 %s / %s%s | executor %s×%s코어 %s | NodeManager %s'
          % (mode.get('master'), mode.get('io'), ' / 2노드' if mode.get('twoNode') else '',
             mode.get('executors'), mode.get('executorCores'), mode.get('executorMemory'), mode.get('runningNodes')))

result = load(base / 'gms' / 'collection-result.json')
if result:
    calls = [c for c in (result.get('gmsCalls') or []) if not c.get('cacheHit')]
    credits = sum(c.get('estimatedCredits') or 0 for c in calls)
    fails = collections.Counter(f.get('code') for f in result.get('failures', []))
    print('  GMS')
    print('    후보 %s | 발행 %s | 실호출 %d건 | 크레딧 %.0f'
          % (result.get('candidateCount'), result.get('publishedCount'), len(calls), credits))
    print('    실패: %s' % (fails.most_common(4) or '없음'))
    snap = load(base / 'gms' / 'issue-snapshot.json')
    issues = snap.get('issues') or []
    if issues:
        kinds = collections.Counter(i.get('eventType') for i in issues)
        archived = sum(1 for i in issues for s in i.get('sources', []) if s.get('retrieval'))
        print('    유형: %s | 아카이브 출처 %d건' % (kinds.most_common(), archived))

        # 두 정책을 나란히 보여준다.  현재 화면은 보도량으로 줄을 세우고 시황
        # 보도를 그대로 내보낸다.  제안 정책은 실물 채널이 없는 정보 충격을
        # 빼고, 사건일에 시장이 실제로 얼마나 움직였는지로 줄을 세운다.
        def ranked(issue):
            r = issue.get('ranking') or {}
            return (0 if r.get('burstEvidence') == 'CONFIRMED' else 1,
                    -(r.get('publisherCount') or 0), -(r.get('articleCount') or 0),
                    issue['eventStartDate'])

        def explains(issue):
            if issue.get('eventType') == 'MARKET_STRESS':
                return False
            channels = issue.get('macroVariables') or []
            if issue.get('eventType') == 'MARKET_CATALYST' and channels:
                return bool(set(channels) - {'RISK_APPETITE'})
            return True

        moves = {}
        series = pathlib.Path('/home/ubuntu/assets-2015-2026.json')
        if series.exists():
            raw = json.loads(series.read_text(encoding='utf-8'))
            close = {d: v['EQUITY'] for d, v in raw}
            order = [d for d, _ in raw]
            for n in range(1, len(order)):
                moves[order[n]] = close[order[n]] / close[order[n - 1]] - 1
            scale = sorted(abs(v) for v in moves.values())

        def reaction(issue):
            from datetime import date, timedelta
            day = date.fromisoformat(issue['eventStartDate'])
            for step in range(6):
                key = (day + timedelta(days=step)).isoformat()
                if key in moves:
                    size = abs(moves[key])
                    beat = sum(1 for v in scale if v < size)
                    return 100.0 * beat / len(scale), moves[key]
            return None, None

        def line(issue, prefix=''):
            r = issue.get('ranking') or {}
            via = 'ARC' if any(s.get('retrieval') for s in issue.get('sources', [])) else 'LIVE'
            pctile, move = reaction(issue) if moves else (None, None)
            tail = '' if pctile is None else '  (%+.2f%%, %.0f분위)' % (move * 100, pctile)
            print('    %s%s [%s] pub=%-3s %s%s'
                  % (prefix, issue['eventStartDate'], via, r.get('publisherCount'), issue['title'][:48], tail))

        print('  [현재 정책] 발행 %d건 — 보도량순' % len(issues))
        for issue in sorted(issues, key=ranked):
            line(issue)

        kept = [i for i in issues if explains(i)]
        dropped = [i for i in issues if not explains(i)]
        if moves:
            kept.sort(key=lambda i: (-(reaction(i)[0] or 0), ranked(i)))
        else:
            kept.sort(key=ranked)
        print('  [①② 적용] %d건 — 시장 반응순, 실물 채널 없는 정보 충격 제외' % len(kept))
        for issue in kept:
            line(issue)
        if dropped:
            print('    제외 %d건: %s' % (len(dropped), ' / '.join(i['title'][:30] for i in dropped)))

campaign = sorted(pathlib.Path(root, 'campaign-11y').glob('*.json'))
if campaign:
    data = load(campaign[0])
    used = sum(e.get('estimatedCredits') or 0 for e in data.get('ledger', []))
    print('  캠페인 누적 %.0f 크레딧 / 호출 %d' % (used, data.get('calls', 0)))
print('  종료 코드 %d %s' % (rc, '' if rc == 0 else '  ← 실패'))
PY

  if [[ "$PRUNE_INPUT" == 1 && $RC -eq 0 && -f "$BASE/spark-intake-export/completion-manifest.json" ]]; then
    SIZE=$(du -sm "$BASE/input" 2>/dev/null | cut -f1)
    rm -rf "$BASE/input"
    echo "  입력 삭제 ${SIZE:-0}MB 회수 (GCS 에 원본 있음)"
  fi
  echo "  디스크 여유 $(df -h "$DATA_ROOT" | awk 'NR==2{print $4}')"
  (( RC != 0 )) && FAILED+=1
done

echo ""
echo "════════════════════════════════════════════════════════════════════"
printf ' 전체 종료  %d개월 중 실패 %d  총 %d분\n' "$TOTAL" "$FAILED" $(( ($(date +%s) - RUN0) / 60 ))
echo "════════════════════════════════════════════════════════════════════"
echo RANGEDONE
