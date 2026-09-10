#!/bin/sh
# 커밋 메시지 첫 줄에 scope 가 없으면 브랜치 이름의 Jira 티켓 번호를 넣는다 (CONVENTION.md 4장·11장).
#   브랜치 feat/S15P21A607-58-login 에서
#     "feat: 로그인 추가"               -> "feat(S15P21A607-58): 로그인 추가"
#     "feat(S15P21A607-58): 로그인 추가" -> 그대로 (scope 가 맞는지는 commitlint 가 검사)
#     "로그인 추가"                     -> 그대로 (type 이 없으면 추측하지 않는다. commitlint 가 거부한다)
#   티켓 번호가 없는 브랜치(dev, master)와 Merge/Revert 메시지는 건드리지 않는다.
# 항상 exit 0 이다. 실패해도 커밋을 막지 않고 commitlint 에 맡긴다.

MSG_FILE="$1"
[ -n "$MSG_FILE" ] && [ -f "$MSG_FILE" ] || exit 0

BRANCH=$(git symbolic-ref --quiet --short HEAD 2>/dev/null) || exit 0
TICKET=$(printf '%s\n' "$BRANCH" | sed -n -E 's#^[a-z]+/([A-Z][A-Z0-9]+-[0-9]+)(-.*)?$#\1#p')
[ -n "$TICKET" ] || exit 0

# 첫 번째 "주석·빈 줄이 아닌" 줄이 "type: " 또는 "type!: " 로 시작하면 type 뒤에 (티켓) 을 붙인다
if awk -v t="$TICKET" '
  !done && !/^#/ && NF {
    done = 1
    if ($0 ~ /^[a-z]+!?: /) { sub(/^[a-z]+/, "&(" t ")"); changed = 1; fixed = $0 }
  }
  { print }
  END { if (changed) { print "[commit-msg] scope 자동 추가: " fixed > "/dev/stderr"; exit 0 } exit 3 }
' "$MSG_FILE" > "$MSG_FILE.tmp"; then
  mv "$MSG_FILE.tmp" "$MSG_FILE"
else
  rm -f "$MSG_FILE.tmp"
fi
exit 0
