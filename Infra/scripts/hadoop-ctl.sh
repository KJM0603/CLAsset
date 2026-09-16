#!/bin/bash
# Infra/scripts/hadoop-ctl.sh — Hadoop 싱글노드 데몬 기동/정지/상태
#
# 사용: ./hadoop-ctl.sh start | stop | status
#
# start-dfs.sh/start-yarn.sh 대신 `hdfs/yarn --daemon` 으로 데몬을 직접 띄운다.
# 그래서 localhost ssh(= ~/.ssh/authorized_keys 추가)가 필요 없다.
# 재부팅 후에는 systemd 유닛 hadoop.service 가 이 스크립트로 자동 기동한다(setup-server.sh data 가 등록).
# 수동 조작은 그대로 쓸 수 있다. systemd 를 거치려면 `sudo systemctl start|stop hadoop`.
# 실패를 숨기지 않는다: 시작 명령이 실패하거나 시작 직후 죽으면 비정상 종료한다.
set -euo pipefail

ACTION="${1:-}"
[ "$(id -un)" = ubuntu ] || { echo "[hadoop-ctl] run as ubuntu (current: $(id -un)). sudo 로 실행하면 pid 파일 이름이 달라져 데몬을 못 찾는다" >&2; exit 1; }
[ -f /etc/profile.d/hadoop.sh ] || { echo "[hadoop-ctl] /etc/profile.d/hadoop.sh 없음. setup-server.sh data 먼저 실행" >&2; exit 1; }
# shellcheck disable=SC1091
. /etc/profile.d/hadoop.sh

HADOOP_ENV_SH="$HADOOP_CONF_DIR/hadoop-env.sh"
[ -f "$HADOOP_ENV_SH" ] || { echo "[hadoop-ctl] $HADOOP_ENV_SH 없음" >&2; exit 1; }
PID_DIR=$(sed -n 's/^export HADOOP_PID_DIR=//p' "$HADOOP_ENV_SH" | tail -1)
LOG_DIR=$(sed -n 's/^export HADOOP_LOG_DIR=//p' "$HADOOP_ENV_SH" | tail -1)
[ -n "$PID_DIR" ] && [ -n "$LOG_DIR" ] || { echo "[hadoop-ctl] HADOOP_PID_DIR/HADOOP_LOG_DIR 를 $HADOOP_ENV_SH 에서 못 읽음" >&2; exit 1; }

# 순서 = 시작 순서. stop 은 역순
DAEMONS=(hdfs:namenode hdfs:datanode hdfs:secondarynamenode yarn:resourcemanager yarn:nodemanager)
START_WAIT=5
STOP_WAIT_MAX=30

log() { printf '[hadoop-ctl %s] %s\n' "$(date +%H:%M:%S)" "$*"; }
pid_file() { echo "$PID_DIR/hadoop-$USER-$1.pid"; }
pid_of() { cat "$(pid_file "$1")" 2>/dev/null || true; }
is_running() { local p; p=$(pid_of "$1"); [ -n "$p" ] && kill -0 "$p" 2>/dev/null; }

start_one() {
  local cmd=${1%%:*} d=${1##*:}
  if is_running "$d"; then log "$d: already running (pid $(pid_of "$d"))"; return; fi
  if ! "$cmd" --daemon start "$d"; then
    log "$d: start command failed" >&2; exit 1
  fi
  sleep "$START_WAIT"
  if ! is_running "$d"; then
    log "$d: exited right after start. log: $LOG_DIR/hadoop-$USER-$d-$(hostname).log" >&2; exit 1
  fi
  log "$d: started (pid $(pid_of "$d"))"
}

stop_one() {
  local cmd=${1%%:*} d=${1##*:} i
  if ! is_running "$d"; then log "$d: not running"; return; fi
  if ! "$cmd" --daemon stop "$d"; then
    log "$d: stop command failed" >&2; exit 1
  fi
  for ((i=0; i<STOP_WAIT_MAX; i++)); do
    if ! is_running "$d"; then log "$d: stopped"; return; fi
    sleep 1
  done
  log "$d: still running after ${STOP_WAIT_MAX}s (pid $(pid_of "$d"))" >&2; exit 1
}

do_status() {
  local entry d
  for entry in "${DAEMONS[@]}"; do
    d=${entry##*:}
    if is_running "$d"; then echo "  $d: running (pid $(pid_of "$d"))"; else echo "  $d: stopped"; fi
  done
  echo "--- jps ---"; jps 2>/dev/null | grep -v '^[0-9]* Jps$' || echo "  (none)"
  echo "--- hdfs dfsadmin -report (head) ---"; hdfs dfsadmin -report 2>/dev/null | head -12 || echo "  (namenode unreachable)"
  echo "--- yarn node -list ---"; yarn node -list 2>/dev/null || echo "  (resourcemanager unreachable)"
  echo "--- java listening sockets (loopback 이 아닌 것은 04-운영기록에 포트·이유 기록) ---"
  sudo ss -tlnp 2>/dev/null | grep java | awk '{print "  " $4, $6}' || echo "  (none)"
}

case "$ACTION" in
  start)
    for entry in "${DAEMONS[@]}"; do start_one "$entry"; done
    log "all daemons started"
    ;;
  stop)
    for ((i=${#DAEMONS[@]}-1; i>=0; i--)); do stop_one "${DAEMONS[$i]}"; done
    log "all daemons stopped"
    ;;
  status) do_status ;;
  *) echo "usage: $0 start|stop|status" >&2; exit 1 ;;
esac
