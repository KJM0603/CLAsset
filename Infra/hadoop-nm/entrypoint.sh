#!/bin/bash
# NM 컨테이너 엔트리포인트: 이름 해석을 먼저 확인하고 NodeManager 를 전경으로 띄운다 (Infra/docs/08 §5.1).
set -euo pipefail
for h in classet-data classet-service; do
  getent hosts "$h" >/dev/null || { echo "[nm] $h 를 해석할 수 없다. docker run 에 --add-host $h:<IP> 를 넣어라" >&2; exit 1; }
done
echo "[nm] classet-data -> $(getent hosts classet-data | cut -d' ' -f1), classet-service -> $(getent hosts classet-service | cut -d' ' -f1)"
mkdir -p /hadoop-data/nm-local /hadoop-data/nm-logs /hadoop-data/logs /hadoop-data/pid
export HADOOP_LOG_DIR=/hadoop-data/logs HADOOP_PID_DIR=/hadoop-data/pid HADOOP_HEAPSIZE_MAX=1024
echo "[nm] starting NodeManager"
exec yarn nodemanager
