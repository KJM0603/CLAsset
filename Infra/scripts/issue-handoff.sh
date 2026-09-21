#!/bin/bash
# 경제 이슈 묶음 직접 전달 (01 §7, 05 §16.2). 데이터 EC2에서 실행한다.
# /home/ubuntu/classet-data/outgoing/<버전>/ 을 서비스 EC2 /home/ubuntu/classet-data/issues/<버전>/ 로 tar 스트리밍한다.
# PC 를 거치지 않는다. 데이터 서버의 전용 키(~/.ssh/id_ed25519_classet_handoff)와 ssh 별칭 classet-service 를 쓴다.
# 서비스 서버 authorized_keys 에는 from="172.26.0.178",restrict 로 등록돼 있어 다른 IP·포트 포워딩·PTY 는 거부된다.
#
#   Infra/scripts/issue-handoff.sh <버전>
#
# 순서: 세 파일 확인 → manifest.sha256 대조 → validate(VALID, fixture 허용 없음) → 서비스 서버 중복 확인 → 전송 → 양쪽 sha256 대조.
# 하나라도 어긋나면 그 자리에서 멈춘다(exit 1). 전송 뒤 불일치면 받은 디렉터리를 지운다. 반입은 서비스 서버의 issue-import.sh 가 한다.
set -euo pipefail

OUTGOING_DIR=${HANDOFF_OUTGOING_DIR:-/home/ubuntu/classet-data/outgoing}
REMOTE=${HANDOFF_REMOTE:-classet-service}
REMOTE_ISSUES_DIR=${HANDOFF_REMOTE_ISSUES_DIR:-/home/ubuntu/classet-data/issues}
PYTHON=${HANDOFF_PYTHON:-/home/ubuntu/venv/bin/python}
FILES="issues.json manifest.json manifest.sha256"

usage() {
  echo "사용법: $0 <버전>" >&2
  exit 2
}

log() { echo "[issue-handoff] $*"; }
fail() { echo "[issue-handoff] 실패: $*" >&2; exit 1; }

version=${1:-}
[[ -n "$version" ]] || usage
[[ "$version" =~ ^[A-Za-z0-9._-]+$ ]] || fail "버전 이름에 허용되지 않는 문자: $version"

src="$OUTGOING_DIR/$version"
[[ -d "$src" ]] || fail "묶음 디렉터리가 없습니다: $src"

# 1. 정확히 세 파일
actual_files=$(cd "$src" && ls -1A | sort | tr '\n' ' ' | sed 's/ $//')
[[ "$actual_files" == "issues.json manifest.json manifest.sha256" ]] || fail "파일 구성이 다릅니다: $actual_files"

# 2. manifest.sha256 대조
expected_sha=$(tr -d '\r\n' < "$src/manifest.sha256" | cut -d' ' -f1)
actual_sha=$(sha256sum "$src/manifest.json" | cut -d' ' -f1)
[[ "$expected_sha" == "$actual_sha" ]] || fail "manifest.sha256 불일치 (기대 $expected_sha, 실제 $actual_sha)"

# 3. validate — fixture 허용 없이 VALID 여야 하고 datasetVersion 이 디렉터리 이름과 같아야 한다
validate_out=$("$PYTHON" -m classet_data.delivery validate --bundle "$src")
log "validate: $validate_out"
grep -q '"status": "VALID"' <<<"$validate_out" || fail "validate 결과가 VALID 가 아닙니다"
grep -q "\"datasetVersion\": \"$version\"" <<<"$validate_out" || fail "manifest datasetVersion 이 디렉터리 이름($version)과 다릅니다"

# 4. 서비스 서버 중복 확인 — 버전은 불변이라 같은 이름 위에 덮어쓰지 않는다
if ssh "$REMOTE" "test -e '$REMOTE_ISSUES_DIR/$version'"; then
  fail "서비스 서버에 같은 버전이 이미 있습니다: $REMOTE_ISSUES_DIR/$version (새 내용은 새 버전 이름으로)"
fi

# 5. 전송
log "전송 $src -> $REMOTE:$REMOTE_ISSUES_DIR/$version"
tar -C "$OUTGOING_DIR" -cf - "$version" | ssh "$REMOTE" "tar -C '$REMOTE_ISSUES_DIR' -xf -"

# 6. 양쪽 sha256 대조 (세 파일 전부). 불일치면 받은 쪽을 지운다
local_sums=$(cd "$src" && sha256sum $FILES)
remote_sums=$(ssh "$REMOTE" "cd '$REMOTE_ISSUES_DIR/$version' && sha256sum $FILES")
if [[ "$local_sums" != "$remote_sums" ]]; then
  ssh "$REMOTE" "rm -rf '$REMOTE_ISSUES_DIR/$version'" || true
  fail "전송 후 sha256 불일치. 받은 디렉터리를 지웠습니다"
fi
log "sha256 일치 (3 파일)"
log "완료. 다음: 서비스 서버에서 bash Infra/scripts/issue-import.sh import $version"
