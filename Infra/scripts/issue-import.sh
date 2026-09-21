#!/bin/bash
# 경제 이슈 묶음 반입·활성화 명령 (Back/docs/issue-importer-105.md, 01 §7, 05 §16). 서비스 EC2에서 실행한다.
# 배포 중인 backend 이미지(.env 의 BACKEND_TAG)를 prod,issue-import 프로필로 한 번 돌리고 종료한다.
# 웹 서버를 띄우지 않으므로 포트를 열지 않는다. 컨테이너에는 DB 접속값 3개만 넘긴다 (관리자 계정·JWT 는 넘기지 않는다, 03 §7.3).
# 같은 태그를 쓰는 이유: 이 프로필에서도 Flyway 가 돌기 때문에 운영 backend 보다 새 이미지로 돌리면 스키마가 먼저 바뀐다.
#
#   Infra/scripts/issue-import.sh import <버전> [--allow-synthetic]   # 반입만 (활성화 안 함). --allow-synthetic 은 테스트 픽스처 전용
#   Infra/scripts/issue-import.sh activate <버전>                     # 반입된 버전을 활성화 (기존 ACTIVE 는 SUPERSEDED)
#
# 묶음 위치: 호스트 /home/ubuntu/classet-data/issues/<버전>/ 에 manifest.json·manifest.sha256·issues.json 세 파일.
# 컨테이너 안에서는 /data/issues/<버전> 으로 보인다. 성공 exit 0, 실패 exit 1. 사유는 로그와 issue_import_attempt 테이블.
set -euo pipefail

REPO_DIR=/home/ubuntu/S15P21A607
ENV_FILE="$REPO_DIR/Infra/.env"
HOST_ISSUES_DIR=/home/ubuntu/classet-data/issues
CONTAINER_ISSUES_DIR=/data/issues
NETWORK=classet-net

usage() {
  echo "사용법: $0 import <버전> [--allow-synthetic] | $0 activate <버전>" >&2
  exit 2
}

cmd=${1:-}
version=${2:-}
[[ -n "$version" ]] || usage
# 버전은 디렉터리 이름이자 커맨드라인 인자다. 경로 문자를 막는다
[[ "$version" =~ ^[A-Za-z0-9._-]+$ ]] || { echo "버전 이름에 허용되지 않는 문자: $version" >&2; exit 2; }

case "$cmd" in
  import)
    bundle="$HOST_ISSUES_DIR/$version"
    [[ -d "$bundle" ]] || { echo "묶음 디렉터리가 없다: $bundle" >&2; exit 2; }
    args=("--issue-import.path=$CONTAINER_ISSUES_DIR/$version")
    if [[ "${3:-}" == "--allow-synthetic" ]]; then
      args+=("--issue-import.allow-synthetic=true")
    elif [[ -n "${3:-}" ]]; then
      usage
    fi
    ;;
  activate)
    [[ -z "${3:-}" ]] || usage
    args=("--issue-import.activate-version=$version")
    ;;
  *)
    usage
    ;;
esac

[[ -f "$ENV_FILE" ]] || { echo ".env 가 없다: $ENV_FILE" >&2; exit 2; }
tag=$(grep -E '^BACKEND_TAG=' "$ENV_FILE" | cut -d= -f2-)
[[ -n "$tag" ]] || { echo "BACKEND_TAG 가 .env 에 없다" >&2; exit 2; }

# DB 접속값 3개만 임시 env-file 로 넘긴다. 값은 화면·로그에 찍지 않는다
tmp=$(mktemp)
chmod 600 "$tmp"
trap 'rm -f "$tmp"' EXIT
grep -E '^(POSTGRES_DB|APP_DB_USER|APP_DB_PASSWORD)=' "$ENV_FILE" > "$tmp"
[[ "$(wc -l < "$tmp")" -eq 3 ]] || { echo "POSTGRES_DB·APP_DB_USER·APP_DB_PASSWORD 가 .env 에 모두 있어야 한다" >&2; exit 2; }

echo "[issue-import] $cmd $version image=classet-backend:$tag"
set +e
docker run --rm --network "$NETWORK" \
  -v "$HOST_ISSUES_DIR:$CONTAINER_ISSUES_DIR:ro" \
  --env-file "$tmp" \
  -e SPRING_PROFILES_ACTIVE=prod,issue-import \
  -e TZ=Asia/Seoul \
  "classet-backend:$tag" "${args[@]}"
rc=$?
set -e
echo "[issue-import] exit $rc"
exit "$rc"
