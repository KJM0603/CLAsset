#!/bin/bash
# Infra/hadoop-nm/nm-ctl.sh — 서비스 EC2 에서 실험용 NodeManager 컨테이너 빌드/기동/정지/제거 (Infra/docs/08 §5.1, §6)
#
# 사용: ./nm-ctl.sh build <코드 SHA> | start <코드 SHA> | stop | rm | status | logs | guard [MiB]
#   build : 레포(/home/ubuntu/S15P21A607)에 있는 그 SHA 의 AI/spark-pipeline·Infra/hadoop-nm 만 git archive 로
#           꺼내 이미지 classet-nm:<SHA> 를 만든다. 배포 클론의 HEAD·작업 트리와 무관하다.
#           데이터 서버 executor 와 코드가 같은지 보려고 AI/spark-pipeline 트리 해시를 label 로 남긴다
#   start : --network host (UFW 정책 그대로 적용), --cpus 1.5, --memory 5g, swap 불허, 이름 해석은 --add-host (호스트 /etc/hosts 는 컨테이너에 안 들어간다)
#   stop  : 장애 실험(08 §5.4)에도 이 명령을 쓴다 = "서비스 NM 과 그 executor 의 동시 중단"
#   rm    : 컨테이너·이미지 제거. 볼륨(/home/ubuntu/hadoop-nm)은 로그 보존 뒤 사람이 지운다 (08 §6)
#   guard : 컨테이너가 떠 있는 동안 30초마다 MemAvailable 을 보고 기준(기본 1536MiB) 밑이면 정지한다.
#           무인 백필 중 배포 빌드와 겹쳐 운영 서비스 메모리가 모자라지 않게 한다(08 §11). tmux 에서 띄운다
set -euo pipefail
ACTION="${1:-}"; SHA="${2:-}"
NAME=classet-nm
REPO=/home/ubuntu/S15P21A607
DATA_DIR=/home/ubuntu/hadoop-nm
DATA_IP=172.26.0.178
SERVICE_IP=172.26.15.26
log() { printf '[nm-ctl %s] %s\n' "$(date +%H:%M:%S)" "$*"; }
case "$ACTION" in
  build)
    [ -n "$SHA" ] || { echo "usage: $0 build <sha>" >&2; exit 1; }
    git -C "$REPO" cat-file -e "$SHA^{commit}" 2>/dev/null || { echo "레포에 $SHA 커밋이 없다. 배포가 그 커밋을 받은 뒤 다시 실행한다" >&2; exit 1; }
    TREE=$(git -C "$REPO" rev-parse "$SHA:AI/spark-pipeline")
    git -C "$REPO" archive "$SHA" AI/spark-pipeline Infra/hadoop-nm \
      | docker build -f Infra/hadoop-nm/Dockerfile --label "classet.sha=$SHA" --label "classet.spark-tree=$TREE" -t "$NAME:$SHA" -
    docker image inspect "$NAME:$SHA" --format 'built {{.Id}} size {{.Size}} spark-tree {{index .Config.Labels "classet.spark-tree"}}' ;;
  start)
    [ -n "$SHA" ] || { echo "usage: $0 start <sha>" >&2; exit 1; }
    # 배포 10a 의 SonarQube 분석이 도는 중이면 시작하지 않는다. 분석은 테스트를 다시 돌려 CPU 2·메모리 3GB 를 최대 10분 쓴다.
    # 분석 쪽(sonar-scan.sh)은 시작할 때 이 컨테이너가 있으면 건너뛰므로, 두 쪽이 서로를 확인한다
    scans=$(docker ps --format '{{.Names}}' | grep '^classet-sonar-scan-' || true)
    [ -z "$scans" ] || { echo "SonarQube 분석 중($scans)이라 시작하지 않는다. 분석이 끝난 뒤 다시 실행한다" >&2; exit 1; }
    mkdir -p "$DATA_DIR"
    docker run -d --name "$NAME" --network host --restart no \
      --cpus 1.5 --memory 5g --memory-swap 5g \
      --add-host "classet-data:$DATA_IP" --add-host "classet-service:$SERVICE_IP" \
      -v "$DATA_DIR:/hadoop-data" "$NAME:$SHA"
    sleep 8; docker logs "$NAME" 2>&1 | tail -5
    log "해석 검증:"; docker exec "$NAME" getent hosts classet-data classet-service
    log "데이터 서버에서 확인: yarn node -list 에 classet-service:8041 RUNNING" ;;
  stop)   docker stop -t 20 "$NAME"; log "stopped $(date -Is)" ;;
  rm)     docker rm -f "$NAME" 2>/dev/null || true; docker images "$NAME" -q | xargs -r docker rmi; log "removed container + images. 볼륨 $DATA_DIR 는 보존 뒤 수동 삭제" ;;
  status) docker ps -a --filter "name=$NAME" --format 'table {{.Names}}\t{{.Status}}\t{{.Image}}'; docker stats --no-stream "$NAME" 2>/dev/null || true ;;
  logs)   docker logs --tail 50 "$NAME" ;;
  guard)
    LIMIT_MIB="${SHA:-1536}"
    [[ "$LIMIT_MIB" =~ ^[0-9]+$ ]] || { echo "usage: $0 guard [MiB]" >&2; exit 1; }
    log "메모리 가드 시작: MemAvailable < ${LIMIT_MIB}MiB 이면 $NAME 정지 (30초 간격)"
    while docker ps --format '{{.Names}}' | grep -qx "$NAME"; do
      avail=$(awk '/^MemAvailable:/ {print int($2 / 1024)}' /proc/meminfo)
      if [ "$avail" -lt "$LIMIT_MIB" ]; then
        log "MemAvailable ${avail}MiB < ${LIMIT_MIB}MiB → $NAME 정지"
        docker stop -t 20 "$NAME"
        break
      fi
      sleep 30
    done
    log "가드 종료 ($NAME 실행 중 아님)" ;;
  *) echo "usage: $0 build|start <sha> | stop | rm | status | logs | guard [MiB]" >&2; exit 1 ;;
esac
