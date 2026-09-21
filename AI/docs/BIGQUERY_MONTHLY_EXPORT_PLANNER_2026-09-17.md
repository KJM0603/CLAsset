# BigQuery 월별 export planner 구현 기록 (2026-09-17)

상위 계획: [2017년 1년 백테스트 E2E rehearsal 실행 계획](ONE_YEAR_BACKTEST_REHEARSAL_PLAN_2026-09-16.md)

판정: **P0-4 코드 기반은 구현했다. 실제 BigQuery/GCS export 완료가 아니다.**

## 1. 구현 목적

1년치를 사람이 월별로 쿼리하면 KST 경계, UTC partition, SQL 버전, 비용 기록이 달라질 수 있다. `tools/monthly_bigquery_export_plan.py`는 이를 고정하기 위해 다음 파일을 만든다.

- 월별 `detail-select.sql`: dry-run과 행 수 확인용
- GCS prefix를 지정한 경우 월별 `detail-export.sql`: JSON/GZIP `EXPORT DATA`, `overwrite=false`
- `export-plan.json`: 월별 시간 범위, query SHA-256, policy/registry SHA, dry-run·실행·object 기록 자리

도구 자체에는 BigQuery 제출 코드가 없다. 기본 상태는 모든 달이 `PLANNED_NO_QUERY_SUBMITTED`, dry-run은 `PENDING`, 실행은 `NOT_STARTED`다.

## 2. 현재 적용 정책

- detail 계약은 Spark `bigquery-jsonl`의 13개 컬럼과 같다.
- 쿼리는 현재 검증된 `three-net-v5.3-domain-boundary`/`candidate-detail-v1-experimental` 사전필터를 사용한다.
- 새 시장 registry SHA는 manifest에 고정하지만 상태는 `DRAFT_PINNED_NOT_APPLIED`다.
- 따라서 이 도구가 생성한 SQL을 실행해도 새 registry의 recall 개선을 검증하거나 활성화한 것이 아니다.

## 3. 시간 경계 예시

2017년 1월 KST 범위는 다음처럼 고정된다.

| 구분 | 범위 |
| --- | --- |
| KST 의미 범위 | `2017-01-01T00:00:00+09:00` 이상, `2017-02-01T00:00:00+09:00` 미만 |
| 실제 UTC DATE | `2016-12-31T15:00:00Z` 이상, `2017-01-31T15:00:00Z` 미만 |
| 읽는 partition | `2016-12-31` 이상, `2017-02-01` 미만 |

partition은 필요한 UTC 날짜를 넓게 포함하고 `DATE` 숫자 경계로 KST 월을 정확히 자른다.

## 4. 검증

- planner·기존 prefilter·registry 관련 테스트: 20 passed, 9 subtests passed
- Spark/Java 의존 테스트 4개 제외 전체 회귀: 93 passed, 9 subtests passed
- 2017년 1월 plan-only smoke 생성 성공
- BigQuery 쿼리 제출, dry-run bytes, GCS bucket 쓰기, object hash: **아직 미실행**

## 5. 다음 실행 순서

1. 실제 사용할 GCS bucket과 US location 호환성을 확인한다.
2. 2017-01 `detail-select.sql`을 dry-run하여 processed/billed 예상치를 manifest 사본에 기록한다.
3. P0-2 sealed holdout과 P0-3 하루 전체 diff가 통과한 뒤에만 1월 canary export를 승인한다.
4. export 후 object 목록·크기·SHA-256과 BigQuery job ID를 별도 실행 manifest에 기록한다.
5. 1월 Gate 1이 통과하기 전에는 2~12월을 실행하지 않는다.

현재 도구는 plan 디렉터리 덮어쓰기를 거부한다. 재계획은 새 run ID 디렉터리를 사용해야 한다.
