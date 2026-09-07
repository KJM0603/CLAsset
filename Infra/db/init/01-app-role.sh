#!/bin/bash
# Spring이 접속할 앱 전용 DB 계정을 만든다. 관리자(POSTGRES_USER)는 compose 초기화·healthcheck 전용이다.
#
# 실행 시점: postgres 이미지가 /docker-entrypoint-initdb.d 를 "빈 볼륨 첫 기동"에만 실행한다.
#   - 이미 초기화된 로컬 볼륨에는 적용되지 않는다.
#   - 보존할 데이터가 없을 때만 `docker compose ... down -v` 로 초기화한다.
#   - 데이터를 남겨야 하면 관리자 계정으로 아래 SQL을 수동 실행한다.
# 권한: 앱 계정은 DB owner 이되 NOSUPERUSER NOCREATEDB NOCREATEROLE.
#   Flyway 가 DDL 을 실행해야 하므로 자기 DB 안에서는 테이블 삭제도 가능하다 (MVP 수용, 01 문서 §10 참고).
# 비밀값 취급: 이름·비밀번호를 셸 보간이나 psql -v 인자로 넘기지 않는다.
#   psql \getenv 로 컨테이너 환경변수를 직접 읽고 :"식별자" / :'리터럴' 인용으로 이스케이프한다.
# 실행 비트: 실행 가능하면 entrypoint 가 서브프로세스로 실행하고, 아니면 entrypoint 셸에 source 한다.
#   source 되어도 안전하도록 set -u / pipefail 은 쓰지 않는다. 커밋 시 git update-index --chmod=+x 로 실행 비트를 기록한다.
set -e

if [ -z "${APP_DB_USER:-}" ] || [ -z "${APP_DB_PASSWORD:-}" ]; then
  echo "[01-app-role] APP_DB_USER 와 APP_DB_PASSWORD 는 비워둘 수 없다" >&2
  exit 1
fi

if [ "$APP_DB_USER" = "$POSTGRES_USER" ]; then
  echo "[01-app-role] APP_DB_USER 는 POSTGRES_USER(관리자)와 같은 이름일 수 없다" >&2
  exit 1
fi

# 롤 생성과 owner 변경을 한 트랜잭션으로. 하나만 성공한 반쪽 상태가 볼륨에 남으면 init 은 다시 돌지 않는다
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'EOSQL'
\getenv app_user APP_DB_USER
\getenv app_pw   APP_DB_PASSWORD
\getenv db       POSTGRES_DB
BEGIN;
CREATE ROLE :"app_user" LOGIN PASSWORD :'app_pw' NOSUPERUSER NOCREATEDB NOCREATEROLE;
ALTER DATABASE :"db" OWNER TO :"app_user";
COMMIT;
EOSQL

echo "[01-app-role] app role created and set as owner of database"
