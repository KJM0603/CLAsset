# ERD v5 경제 이슈 데이터 최소 요구사항

이 문서는 ERD v5 전체 설계가 아니라 AI 데이터 전달과 경제 이슈 API를 위해 백엔드 DB가 보존해야 하는 최소 요구사항만 정의한다.

## 필요한 논리 엔터티

| 논리 엔터티 | 목적 |
| --- | --- |
| Dataset Version | 전달 묶음 버전, checksum, coverage, 활성 상태 보존 |
| Import Attempt | 실패 원인과 동일 버전 재시도 감사 |
| Economic Issue | 버전별 사건 정보와 매칭 score 보존 |
| Issue Source | 공개 출처와 게시 시각 보존 |

권장 이름은 `issue_dataset_version`, `issue_import_attempt`, `economic_issue`, `economic_issue_source`지만 물리 이름은 백엔드가 정한다.

## 필수 컬럼 집합

### Dataset Version

```text
id
dataset_kind
dataset_version
status
handoff_schema_version
issue_payload_schema_version
generated_at
coverage_start_date
coverage_end_date
coverage_complete
discovery_method
issue_count
manifest_sha256
issues_sha256
producer_policy_version
manifest_json
imported_at
activated_at
superseded_at
```

필수 제약:

- `(dataset_kind, dataset_version)` UNIQUE
- `dataset_kind`별 활성 버전 최대 1개
- 상태는 적재 완료·활성·대체됨을 구분
- handoff 스키마와 issue payload 스키마 버전을 각각 보존
- 생산 정책 버전을 보존해 같은 데이터가 어떤 추출·검증 규칙으로 만들어졌는지 추적
- 이전 버전은 Result 참조가 존재하므로 삭제 금지

### Economic Issue

```text
dataset_version_id
issue_id
title
event_type
event_start_date
event_end_date
event_scope
score
publication_status
confirmed_facts
macro_variables
affected_industries
related_assets
possible_impact_paths
uncertainties
extractor_version
semantic_review_passed
verification_method
```

필수 제약:

- PK는 `(dataset_version_id, issue_id)`
- `event_end_date >= event_start_date`
- score 정밀도는 최소한 전달값의 0~1 범위를 손실 없이 보존
- 구간 매칭 조회를 위해 version과 사건 기간 기준 인덱스 필요
- `confirmed_facts`의 source IDs를 제거하지 않음
- `macro_variables`는 API 명세의 코드 추가를 수용할 수 있어야 하며 DB의 고정 ENUM으로 별도 봉인하지 않음
- `verification_method`와 게시·검수 상태를 보존하며 v2 운영 반입은 검수를 통과한 게시 이슈만 허용

### Issue Source

```text
dataset_version_id
issue_id
source_id
publisher
title
url
published_at
source_type
display_order
```

필수 제약:

- `(dataset_version_id, issue_id, source_id)` UNIQUE 또는 PK
- 존재하는 이슈만 참조
- `source_type`은 필수이며 `PRESS`, `OFFICIAL`, `RESEARCH`만 허용
- source 순서가 API 결과에 영향을 준다면 명시적으로 보존

### Import Attempt

```text
id
dataset_kind nullable
dataset_version nullable
attempt_status
outcome_code
manifest_sha256 nullable
started_at
completed_at
detail
```

manifest 파싱 전 실패도 기록할 수 있도록 kind와 version은 nullable이어야 한다. 실패 attempt는 이슈 적재 transaction rollback과 별도 transaction으로 남긴다.

## Result와의 최소 연결 계약

Result에는 논리적으로 다음 정보가 필요하다.

```text
issue_dataset_version_id nullable
issue_version_pinned_at nullable
```

규칙:

1. Result 생성 시 활성 이슈 버전이 있으면 즉시 고정한다.
2. 활성 버전이 없으면 NULL로 생성한다.
3. 최초 이슈 조회 시 활성 버전이 생겼다면 원자적으로 한 번만 고정한다.
4. 고정 후 NULL 복귀나 다른 버전으로의 변경을 금지한다.

이 연결 외의 Portfolio, Auth, Learning, 일반 Result 구조는 이 문서의 범위가 아니다.
