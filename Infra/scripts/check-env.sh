#!/usr/bin/env bash
# 환경변수 계약 검증 (01 §6). 값은 절대 출력하지 않는다. 키 이름만 다룬다.
#
# 사용:
#   check-env.sh <example> <env>        서버·배포: (1)~(5) 전부. Jenkinsfile 3단계가 빌드 전에 호출한다
#   check-env.sh --code-only <example>  로컬 pre-commit: (1)·(4)만 (.env 없이)
# 종료 코드: 0 통과 / 1 실패(배포 중단) / 2 경고만(UNSTABLE)
#
# (1) 코드(${KEY})의 키가 example 에 없다        → 실패
# (2) example 의 키가 서버 .env 에 없다           → 실패
# (3) 필수·필수(서버) 키의 값이 비어 있다          → 실패. 선택 키는 빈 값 허용
# (4) example 에만 남은 죽은 키                   → 경고
# (5) 값 형식: $ ' " # 앞뒤 공백, CRLF            → 실패 (.env.example 머리말의 값 작성 규칙)
set -euo pipefail

usage() { echo "usage: $0 <example> <env> | $0 --code-only <example>" >&2; exit 1; }

CODE_ONLY=false
if [ "${1:-}" = "--code-only" ]; then CODE_ONLY=true; shift; fi
EXAMPLE="${1:-}"; ENV_FILE="${2:-}"
[ -n "$EXAMPLE" ] || usage
$CODE_ONLY || [ -n "$ENV_FILE" ] || usage
[ -f "$EXAMPLE" ] || { echo "FAIL: example 없음: $EXAMPLE" >&2; exit 1; }

ROOT=$(cd "$(dirname "$0")/../.." && pwd)
# ${KEY} 를 쓰는 코드. compose 는 서버 배포, application*.yml 은 Spring (대문자 키만. ${app.x} 같은 내부 참조는 제외)
CODE_GLOBS=("$ROOT"/Infra/docker-compose*.yml "$ROOT"/Back/src/main/resources/application*.yml)

FAIL=0; WARN=0
fail() { echo "FAIL: $*" >&2; FAIL=1; }
warn() { echo "WARN: $*" >&2; WARN=1; }

# --- example 파싱: KEY → 토큰 (직전 주석 줄의 첫 단어) ---
declare -A TOKEN
EXAMPLE_KEYS=()
last_comment=""
while IFS= read -r line || [ -n "$line" ]; do
  line=${line%$'\r'}
  case "$line" in
    \#*) last_comment=${line#\#}; last_comment=${last_comment# } ;;
    "") last_comment="" ;;
    *)
      if [[ "$line" =~ ^([A-Z][A-Z0-9_]*)= ]]; then
        key=${BASH_REMATCH[1]}
        tok=${last_comment%% *}
        case "$tok" in
          "필수."|"선택."|"필수(서버).") TOKEN[$key]=$tok; EXAMPLE_KEYS+=("$key") ;;
          *) fail "example 키 $key 의 직전 주석 첫 토큰이 필수./선택./필수(서버). 중 하나가 아님" ;;
        esac
      fi
      last_comment="" ;;
  esac
done < "$EXAMPLE"

# --- (1) 코드 키 ⊆ example, (4) example 키 ⊆ 코드 ---
mapfile -t CODE_KEYS < <(grep -ohE '\$\{[A-Z][A-Z0-9_]*' "${CODE_GLOBS[@]}" 2>/dev/null | sed 's/^\${//' | sort -u)
for k in "${CODE_KEYS[@]}"; do
  [ -n "${TOKEN[$k]+x}" ] || fail "(1) 코드가 쓰는 키 $k 가 example 에 없음"
done
for k in "${EXAMPLE_KEYS[@]}"; do
  printf '%s\n' "${CODE_KEYS[@]}" | grep -qx "$k" || warn "(4) example 키 $k 를 쓰는 코드가 없음 (죽은 키?)"
done

if $CODE_ONLY; then
  [ $FAIL -eq 0 ] || exit 1; [ $WARN -eq 0 ] || exit 2
  echo "OK: 코드 ↔ example 일치 (${#EXAMPLE_KEYS[@]} keys)"; exit 0
fi

# --- 서버 .env: (2) (3) (5) ---
[ -f "$ENV_FILE" ] || { echo "FAIL: .env 없음: $ENV_FILE" >&2; exit 1; }
grep -q $'\r' "$ENV_FILE" && fail "(5) .env 에 CRLF 가 있음"
declare -A ENV_HAS ENV_EMPTY
while IFS= read -r line || [ -n "$line" ]; do
  line=${line%$'\r'}
  [[ "$line" =~ ^([A-Z][A-Z0-9_]*)=(.*)$ ]] || continue
  key=${BASH_REMATCH[1]}; val=${BASH_REMATCH[2]}
  ENV_HAS[$key]=1
  [ -z "$val" ] && ENV_EMPTY[$key]=1
  case "$val" in
    *[\$\'\"#]*) fail "(5) $key 값에 \$ ' \" # 중 하나가 있음" ;;
    " "*|*" ") fail "(5) $key 값 앞뒤에 공백이 있음" ;;
  esac
  [ -n "${TOKEN[$key]+x}" ] || warn ".env 에만 있는 키 $key (example 에 없음)"
done < "$ENV_FILE"

for k in "${EXAMPLE_KEYS[@]}"; do
  if [ -z "${ENV_HAS[$k]+x}" ]; then fail "(2) example 키 $k 가 .env 에 없음"; continue; fi
  if [ -n "${ENV_EMPTY[$k]+x}" ] && [ "${TOKEN[$k]}" != "선택." ]; then fail "(3) ${TOKEN[$k]} 키 $k 의 값이 비어 있음"; fi
done

[ $FAIL -eq 0 ] || exit 1
[ $WARN -eq 0 ] || exit 2
echo "OK: 환경변수 계약 통과 (${#EXAMPLE_KEYS[@]} keys)"
