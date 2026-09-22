-- 감시 전용 DB 계정 classet_monitor (S15P21A607-214, 05 §15.11). postgres_exporter 가 이 계정으로 통계만 읽는다.
--
-- 권한: pg_monitor 멤버(통계 뷰·설정 읽기)뿐이다. 앱 테이블·스키마에 아무 권한도 주지 않는 것이 실제 방어선이다.
--   default_transaction_read_only 는 실수 방지용 기본값일 뿐이다 — 세션에서 SET 으로 끌 수 있다. 이 계정에 권한을 더할 때는 그 점을 전제로 본다.
--   동시 연결은 3개까지.
-- 실행: 관리자 계정으로 한 번. 이미 있으면 비밀번호·연결 한도만 다시 맞춘다(여러 번 돌려도 된다).
--   서버 Infra/ 에서 (.env 를 셸에 올리지 않고 컨테이너에 키 이름만 넘긴다):
--     C="docker compose -f docker-compose.yml -f docker-compose.prod.yml"
--     MONITOR_DB_PASSWORD=$(grep '^MONITOR_DB_PASSWORD=' .env | cut -d= -f2-) \
--       $C exec -T -e MONITOR_DB_PASSWORD db sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < db/monitor-role.sql
-- 비밀값: 01-app-role.sh 와 같이 psql \getenv 로 환경변수를 직접 읽고 :'리터럴' 인용으로 넣는다. 명령 인자에 값이 나오지 않는다.
-- 빈 볼륨 첫 기동(db/init)에는 넣지 않았다. db 서비스 환경변수를 바꾸면 배포 때 db 컨테이너가 다시 만들어질 수 있고,
-- 모니터링은 서버에서만 돈다.

\getenv pw MONITOR_DB_PASSWORD
\if :{?pw}
\else
\set pw ''
\endif
-- 없을 때와 빈 값일 때 모두 멈춘다. 빈 비밀번호로 계정을 만들면 로그인이 안 돼 exporter 가 "DB 응답 없음"을 울린다
SELECT length(:'pw') = 0 AS pw_empty \gset
\if :pw_empty
DO $$ BEGIN RAISE EXCEPTION 'MONITOR_DB_PASSWORD 가 없거나 비었다. .env 값을 확인하고 exec -e MONITOR_DB_PASSWORD 로 넘긴다'; END $$;
\endif

SELECT NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'classet_monitor') AS need_create \gset

BEGIN;
\if :need_create
CREATE ROLE classet_monitor LOGIN PASSWORD :'pw' NOSUPERUSER NOCREATEDB NOCREATEROLE CONNECTION LIMIT 3;
\else
ALTER ROLE classet_monitor LOGIN PASSWORD :'pw' CONNECTION LIMIT 3;
\endif
GRANT pg_monitor TO classet_monitor;
ALTER ROLE classet_monitor SET default_transaction_read_only = on;
COMMIT;

SELECT rolname, rolcanlogin, rolconnlimit, pg_has_role(rolname, 'pg_monitor', 'MEMBER') AS pg_monitor
FROM pg_roles WHERE rolname = 'classet_monitor';
