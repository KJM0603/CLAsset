#!/bin/bash
# Infra/scripts/yarn-labels.sh — 2노드 실험용 node label 등록/해제 (Infra/docs/08 §5.2)
#
# 사용: ./yarn-labels.sh apply | clear | status      (데이터 서버, ubuntu, RM 이 떠 있어야 한다)
#
# apply : 라벨 data 를 exclusive=false 로 만들고 데이터 노드(classet-data:8041)에 붙인다.
#         exclusive=true(기본값)면 라벨 없는 executor 요청이 데이터 노드를 쓸 수 없어 A 는 executor 를 배치하지 못한다.
# clear : 데이터 노드의 라벨을 떼고 라벨 data 를 지운다 (08 §6 원복 2단계). yarn-site 의 node-labels 설정은 setup-server.sh 가 되돌린다.
# 라벨·매핑은 RM 상태(fs-store)에 남으므로 XML 원복만으로는 사라지지 않는다. clear 를 꼭 먼저 실행한다.
set -euo pipefail
ACTION="${1:-}"
[ "$(id -un)" = ubuntu ] || { echo "[yarn-labels] run as ubuntu" >&2; exit 1; }
# shellcheck disable=SC1091
. /etc/profile.d/hadoop.sh
DATA_NODE=classet-data:8041
LABEL=data

log() { printf '[yarn-labels %s] %s\n' "$(date +%H:%M:%S)" "$*"; }
show() {
  echo "--- cluster node labels ---"; yarn cluster --list-node-labels 2>/dev/null || echo "  (RM unreachable 또는 라벨 비활성)"
  echo "--- node -list -showDetails (Node-Labels 줄) ---"; yarn node -list -showDetails 2>/dev/null | grep -E "^[^ ]+:[0-9]+|Node-Labels" || true
}
case "$ACTION" in
  apply)
    yarn rmadmin -addToClusterNodeLabels "$LABEL(exclusive=false)"
    yarn rmadmin -replaceLabelsOnNode "$DATA_NODE=$LABEL"
    log "applied: $LABEL(exclusive=false) on $DATA_NODE"; show ;;
  clear)
    yarn rmadmin -replaceLabelsOnNode "$DATA_NODE" || log "라벨 해제 명령 실패(이미 없음?) — 아래 상태로 확인"
    yarn rmadmin -removeFromClusterNodeLabels "$LABEL" || log "라벨 삭제 명령 실패(이미 없음?) — 아래 상태로 확인"
    log "cleared"; show ;;
  status) show ;;
  *) echo "usage: $0 apply|clear|status" >&2; exit 1 ;;
esac
