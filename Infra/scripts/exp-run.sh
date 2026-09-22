#!/usr/bin/env bash
# Infra/scripts/exp-run.sh — 분산 처리 실험 회차 실행기 (Infra/docs/08 §2 고정 옵션). 데이터 서버 ~/classet-data/exp/ 에 두고 실행
# 사용: exp-run.sh <구성> <회차> <num-executors> <executor-cores> <executor-memory> [hdfs 호스트=localhost|classet-data]
set -u
CFG=$1; N=$2; EXECS=$3; CORES=$4; EMEM=$5; HH=${6:-localhost}
RUN="$CFG-$N"; DIR=~/classet-data/exp/$RUN; mkdir -p "$DIR"
cd ~/S15P21A607/AI/spark-pipeline || exit 2
SHA=$(git rev-parse --short HEAD)
[ -e "$DIR/intake" ] && { echo "intake dir exists: $DIR/intake" >&2; exit 3; }
# 자원 샘플러 (1분 간격) + vmstat 30초
( while [ ! -f "$DIR/done" ]; do printf '%s | ' "$(date +%F_%T)"; free -m | sed -n 2p | tr -s ' ' | cut -d' ' -f2-7 | tr '\n' ' '; printf '| load %s | ' "$(cut -d' ' -f1-3 /proc/loadavg)"; df -BG / | tail -1 | tr -s ' ' | cut -d' ' -f3-5; sleep 60; done ) > "$DIR/resource.log" 2>&1 &
SAMP=$!
vmstat 30 > "$DIR/vmstat.log" 2>&1 &
VM=$!
# cluster 모드(hdfs 호스트가 localhost 가 아닐 때): 서비스 executor 가 driver 에 닿도록 주소·포트 고정 (08 §4.1·§4.3). UFW 허용 목록과 같아야 한다
NET=()
if [ "$HH" != localhost ]; then
  NET=(--conf spark.driver.host=172.26.0.178 --conf spark.driver.bindAddress=172.26.0.178
       --conf spark.driver.port=7078 --conf spark.driver.blockManager.port=7079
       --conf spark.blockManager.port=7080 --conf spark.port.maxRetries=8
       --conf spark.yarn.am.nodeLabelExpression=data)
fi
START=$(date +%s); date -Is > "$DIR/started-at"
~/venv/bin/spark-submit --master yarn --deploy-mode client \
  --num-executors "$EXECS" --executor-cores "$CORES" --executor-memory "$EMEM" --driver-memory 2g \
  --conf spark.executor.pyspark.memory=1g --conf spark.executor.memoryOverhead=384m \
  --conf spark.dynamicAllocation.enabled=false \
  --conf spark.executorEnv.PYSPARK_PYTHON=/home/ubuntu/venv/bin/python \
  --conf spark.eventLog.enabled=true --conf spark.eventLog.dir="hdfs://$HH:9000/classet/spark-events" \
  "${NET[@]}" \
  run_pipeline.py \
  --input "hdfs://$HH:9000/classet/gdelt/raw/date=2024-12-03/*.zip" \
  --input-format gdelt-zip --shuffle-partitions 96 \
  --output "hdfs://$HH:9000/classet/gdelt/exp" \
  --intervals intervals/demo-2024-11-12.json --report "$DIR/interval-quality.json" \
  --intake-export "$DIR/intake" --run-id "exp-$RUN" > "$DIR/spark.log" 2>&1
RC=$?
END=$(date +%s); date -Is > "$DIR/ended-at"
kill $VM 2>/dev/null; touch "$DIR/done"; wait $SAMP 2>/dev/null
grep -o '{"runId".*' "$DIR/spark.log" | tail -1 > "$DIR/spark-run.json"
APP=$(grep -oE 'application_[0-9]+_[0-9]+' "$DIR/spark.log" | head -1)
printf '{"run":"%s","codeSha":"%s","executors":%s,"cores":%s,"executorMemory":"%s","hdfsHost":"%s","startedAt":"%s","endedAt":"%s","wallSeconds":%s,"exitCode":%s,"applicationId":"%s"}\n' \
  "$RUN" "$SHA" "$EXECS" "$CORES" "$EMEM" "$HH" "$(cat "$DIR/started-at")" "$(cat "$DIR/ended-at")" "$((END-START))" "$RC" "$APP" > "$DIR/run.json"
cat "$DIR/run.json"
exit $RC
