#!/usr/bin/env bash
# 한 달치 파이프라인을 서버에서 한 번에 실행한다.
#
#   bash run-month.sh 2020-04
#
# 서버에서 직접 실행하는 스크립트다.  로컬에서 ssh 로 긴 명령을 보내지 말고
# scp 로 올린 뒤 실행한다.  PowerShell -> ssh -> bash 3중 인용 문제가
# 구조적으로 사라진다.
#
# 각 단계는 멱등하다.  중간에 죽어도 같은 명령을 다시 실행하면 이미 끝난
# 단계는 건너뛰고 이어서 진행한다.  단계마다 소요시간을 timings.json 에 남긴다.
#
# 종료 코드
#   10 preflight 실패      11 계획/SQL 생성 실패    12 dry-run 예산 초과
#   13 BigQuery export 실패 14 다운로드/검증 실패    15 Spark 실패
#   16 intake 실패          17 HDFS 적재/회수 실패 (SPARK_IO=hdfs)

set -euo pipefail

MONTH="${1:-}"
if [[ ! "$MONTH" =~ ^[0-9]{4}-[0-9]{2}$ ]]; then
  echo "사용법: bash run-month.sh YYYY-MM   (예: bash run-month.sh 2020-04)" >&2
  exit 64
fi
YEAR="${MONTH%-*}"
MON="${MONTH#*-}"
MON_NUM=$((10#$MON))

# ── 환경 ────────────────────────────────────────────────────────────────────
WORKTREE="${WORKTREE:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}"
VENV_PY="${VENV_PY:-/home/ubuntu/venv/bin/python}"
BASE="${BASE:-/home/ubuntu/classet-data/rehearsal-$MONTH}"
BUCKET="${BUCKET:-gs://classet-rehearsal-2024-791f0e83-20260917}"
GCS_PREFIX="$BUCKET/classet/rehearsal-$MONTH"
PROJECT="${PROJECT:-project-791f0e83-0a18-4898-9f7}"
LOCATION="${LOCATION:-US}"

# 예산 가드: dry-run 이 이 값을 넘으면 실행하지 않고 멈춘다 (기본 60GB)
MAX_SCAN_BYTES="${MAX_SCAN_BYTES:-64424509440}"

# Spark
#
# These defaults come from a three-way comparison on one identical month
# (2020-06, 305,026 rows).  All three runs produced the same counts --
# 57,169 clusters / 80,002 candidates / 38,127 bursts -- so only cost differed:
#
#   YARN  2 cores, 96 partitions   940.5s   324 rows/s
#   YARN  2 cores, 24 partitions   744.9s   409 rows/s
#   local[4]     , 24 partitions   562.0s   543 rows/s
#
# The data host runs a YARN NodeManager offering 8GB/3 vcores of a 15GB/4-core
# machine, and the application master holds one vcore, so a YARN executor never
# ran more than two tasks at once no matter how many cores were requested.
# local[4] uses the machine directly and needs no cluster reconfiguration.
# Set SPARK_MASTER=yarn to return to the cluster path.
SPARK_MASTER="${SPARK_MASTER:-local[4]}"
SHUFFLE_PARTITIONS="${SHUFFLE_PARTITIONS:-24}"
EXECUTORS="${EXECUTORS:-1}"
EXECUTOR_CORES="${EXECUTOR_CORES:-2}"
EXECUTOR_MEMORY="${EXECUTOR_MEMORY:-4g}"
DRIVER_MEMORY="${DRIVER_MEMORY:-10g}"
# YARN 에서는 driver 가 수집하는 것이 일별 상위 export·archive 메타·카운터뿐이라
# 3g 로 충분하다.  10g 를 그대로 두면 NodeManager 8GB 와 합쳐 15.8GB 호스트를 넘는다.
YARN_DRIVER_MEMORY="${YARN_DRIVER_MEMORY:-3g}"
# 빈 값을 주면 해당 설정을 넘기지 않는다(워커별 pyspark 메모리 제한 해제).
EXECUTOR_PYSPARK_MEMORY="${EXECUTOR_PYSPARK_MEMORY-1g}"
EXECUTOR_MEMORY_OVERHEAD="${EXECUTOR_MEMORY_OVERHEAD:-}"   # 비우면 Spark 기본값

# 2노드 YARN (Infra/docs/08 §11).  기본값은 위 local[4] 경로를 그대로 둔다.
# 서비스 서버 executor 는 이 서버의 로컬 디스크를 볼 수 없으므로 SPARK_IO=hdfs 로
# 입력·모집단을 HDFS 에 올려 읽고, 출력도 HDFS 에 쓴 뒤 $BASE/spark-output 으로
# 받아 온다.  intake export·report 는 driver 로컬 경로 그대로다.
SPARK_IO="${SPARK_IO:-local}"                        # local | hdfs
HDFS_MONTH_DIR="${HDFS_MONTH_DIR:-/classet/rehearsal/$MONTH}"    # 달마다 다른 경로 (/classet/ 아래)
HDFS_URI="${HDFS_URI:-}"                             # 비우면 fs.defaultFS
HDFS_KEEP="${HDFS_KEEP:-}"                           # 켜면 끝난 뒤 HDFS 사본을 남긴다
TWO_NODE="${TWO_NODE:-}"                             # 켜면 서비스 executor 가 붙도록 driver 주소·포트를 고정
DATA_IP="${DATA_IP:-172.26.0.178}"

# GMS 단계는 크레딧을 쓰므로 명시적으로 켠다.
RUN_GMS="${RUN_GMS:-}"
# 원 출처가 죽은 과거 기사를 웹 아카이브 사본으로 복구한다.  과거 구간에서는
# 사실상 필수다: 2020년 후보 200건 중 109건(55%)이 본문 미확보만으로 GMS 에
# 도달조차 못 했다.
ARCHIVE_FALLBACK="${ARCHIVE_FALLBACK:-1}"
GMS_REASONING_EFFORT="${GMS_REASONING_EFFORT:-low}"
GMS_COMPLETION_CAP="${GMS_COMPLETION_CAP:-8000}"
GMS_MAX_CALLS="${GMS_MAX_CALLS:-300}"
GMS_MAX_CREDITS="${GMS_MAX_CREDITS:-20000}"
# 여러 달을 한 캠페인으로 묶으면 크레딧 상한이 실행 전체에 걸린다.  달마다
# 따로 두면 각 달이 자기 상한만 보므로 총액을 통제할 수 없다.
GMS_CAMPAIGN_DIR="${GMS_CAMPAIGN_DIR:-$BASE/gms-campaign}"
GMS_CAMPAIGN_MAX_CREDITS="${GMS_CAMPAIGN_MAX_CREDITS:-$GMS_MAX_CREDITS}"
EXPORT_TOP_N="${EXPORT_TOP_N:-100}"
GMS_PER_DAY_CAP="${GMS_PER_DAY_CAP:-2}"
GMS_STORY_CAP="${GMS_STORY_CAP:-20}"
# 상한은 본문이 확보된 기사에만 매겨지므로, intake 는 상한보다 넉넉한 후보 풀을
# 넘겨야 본문 실패를 메울 재고가 있다.  2020년 실측 본문 실패율이 55%(200건 중
# 109건)였으니 20건을 채우려면 약 44건을 시도해야 한다.  3배는 그 위의 여유다.
# 풀을 키워도 BigQuery 를 다시 읽지 않고 GMS 호출도 상한을 넘지 않는다. 늘어나는
# 것은 본문 가져오기 시도뿐이다.
GMS_POOL_FACTOR="${GMS_POOL_FACTOR:-3}"
INTAKE_LIMIT=$(( GMS_STORY_CAP * GMS_POOL_FACTOR ))
INTAKE_PER_DAY_CAP=$(( GMS_PER_DAY_CAP * GMS_POOL_FACTOR ))
INTERVALS="${INTERVALS:-}"          # 비우면 구간 리포트를 만들지 않는다

SPARK_PIPELINE="$WORKTREE/AI/spark-pipeline"
RUN_ID="${RUN_ID:-month-$MONTH}"
TIMINGS="$BASE/timings.json"
LOGS="$BASE/logs"

# ── 날짜 경계 (KST 달 -> UTC) ────────────────────────────────────────────────
# KST 하루 D 는 UTC [D-1 15:00, D 15:00) 이다.
# 따라서 KST 4월 = UTC [03-31 15:00, 04-30 15:00).
MONTH_START="$(date -u -d "$MONTH-01" +%F)"
MONTH_END_EXCL="$(date -u -d "$MONTH-01 +1 month" +%F)"
PART_START="$(date -u -d "$MONTH_START -1 day" +%F)"
PART_END_EXCL="$MONTH_END_EXCL"
DATE_FROM="$(date -u -d "$PART_START" +%Y%m%d)150000"
DATE_TO="$(date -u -d "$MONTH_END_EXCL -1 day" +%Y%m%d)150000"

# ── 유틸 ────────────────────────────────────────────────────────────────────
mkdir -p "$BASE" "$LOGS" "$BASE/sql" "$BASE/input" "$BASE/population"
[[ -f "$TIMINGS" ]] || echo '{}' > "$TIMINGS"

say()  { printf '\n\033[1m[%s] %s\033[0m\n' "$(date -u +%H:%M:%S)" "$*"; }
fail() { printf '\033[31m실패: %s\033[0m\n' "$2" >&2; exit "$1"; }

record() { # record <key> <seconds> [extra-json]
  "$VENV_PY" - "$TIMINGS" "$1" "$2" "${3:-{\}}" <<'PY'
import json, sys
path, key, secs, extra = sys.argv[1], sys.argv[2], float(sys.argv[3]), json.loads(sys.argv[4])
data = json.load(open(path, encoding="utf-8"))
data[key] = {"seconds": round(secs, 2), **extra}
json.dump(data, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=1, sort_keys=True)
PY
}

timed() { # timed <key> <명령...>
  local key="$1"; shift
  local t0 rc
  t0=$(date +%s.%N)
  "$@"; rc=$?
  record "$key" "$(echo "$(date +%s.%N) - $t0" | bc)"
  return $rc
}

dry_run_bytes() { # dry_run_bytes <sql파일> -> stdout 에 바이트 수
  local out="$LOGS/$(basename "$1" .sql)-dryrun.json"
  bq query --project_id="$PROJECT" --location="$LOCATION" \
     --use_legacy_sql=false --dry_run --format=json < "$1" > "$out"
  "$VENV_PY" -c "import json,sys; d=json.load(open(sys.argv[1],encoding='utf-8'));
print(d.get('statistics',{}).get('totalBytesProcessed') or d.get('totalBytesProcessed') or 0)" "$out"
}

gcs_has() { gcloud storage ls "$1" >/dev/null 2>&1; }

hdfs_file_count() { hdfs dfs -count "$1" 2>/dev/null | awk '{print $2}'; }

hdfs_stage() { # hdfs_stage <로컬 디렉터리> <HDFS 디렉터리> — *.json.gz 를 한 번의 put 으로 올린다
  local src="$1" dst="$2" n tmp="$2.staging-$$"
  n=$(find "$src" -maxdepth 1 -name '*.json.gz' | wc -l)
  if [[ "$(hdfs_file_count "$dst")" == "$n" ]]; then
    echo "  $dst 이미 있음 (${n}개) — 건너뜀"; return 0
  fi
  # 파일 수가 다르면 중단된 적재로 보고 처음부터 다시 올린다.  파일별 put 은
  # 수 분이 걸리므로(04 2026-09-15) 한 번에 올리고 스테이징에서 이름만 바꾼다.
  hdfs dfs -rm -r -f -skipTrash "$dst" "$tmp" >/dev/null 2>&1 || true
  hdfs dfs -mkdir -p "$tmp" || return 1
  hdfs dfs -put -t 4 "$src"/*.json.gz "$tmp"/ || { hdfs dfs -rm -r -f -skipTrash "$tmp" >/dev/null 2>&1; return 1; }
  hdfs dfs -mv "$tmp" "$dst" || return 1
  echo "  $dst 적재 ${n}개"
}

stage_inputs() {
  hdfs_stage "$BASE/input" "$HDFS_MONTH_DIR/input" && hdfs_stage "$BASE/population" "$HDFS_MONTH_DIR/population"
}

fetch_output() { # HDFS 출력 -> $SPARK_OUT/run_id=$RUN_ID.  받은 뒤에 기존 것과 바꾼다(부분 출력 방지)
  local src="$HDFS_MONTH_DIR/output/run_id=$RUN_ID" tmp="$SPARK_OUT/.fetch-$$"
  hdfs dfs -test -d "$src" || { echo "HDFS 출력 없음: $src" >&2; return 1; }
  mkdir -p "$SPARK_OUT" && rm -rf "$tmp" && mkdir "$tmp" || return 1
  hdfs dfs -get "$src" "$tmp/" || { rm -rf "$tmp"; return 1; }
  rm -rf "$SPARK_OUT/run_id=$RUN_ID"
  mv "$tmp/run_id=$RUN_ID" "$SPARK_OUT/" && rmdir "$tmp"
}

cleanup_hdfs() {
  if [[ -n "$HDFS_KEEP" ]]; then echo "HDFS_KEEP — $HDFS_MONTH_DIR 를 남긴다"; return 0; fi
  # 정리 실패로 끝난 달을 실패 처리하지 않는다. 다음 실행이 다시 지운다
  if hdfs dfs -rm -r -f -skipTrash "$HDFS_MONTH_DIR" >/dev/null; then
    echo "HDFS 정리: $HDFS_MONTH_DIR"
  else
    echo "경고: HDFS 정리 실패 — $HDFS_MONTH_DIR" >&2
  fi
}

# ════════════════════════════════════════════════════════════════════════════
say "0/9 preflight"
# ════════════════════════════════════════════════════════════════════════════
[[ -d "$WORKTREE" ]] || fail 10 "worktree 없음: $WORKTREE"
[[ -x "$VENV_PY"  ]] || fail 10 "python 없음: $VENV_PY"

"$VENV_PY" -c 'import pyspark, os; print("pyspark", pyspark.__version__, os.path.dirname(pyspark.__file__))' \
  || fail 10 "venv 에 pyspark 가 없다"
PYTHONPATH="$SPARK_PIPELINE" "$VENV_PY" -c \
  'import classet_spark as c; print("classet_spark", c.RANKING_POLICY_VERSION)' \
  || fail 10 "classet_spark 가 구버전이거나 import 실패 — worktree 경로를 확인하라"

# .env 는 gitignore 라 worktree 에 따라오지 않는다.  2020-04 실행에서는 이걸
# 놓쳐 GMS 가 GMS_SETTINGS_UNAVAILABLE 로 즉사했고 실행 한 번을 버렸다.
# 돈이 드는 단계 전에, 여기서 미리 걸러낸다.
if [[ ! -e "$WORKTREE/AI/.env" ]]; then
  echo "경고: $WORKTREE/AI/.env 가 없다 (gitignore 라 worktree 에 안 따라온다)."
  echo "      GMS 단계가 GMS_SETTINGS_UNAVAILABLE 로 실패한다. 아래로 연결하라:"
  echo "      ln -sfn <원본체크아웃>/AI/.env $WORKTREE/AI/.env"
  fail 10 "AI/.env 누락"
fi
PYTHONPATH="$WORKTREE/AI/data-pipeline:$WORKTREE/AI/news-pipeline" "$VENV_PY" -c '
from classet_news.settings import GMSSettings
s = GMSSettings()
print("GMS 설정 OK: model=%s, key=%d자" % (s.model, len(s.api_key)))
' || fail 10 "GMS 설정 로드 실패 — API key/model/endpoint 를 확인하라"

# spark-submit 은 venv 의 것을 쓴다.  PATH 의 래퍼를 잡으면 거기 pyspark 가
# 없어 exit 127 로 죽는다(실제로 한 번 겪었다).
# `--version` 으로 검사하지 않는다.  이 환경의 래퍼는 버전을 찍고도 0 이 아닌
# 코드를 반환해서, 멀쩡한 spark-submit 을 없는 것으로 판정한다.
[[ -x "$(dirname "$VENV_PY")/spark-submit" ]]   || fail 10 "spark-submit 이 없거나 실행 권한이 없다: $(dirname "$VENV_PY")/spark-submit"
if [[ -n "${SPARK_HOME:-}" ]]; then
  echo "경고: SPARK_HOME=$SPARK_HOME 이 설정돼 있다. pyspark 위치와 다르면 래퍼가 깨진다."
fi
echo "spark master: $SPARK_MASTER"

# YARN 마스터는 HADOOP_CONF_DIR 없이는 즉사한다(1.4초).  4월 실행 스크립트에는
# 있었는데 한 번 빠뜨려 5월 1차 시도를 날렸다.  local 마스터는 하둡을 전혀
# 쓰지 않으므로 하둡이 없는 호스트에서도 돌아야 한다.
if [[ "$SPARK_MASTER" == yarn ]]; then
  export HADOOP_CONF_DIR="${HADOOP_CONF_DIR:-/opt/hadoop/etc/hadoop}"
  export YARN_CONF_DIR="${YARN_CONF_DIR:-$HADOOP_CONF_DIR}"
  [[ -d "$HADOOP_CONF_DIR" ]] || fail 10 "HADOOP_CONF_DIR 없음: $HADOOP_CONF_DIR"
fi

case "$SPARK_IO" in local|hdfs) ;; *) fail 10 "SPARK_IO 는 local 또는 hdfs: $SPARK_IO" ;; esac
if [[ "$SPARK_IO" == hdfs && "$SPARK_MASTER" != yarn ]]; then
  fail 10 "SPARK_IO=hdfs 는 SPARK_MASTER=yarn 에서만 쓴다"
fi
if [[ -n "$TWO_NODE" && "$SPARK_IO" != hdfs ]]; then
  fail 10 "TWO_NODE 는 SPARK_IO=hdfs 가 필요하다 (서비스 서버 executor 는 이 서버의 파일을 못 읽는다)"
fi
RUNNING_NODES=null
if [[ "$SPARK_IO" == hdfs ]]; then
  # tmux·cron 의 비로그인 셸에는 hadoop PATH 가 없다
  if ! command -v hdfs >/dev/null && [[ -r /etc/profile.d/hadoop.sh ]]; then
    . /etc/profile.d/hadoop.sh
  fi
  command -v hdfs >/dev/null || fail 10 "hdfs 명령 없음 (/etc/profile.d/hadoop.sh)"
  [[ "$HDFS_MONTH_DIR" == /classet/?* ]] || fail 10 "HDFS_MONTH_DIR 는 /classet/ 아래여야 한다: $HDFS_MONTH_DIR"
  # cluster 모드의 NameNode 는 사설 IP 에만 리슨하므로 localhost 를 하드코딩하지 않는다
  [[ -n "$HDFS_URI" ]] || HDFS_URI="$(hdfs getconf -confKey fs.defaultFS 2>/dev/null || true)"
  [[ "$HDFS_URI" == hdfs://* ]] || fail 10 "fs.defaultFS 를 읽지 못했다: '$HDFS_URI'"
  hdfs dfs -test -d / || fail 10 "HDFS NameNode 에 닿지 않는다: $HDFS_URI"
  echo "HDFS: $HDFS_URI$HDFS_MONTH_DIR"
fi
if [[ -n "$TWO_NODE" ]]; then
  hdfs dfs -mkdir -p /classet/spark-events || fail 10 "event log 경로를 만들 수 없다"
  RUNNING_NODES=$(yarn node -list -states RUNNING 2>/dev/null | grep -c RUNNING || true)
  echo "RUNNING NodeManager: $RUNNING_NODES"
  # 서비스 NM 이 빠져도 데이터 노드 executor 로 끝까지 돈다(04 2026-09-22 장애 회차).
  # 느려질 뿐 결과는 같으므로 멈추지 않고 기록만 남긴다.
  (( RUNNING_NODES >= 2 )) || echo "경고: NodeManager 가 ${RUNNING_NODES}개다. 서비스 서버 executor 없이 돈다."
fi
export SPARK_HOME="${SPARK_HOME:-$("$VENV_PY" -c 'import pyspark,os;print(os.path.dirname(pyspark.__file__))')}"
export PYSPARK_PYTHON="${PYSPARK_PYTHON:-$VENV_PY}"

command -v bq     >/dev/null || fail 10 "bq 없음"
command -v gcloud >/dev/null || fail 10 "gcloud 없음"
gcloud auth list --filter=status:ACTIVE --format='value(account)' | head -1 \
  || fail 10 "gcloud 인증 없음"

AVAIL_KB=$(df -Pk "$BASE" | awk 'NR==2{print $4}')
(( AVAIL_KB > 10485760 )) || fail 10 "디스크 여유 10GB 미만"

cat <<EOF
대상 달       : $MONTH  (KST)
KST 범위      : $MONTH_START ~ $(date -u -d "$MONTH_END_EXCL -1 day" +%F)
파티션 범위   : $PART_START ~ $PART_END_EXCL
GKG DATE 범위 : $DATE_FROM ~ $DATE_TO
작업 경로     : $BASE
GCS           : $GCS_PREFIX
EOF

# ════════════════════════════════════════════════════════════════════════════
say "1/9 상세 export SQL 생성 (생성기 사용 — sed 치환 금지)"
# ════════════════════════════════════════════════════════════════════════════
PLAN_DIR="$BASE/plan"
DETAIL_SQL="$PLAN_DIR/month=$MONTH/detail-export.sql"
if [[ -f "$DETAIL_SQL" ]]; then
  echo "이미 있음 — 건너뜀"
else
  rm -rf "$PLAN_DIR"
  ( cd "$SPARK_PIPELINE" && PYTHONPATH="$SPARK_PIPELINE" "$VENV_PY" -m tools.monthly_bigquery_export_plan \
      --year "$YEAR" --start-month "$MON_NUM" --end-month "$MON_NUM" \
      --project "$PROJECT" --location "$LOCATION" \
      --gcs-prefix "$GCS_PREFIX/detail" \
      --output "$PLAN_DIR" ) || fail 11 "export plan 생성 실패"
  [[ -f "$DETAIL_SQL" ]] || fail 11 "생성기가 $DETAIL_SQL 을 만들지 않았다"
fi
echo "--- 경계 확인 ---"
grep -nE "uri=|_PARTITIONTIME|DATE >=|DATE <" "$DETAIL_SQL" | head
grep -q "$DATE_FROM" "$DETAIL_SQL" || fail 11 "DATE_FROM($DATE_FROM) 불일치"
grep -q "$DATE_TO"   "$DETAIL_SQL" || fail 11 "DATE_TO($DATE_TO) 불일치"

# ════════════════════════════════════════════════════════════════════════════
say "2/9 모집단 theme counts SQL 생성 (정확한 식 치환 + 잔여 파라미터 검증)"
# ════════════════════════════════════════════════════════════════════════════
POP_SQL="$BASE/sql/population-export.sql"
if [[ -f "$POP_SQL" ]]; then
  echo "이미 있음 — 건너뜀"
else
  SRC="$SPARK_PIPELINE/tools/sql/bigquery_population_daily_theme_counts.sql" \
  DST="$POP_SQL" URI="$GCS_PREFIX/population/part-*.json.gz" \
  D_START="$MONTH_START" D_END="$MONTH_END_EXCL" D_PART="$PART_START" \
  "$VENV_PY" - <<'PY' || fail 11 "모집단 SQL 생성 실패"
import os, sys, pathlib
src = pathlib.Path(os.environ["SRC"]); dst = pathlib.Path(os.environ["DST"])
s = src.read_text(encoding="utf-8")
start, end, part = os.environ["D_START"], os.environ["D_END"], os.environ["D_PART"]

# 하루용 @kst_day 를 달 범위로 바꾼다.  전역 치환이 아니라 "완전한 식" 단위로
# 바꾸고, 긴 것부터 처리해 짧은 패턴이 긴 식을 잘라먹지 않게 한다.
pairs = [
    ("TIMESTAMP(DATE_ADD(@kst_day, INTERVAL 1 DAY), 'Asia/Seoul')", f"TIMESTAMP(DATE '{end}', 'Asia/Seoul')"),
    ("TIMESTAMP(@kst_day, 'Asia/Seoul')",                           f"TIMESTAMP(DATE '{start}', 'Asia/Seoul')"),
    ("TIMESTAMP(DATE_SUB(@kst_day, INTERVAL 1 DAY))",               f"TIMESTAMP(DATE '{part}')"),
    ("TIMESTAMP(DATE_ADD(@kst_day, INTERVAL 1 DAY))",               f"TIMESTAMP(DATE '{end}')"),
]
for old, new in pairs:
    if old not in s:
        sys.exit(f"원본 SQL 에 기대한 식이 없다: {old}")
    s = s.replace(old, new)

# 파라미터 설명 주석도 실제 범위로 바꾼다.  SQL 동작과는 무관하지만, 생성된
# 파일을 나중에 읽는 사람이 "하루용"으로 오해하지 않게 한다.
s = s.replace(
    "-- Parameter: @kst_day (DATE).",
    f"-- Bound by run-month.sh to the KST month [{start}, {end}).",
)

# 이게 sed 방식에 없던 안전장치다.  하나라도 남으면 즉시 실패한다.
if "@kst_day" in s:
    sys.exit("치환 후에도 @kst_day 가 남아 있다 — 원본 SQL 이 바뀌었다")

header = (f"EXPORT DATA OPTIONS(uri='{os.environ['URI']}', format='JSON',"
          " compression='GZIP', overwrite=false) AS\n")
dst.write_text(header + s, encoding="utf-8")
print("생성:", dst)
PY
fi
echo "--- 경계 확인 ---"
grep -nE "EXPORT DATA|_PARTITIONTIME" "$POP_SQL" | head

# ════════════════════════════════════════════════════════════════════════════
say "3/9 dry-run 예산 확인 (여기서 막히면 과금 없음)"
# ════════════════════════════════════════════════════════════════════════════
DETAIL_BYTES=$(timed dry_run_detail dry_run_bytes "$DETAIL_SQL")
POP_BYTES=$(timed dry_run_population dry_run_bytes "$POP_SQL")
TOTAL_BYTES=$((DETAIL_BYTES + POP_BYTES))
printf '상세 %s bytes / 모집단 %s bytes / 합계 %s bytes (상한 %s)\n' \
  "$DETAIL_BYTES" "$POP_BYTES" "$TOTAL_BYTES" "$MAX_SCAN_BYTES"
record scan_bytes 0 "{\"detail\":$DETAIL_BYTES,\"population\":$POP_BYTES,\"total\":$TOTAL_BYTES}"
if (( MAX_SCAN_BYTES == 0 )); then
  echo "상한 검사 꺼짐 (MAX_SCAN_BYTES=0) — 스캔량은 기록만 한다"
else
  (( TOTAL_BYTES <= MAX_SCAN_BYTES )) \
    || fail 12 "예상 스캔 $TOTAL_BYTES 가 상한 $MAX_SCAN_BYTES 초과. MAX_SCAN_BYTES 를 올리거나 0 으로 끄라."
fi

# ════════════════════════════════════════════════════════════════════════════
say "4/9 BigQuery -> GCS export (상세)"
# ════════════════════════════════════════════════════════════════════════════
if gcs_has "$GCS_PREFIX/detail/**"; then
  echo "GCS 에 이미 있음 — 건너뜀 (overwrite=false)"
else
  timed export_detail bq query --project_id="$PROJECT" --location="$LOCATION" \
    --use_legacy_sql=false --format=none < "$DETAIL_SQL" || fail 13 "상세 export 실패"
fi

# ════════════════════════════════════════════════════════════════════════════
say "5/9 BigQuery -> GCS export (모집단)"
# ════════════════════════════════════════════════════════════════════════════
if gcs_has "$GCS_PREFIX/population/**"; then
  echo "GCS 에 이미 있음 — 건너뜀"
else
  timed export_population bq query --project_id="$PROJECT" --location="$LOCATION" \
    --use_legacy_sql=false --format=none < "$POP_SQL" || fail 13 "모집단 export 실패"
fi

# ════════════════════════════════════════════════════════════════════════════
say "6/9 GCS -> 서버 병렬 다운로드"
# ════════════════════════════════════════════════════════════════════════════
if compgen -G "$BASE/input/*.json.gz" >/dev/null; then
  echo "상세 입력 이미 있음 — 건너뜀"
else
  timed download_detail gcloud storage cp --recursive \
    "$GCS_PREFIX/detail/**" "$BASE/input/" || fail 14 "상세 다운로드 실패"
fi
if compgen -G "$BASE/population/*.json.gz" >/dev/null; then
  echo "모집단 이미 있음 — 건너뜀"
else
  timed download_population gcloud storage cp --recursive \
    "$GCS_PREFIX/population/**" "$BASE/population/" || fail 14 "모집단 다운로드 실패"
fi

# ════════════════════════════════════════════════════════════════════════════
say "7/9 입력 검증"
# ════════════════════════════════════════════════════════════════════════════
IN_FILES=$(find "$BASE/input" -maxdepth 1 -name '*.json.gz' | wc -l)
POP_FILES=$(find "$BASE/population" -maxdepth 1 -name '*.json.gz' | wc -l)
(( IN_FILES  > 0 )) || fail 14 "상세 입력 파일이 없다"
(( POP_FILES > 0 )) || fail 14 "모집단 파일이 없다"
IN_ROWS=$(find "$BASE/input"      -maxdepth 1 -name '*.json.gz' -print0 | xargs -0 -n32 gzip -cd | wc -l)
POP_ROWS=$(find "$BASE/population" -maxdepth 1 -name '*.json.gz' -print0 | xargs -0 -n32 gzip -cd | wc -l)
(( IN_ROWS  > 0 )) || fail 14 "상세 입력 행이 0"
(( POP_ROWS > 0 )) || fail 14 "모집단 행이 0"
printf '상세 %s파일 %s행 / 모집단 %s파일 %s행\n' "$IN_FILES" "$IN_ROWS" "$POP_FILES" "$POP_ROWS"
record input "0" "{\"detailFiles\":$IN_FILES,\"detailRows\":$IN_ROWS,\"populationFiles\":$POP_FILES,\"populationRows\":$POP_ROWS}"

# 여러 달의 BigQuery 입력만 먼저 쌓을 때 쓴다.  순위 정책을 바꿔도 BigQuery
# 스캔은 재과금되지 않으므로, 입력을 미리 확보해 두는 것은 안전하다.
if [[ -n "${STOP_AFTER_INPUT:-}" ]]; then
  say "STOP_AFTER_INPUT — Spark/intake 를 건너뛴다"
  cat "$TIMINGS"
  exit 0
fi

SPARK_OUT="$BASE/spark-output"
INTAKE_EXPORT="$BASE/spark-intake-export"
SPARK_LOG="$LOGS/spark.log"

# HADOOP_CONF_DIR 이 설정된 YARN 실행에서는 기본 파일시스템이 HDFS 라서 접두사
# 없는 경로가 HDFS 로 해석된다.  그래서 어느 쪽이든 스킴을 명시한다.
# 모집단 경로는 *.json.gz 로 끝나야 JSON 으로 읽힌다(parse_filter.load_theme_counts).
if [[ "$SPARK_IO" == hdfs ]]; then
  IN_URI="$HDFS_URI$HDFS_MONTH_DIR/input/*.json.gz"
  POP_URI="$HDFS_URI$HDFS_MONTH_DIR/population/*.json.gz"
  OUT_URI="$HDFS_URI$HDFS_MONTH_DIR/output"
else
  IN_URI="file://$BASE/input/*.json.gz"
  POP_URI="file://$BASE/population/*.json.gz"
  OUT_URI="file://$SPARK_OUT"
fi

if [[ "$SPARK_IO" == hdfs && ! -f "$INTAKE_EXPORT/completion-manifest.json" ]]; then
  # ══════════════════════════════════════════════════════════════════════════
  say "7b/9 HDFS 적재 (SPARK_IO=hdfs)"
  # ══════════════════════════════════════════════════════════════════════════
  timed hdfs_put stage_inputs || fail 17 "HDFS 적재 실패: $HDFS_MONTH_DIR"
fi

# ════════════════════════════════════════════════════════════════════════════
say "8/9 Spark"
# ════════════════════════════════════════════════════════════════════════════
if [[ -f "$INTAKE_EXPORT/completion-manifest.json" ]]; then
  echo "intake export 이미 있음 — 건너뜀"
  # 지난번에 Spark 는 끝났지만 출력 회수나 HDFS 정리가 남은 달을 마저 처리한다
  if [[ "$SPARK_IO" == hdfs ]] && hdfs dfs -test -d "$HDFS_MONTH_DIR"; then
    if [[ ! -d "$SPARK_OUT/run_id=$RUN_ID" ]] && hdfs dfs -test -d "$HDFS_MONTH_DIR/output/run_id=$RUN_ID"; then
      timed hdfs_get fetch_output || fail 17 "HDFS 출력 회수 실패 (HDFS 사본은 남긴다: $HDFS_MONTH_DIR/output)"
    fi
    cleanup_hdfs
  fi
else
  rm -rf "$INTAKE_EXPORT"          # 부분 산출물은 남기지 않는다
  ARGS=(
    --input "$IN_URI"
    --input-format bigquery-jsonl
    --output "$OUT_URI"
    --run-id "$RUN_ID"
    --shuffle-partitions "$SHUFFLE_PARTITIONS"
    --population-theme-counts "$POP_URI"
    --gms-per-day-cap "$GMS_PER_DAY_CAP"
    --gms-story-cap "$GMS_STORY_CAP"
    --intake-export "$INTAKE_EXPORT"
    --intake-export-top-n-per-day "$EXPORT_TOP_N"
  )
  [[ -n "$INTERVALS" ]] && ARGS+=( --intervals "$INTERVALS" --report "$BASE/interval-quality.json" )

  CONF=(
    --conf spark.executorEnv.PYSPARK_PYTHON="$VENV_PY"
    --conf spark.sql.adaptive.enabled=true
    --conf spark.sql.adaptive.coalescePartitions.enabled=true
    --conf spark.sql.adaptive.advisoryPartitionSizeInBytes=64m
  )

  t0=$(date +%s.%N)
  SUBMIT="$(dirname "$VENV_PY")/spark-submit"
  if [[ "$SPARK_MASTER" == yarn ]]; then
    YARN_ARGS=(
      --master yarn --deploy-mode client
      --num-executors "$EXECUTORS" --executor-cores "$EXECUTOR_CORES"
      --executor-memory "$EXECUTOR_MEMORY" --driver-memory "$YARN_DRIVER_MEMORY"
      --conf spark.dynamicAllocation.enabled=false
    )
    [[ -n "$EXECUTOR_PYSPARK_MEMORY" ]]  && YARN_ARGS+=( --conf spark.executor.pyspark.memory="$EXECUTOR_PYSPARK_MEMORY" )
    [[ -n "$EXECUTOR_MEMORY_OVERHEAD" ]] && YARN_ARGS+=( --conf spark.executor.memoryOverhead="$EXECUTOR_MEMORY_OVERHEAD" )
    if [[ -n "$TWO_NODE" ]]; then
      # 서비스 서버 executor 가 driver 에 닿도록 주소·포트를 고정한다. UFW 허용
      # 목록과 같아야 한다(Infra/docs/08 §4.1·§4.4, Infra/scripts/exp-run.sh).
      # AM 은 데이터 노드에 둔다(node label data). 입력 블록이 데이터 노드에만
      # 있어 기본 locality 대기(3초)면 서비스 executor 가 놀기 쉽다.
      YARN_ARGS+=(
        --conf spark.driver.host="$DATA_IP" --conf spark.driver.bindAddress="$DATA_IP"
        --conf spark.driver.port=7078 --conf spark.driver.blockManager.port=7079
        --conf spark.blockManager.port=7080 --conf spark.port.maxRetries=8
        --conf spark.yarn.am.nodeLabelExpression=data
        --conf spark.locality.wait=0s
        --conf spark.eventLog.enabled=true --conf spark.eventLog.dir="$HDFS_URI/classet/spark-events"
      )
    fi
    ( cd "$SPARK_PIPELINE" && PYTHONPATH="$SPARK_PIPELINE" PYSPARK_PYTHON="$VENV_PY" "$SUBMIT" \
        "${YARN_ARGS[@]}" "${CONF[@]}" run_pipeline.py "${ARGS[@]}" ) > "$SPARK_LOG" 2>&1 || true
  else
    # local[*] runs the whole job inside the driver, so driver-memory is the
    # only memory that applies and the executor-* settings stay unused.
    ( cd "$SPARK_PIPELINE" && PYTHONPATH="$SPARK_PIPELINE" PYSPARK_PYTHON="$VENV_PY" "$SUBMIT"         --master "$SPARK_MASTER" --driver-memory "$DRIVER_MEMORY" "${CONF[@]}"         run_pipeline.py "${ARGS[@]}" ) > "$SPARK_LOG" 2>&1 || true
  fi
  record spark "$(echo "$(date +%s.%N) - $t0" | bc)"
  record spark_mode 0 "$(printf '{"master":"%s","io":"%s","twoNode":%s,"runningNodes":%s,"executors":"%s","executorCores":"%s","executorMemory":"%s","pysparkMemory":"%s","memoryOverhead":"%s","driverMemory":"%s"}' \
    "$SPARK_MASTER" "$SPARK_IO" "$([[ -n "$TWO_NODE" ]] && echo true || echo false)" "$RUNNING_NODES" \
    "$EXECUTORS" "$EXECUTOR_CORES" "$EXECUTOR_MEMORY" "$EXECUTOR_PYSPARK_MEMORY" "$EXECUTOR_MEMORY_OVERHEAD" \
    "$([[ "$SPARK_MASTER" == yarn ]] && echo "$YARN_DRIVER_MEMORY" || echo "$DRIVER_MEMORY")")" \
    || echo "경고: spark_mode 기록 실패 (실행 결과와 무관)" >&2

  [[ -f "$INTAKE_EXPORT/completion-manifest.json" ]] \
    || { tail -40 "$SPARK_LOG" >&2; fail 15 "Spark 가 intake export 를 만들지 못했다 (로그: $SPARK_LOG)"; }
  # 뒤 단계는 parquet 을 읽지 않지만, 로컬 출력은 지금까지의 달과 같은 자리에 둔다
  if [[ "$SPARK_IO" == hdfs ]]; then
    timed hdfs_get fetch_output || fail 17 "HDFS 출력 회수 실패 (HDFS 사본은 남긴다: $HDFS_MONTH_DIR/output)"
    cleanup_hdfs
  fi
  # 실행 결과 JSON 은 로그 마지막 줄에 나온다.
  grep -o '{"runId".*' "$SPARK_LOG" | tail -1 > "$BASE/spark-run.json" || true
  "$VENV_PY" -c "
import json,sys
d=json.load(open(sys.argv[1],encoding='utf-8'))
print('  burstEvaluation :', d.get('burstEvaluation'))
print('  burstCount      :', d.get('burstCount'))
print('  rawRows/dedup   :', d.get('rawRowCount'), '/', d.get('articleCountAfterDedup'))
print('  candidates/clusters:', d.get('candidateCount'), '/', d.get('clusterCount'))
print('  phaseTimingMs   :', d.get('phaseTimingMs'))
print('  transform/report ms:', d.get('transformDurationMs'), '/', d.get('reportDurationMs'))
" "$BASE/spark-run.json" 2>/dev/null || true
fi

# ════════════════════════════════════════════════════════════════════════════
say "9/9 Python intake"
# ════════════════════════════════════════════════════════════════════════════
INTAKE_OUT="$BASE/intake"
if [[ -f "$INTAKE_OUT/candidates.json" ]]; then
  echo "이미 있음 — 건너뜀"
else
  rm -rf "$INTAKE_OUT"
  t0=$(date +%s.%N)
  PYTHONPATH="$WORKTREE/AI/data-pipeline:$SPARK_PIPELINE" "$VENV_PY" -c "
import sys
from classet_data.candidate_intake import create_candidates, load_candidate_bundle
res = create_candidates(sys.argv[1], sys.argv[2], analysis_mode='CATALOG',
                        start=sys.argv[3], end=sys.argv[4], market_context=None,
                        limit=int(sys.argv[5]), per_day_cap=int(sys.argv[6]))
env, man = load_candidate_bundle(sys.argv[2] + '/candidates.json')
print('후보 풀', res['selectedCount'], '| rankSource', man['arguments']['rankSource'],
      '| policy', man['arguments'].get('rankingPolicyVersion'))
from collections import Counter
print('탈락:', Counter(s['code'] for s in man['skipped']).most_common(8))
" "$INTAKE_EXPORT" "$INTAKE_OUT" "$MONTH_START" "$(date -u -d "$MONTH_END_EXCL -1 day" +%F)" \
  "$INTAKE_LIMIT" "$INTAKE_PER_DAY_CAP" || fail 16 "intake 실패"
  record intake "$(echo "$(date +%s.%N) - $t0" | bc)"
fi

# ════════════════════════════════════════════════════════════════════════════
say "완료 — 단계별 소요시간"
# ════════════════════════════════════════════════════════════════════════════
cat "$TIMINGS"
if [[ -z "$RUN_GMS" ]]; then
  cat <<TXT

GMS 단계는 크레딧을 쓰므로 건너뛰었다.  위 수치를 확인한 뒤 실행한다:

  RUN_GMS=1 bash $0 $MONTH

TXT
  exit 0
fi

# ════════════════════════════════════════════════════════════════════════════
say "GMS 추출"
# ════════════════════════════════════════════════════════════════════════════
GMS_OUT="$BASE/gms"
GMS_ARGS=(
  --candidates "$INTAKE_OUT/candidates.json"
  --analysis-mode CATALOG
  --output "$GMS_OUT"
  --version "$RUN_ID"
  --gms-reasoning-effort "$GMS_REASONING_EFFORT"
  --completion-cap "$GMS_COMPLETION_CAP"
  --max-gms-calls "$GMS_MAX_CALLS"
  --max-credits "$GMS_MAX_CREDITS"
  --gms-campaign-dir "$GMS_CAMPAIGN_DIR"
  --gms-campaign-max-credits "$GMS_CAMPAIGN_MAX_CREDITS"
  --gms-cache-dir "$BASE/gms-cache"
)
# reasoning minimal 과 cap 3000 은 이미 실패한 조합이다: 추론 토큰이 상한을
# 먹어 응답이 비거나 잘린다.  low + 8000 이 실측으로 통과한 조합이다.
[[ -n "$ARCHIVE_FALLBACK" ]] && GMS_ARGS+=( --archive-fallback )

t0=$(date +%s.%N)
PYTHONPATH="$WORKTREE/AI/data-pipeline:$WORKTREE/AI/news-pipeline"   "$VENV_PY" -m classet_data.news collect "${GMS_ARGS[@]}"   > "$BASE/gms-run.json" 2>"$LOGS/gms-err.log" || true
record gms "$(echo "$(date +%s.%N) - $t0" | bc)"

PYTHONIOENCODING=utf-8 "$VENV_PY" - "$BASE" <<'PY'
import json, sys, pathlib, collections
base = pathlib.Path(sys.argv[1])
result = base / "gms" / "collection-result.json"
if not result.exists():
    print("collection-result.json 없음"); print((base / "logs" / "gms-err.log").read_text(encoding="utf-8")[-1200:]); raise SystemExit(1)
data = json.loads(result.read_text(encoding="utf-8"))
print("  후보 %s | 발행 %s" % (data.get("candidateCount"), data.get("publishedCount")))
print("  실패:", collections.Counter(f.get("code") for f in data.get("failures", [])).most_common(8))
archive = [a for a in (data.get("sourceAttempts") or []) if a.get("via") == "ARCHIVE"]
if archive:
    print("  아카이브 시도 %d건:" % len(archive), collections.Counter(a.get("code") for a in archive).most_common(6))
calls = [c for c in (data.get("gmsCalls") or []) if not c.get("cacheHit")]
print("  실호출 %d건 | 크레딧 %.1f" % (len(calls), sum(c.get("estimatedCredits") or 0 for c in calls)))
snapshot = base / "gms" / "issue-snapshot.json"
if snapshot.exists():
    issues = json.loads(snapshot.read_text(encoding="utf-8")).get("issues", [])
    print("  === 발행 %d건 ===" % len(issues))
    for issue in issues:
        via = ",".join(s.get("retrieval", {}).get("archive", "LIVE") for s in issue.get("sources", []))
        print("    %s  [%s]  %s" % (issue.get("eventStartDate"), via, issue.get("title")))
PY
