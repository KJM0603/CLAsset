#!/usr/bin/env bash
# Infra/scripts/exp-month-run.sh — 2노드 월 단위 실험 회차 실행기 (Infra/docs/08 §11). 데이터 서버에서 실행
# 사용: exp-month-run.sh <구성> <회차> [YYYY-MM=2020-06]
#   L4      운영 기본값 그대로 (local[4], file://, driver 10g)
#   W       2노드 YARN, executor 3 × (2코어, 힙 1536m, pyspark 1536m, overhead 384m)
#   W3      W 와 같되 pyspark 제한 없음, overhead 1920m (W 가 Python 워커 메모리로 실패할 때)
#   B2      2노드 YARN, executor 3 × (1코어, 힙 2g, pyspark 1g, overhead 384m) — 2026-09-22 검증 형태
#   Wsingle W 설정을 단일 노드 YARN + HDFS 로 (전환 전 기능 확인용)
# 입력은 ~/classet-data/rehearsal-<달>/ 의 것을 하드링크로 쓴다(재다운로드·BigQuery export 없음).
# RUN_ID 를 환경에 주면 그 값을 쓴다(같은 RUN_ID 로 artifactHash 를 직접 비교할 때).
# 회차 폴더 ~/classet-data/exp-month/<구성>-<회차>-<달>/ 가 run-month.sh 의 BASE 가 된다.
set -u
CFG=${1:?"구성(L4|W|W3|B2|Wsingle)"}; N=${2:?"회차"}; MONTH=${3:-2020-06}
REPO=${REPO:-$HOME/S15P21A607}
BUCKET=${BUCKET:-gs://classet-rehearsal-2024-791f0e83-20260917}
SRC=$HOME/classet-data/rehearsal-$MONTH
RUN="$CFG-$N-$MONTH"; DIR=$HOME/classet-data/exp-month/$RUN

[ -e "$DIR" ] && { echo "이미 있음: $DIR" >&2; exit 3; }
compgen -G "$SRC/input/*.json.gz" >/dev/null || { echo "입력 없음: $SRC/input" >&2; exit 3; }
[ -f "$SRC/sql/population-export.sql" ] || { echo "SQL 없음: $SRC/sql" >&2; exit 3; }
# GCS 에 원본이 없으면 run-month 가 BigQuery export 를 다시 한다(과금). 여기서 막는다
gcloud storage ls "$BUCKET/classet/rehearsal-$MONTH/detail/" >/dev/null 2>&1 \
  || { echo "GCS 에 $MONTH 상세 export 가 없다" >&2; exit 3; }
pgrep -f spark-submit >/dev/null && { echo "다른 spark-submit 이 돌고 있다" >&2; exit 3; }

ENVS=()
case "$CFG" in
  L4) ;;
  W|W3|B2|Wsingle)
    ENVS=(SPARK_MASTER=yarn SPARK_IO=hdfs EXECUTORS=3 YARN_DRIVER_MEMORY=3g HDFS_MONTH_DIR="/classet/exp-month/$RUN")
    case "$CFG" in
      W|Wsingle) ENVS+=(EXECUTOR_CORES=2 EXECUTOR_MEMORY=1536m EXECUTOR_PYSPARK_MEMORY=1536m EXECUTOR_MEMORY_OVERHEAD=384m) ;;
      W3)        ENVS+=(EXECUTOR_CORES=2 EXECUTOR_MEMORY=1536m EXECUTOR_PYSPARK_MEMORY= EXECUTOR_MEMORY_OVERHEAD=1920m) ;;
      B2)        ENVS+=(EXECUTOR_CORES=1 EXECUTOR_MEMORY=2g EXECUTOR_PYSPARK_MEMORY=1g EXECUTOR_MEMORY_OVERHEAD=384m) ;;
    esac
    if [ "$CFG" != Wsingle ]; then
      ENVS+=(TWO_NODE=1)
      # shellcheck disable=SC1091
      . /etc/profile.d/hadoop.sh
      nodes=$(yarn node -list -states RUNNING 2>/dev/null | grep -c RUNNING)
      [ "$nodes" -ge 2 ] || { echo "RUNNING NodeManager 가 ${nodes}개다. 2노드 구성은 2개가 필요하다" >&2; exit 3; }
    fi ;;
  *) echo "구성은 L4|W|W3|B2|Wsingle" >&2; exit 2 ;;
esac

mkdir -p "$DIR/input" "$DIR/population"
cp -al "$SRC"/input/*.json.gz "$DIR/input/" && cp -al "$SRC"/population/*.json.gz "$DIR/population/" \
  && cp -a "$SRC/plan" "$SRC/sql" "$DIR/" || { echo "입력 준비 실패" >&2; exit 3; }

# 자원 샘플러 (1분 간격) + vmstat 30초. 서비스 서버 쪽은 Prometheus(node-exporter·cAdvisor)에서 같은 시각으로 뽑는다
( while [ ! -f "$DIR/done" ]; do printf '%s | ' "$(date +%F_%T)"; free -m | sed -n 2p | tr -s ' ' | cut -d' ' -f2-7 | tr '\n' ' '; printf '| load %s | ' "$(cut -d' ' -f1-3 /proc/loadavg)"; df -BG / | tail -1 | tr -s ' ' | cut -d' ' -f3-5; sleep 60; done ) > "$DIR/resource.log" 2>&1 &
SAMP=$!
vmstat 30 > "$DIR/vmstat.log" 2>&1 &
VM=$!

SHA=$(git -C "$REPO" rev-parse --short HEAD)
TREE=$(git -C "$REPO" rev-parse HEAD:AI/spark-pipeline)
START=$(date +%s); date -Is > "$DIR/started-at"
# BigQuery 는 dry-run 만 돈다(GCS 에 있으면 export 를 건너뛴다). 상한 검사는 끈다
env "${ENVS[@]}" BASE="$DIR" RUN_ID="${RUN_ID:-exp-month-$CFG-$N}" MAX_SCAN_BYTES=0 \
  bash "$REPO/AI/tools/run-month.sh" "$MONTH" > "$DIR/run-month.log" 2>&1
RC=$?
END=$(date +%s); date -Is > "$DIR/ended-at"
kill $VM 2>/dev/null; touch "$DIR/done"; wait $SAMP 2>/dev/null
APP=$(grep -oE 'application_[0-9]+_[0-9]+' "$DIR/logs/spark.log" 2>/dev/null | head -1)
printf '{"run":"%s","codeSha":"%s","sparkTree":"%s","startedAt":"%s","endedAt":"%s","wallSeconds":%s,"exitCode":%s,"applicationId":"%s","timings":%s}\n' \
  "$RUN" "$SHA" "$TREE" "$(cat "$DIR/started-at")" "$(cat "$DIR/ended-at")" "$((END-START))" "$RC" "$APP" \
  "$(cat "$DIR/timings.json" 2>/dev/null || echo null)" > "$DIR/run.json"
cat "$DIR/run.json"
exit $RC
