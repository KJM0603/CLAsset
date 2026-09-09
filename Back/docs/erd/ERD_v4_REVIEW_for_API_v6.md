# ERD v4 냉정 검토 및 API v6 기준 수정안

작성일: 2026-09-09  
검토 기준: `CLAsset_API_명세서_v6.pdf`  
검토 대상: `class_erd_v4_수정버전.sql`, 기존 Fable 제안

## 1. 결론

Fable 제안은 **방향은 대체로 맞지만 그대로 확정하면 안 된다.** API v6에서 명확히 요구하는 이슈 버전 보존, 이슈 도메인, 누락 FK·UNIQUE, 학습 진도 단순화는 받아들인다. 그러나 다음은 수정해야 한다.

1. 이 문서는 현재 구현과 Flyway 이력을 잠시 제외한 **목표 ERD**만 정의한다. `V4/V5/V6` 번호와 기존 행 backfill은 실제 구현 검토 전 확정하지 않는다.
2. API v6 §10.2는 이슈 저장 구조와 Flyway 번호를 아직 미정으로 둔다. 따라서 이슈 테이블은 합리적인 설계 제안이지 API가 확정한 물리 스키마가 아니다.
3. 현재 데이터 전달 파일과 API v6 이슈 모델은 서로 불일치한다. 이 상태로는 제안한 importer를 구현할 수 없다. ERD보다 먼저 또는 동시에 전달 계약 v2를 확정해야 한다.
4. `Result.issueDataVersion`은 최초 고정 후 불변이라는 핵심 규칙을 애플리케이션 설명으로만 남기지 말고 DB trigger와 원자적 갱신으로 보호한다.
5. 비교 Portfolio가 원본과 같은 사용자 소유라는 규칙을 단순 FK 하나로는 보장하지 못한다. `(parent_portfolio_id, user_id)` 복합 FK로 막는다.
6. API에 없는 학습 완료 상태와 결과 자산비중의 `return_rate/final_value`는 목표 ERD에서 제거한다. 추후 API가 확정되면 추가한다.

목표 스키마 전체안은 같은 폴더의 `ERD_v5_API_v6_target.postgresql.sql`에 작성한다. 이 파일은 신규 DB 기준 설계안이며 곧바로 운영 Flyway에 넣는 migration 파일이 아니다.

---

## 2. Fable 제안 판정

| 제안 | 판정 | 수정 의견 |
| --- | --- | --- |
| 이슈 도메인 테이블 신설 | 수용 | API 7.5·9.3·9.5에 필요. 단, 물리 구조는 API §10.2상 아직 제안 단계임을 표시한다. |
| Result에 데이터·정책 버전 보존 | 수용 | 금융·계산 버전은 문자열, 이슈 버전은 버전 테이블 FK로 둔다. 최초 고정 이후 변경 금지 trigger를 추가한다. |
| `current_content_id`, `learning_progress_detail` 제거 | 수용 | 현재 API는 Bundle 단위 마지막 위치만 저장한다. |
| `learning_progress.status`, `completed_at` 유지 | 기각 | 현재 API에 상태 변경 계약이 없다. 미래 기능을 미리 물리 스키마에 고정하지 않는다. |
| 미시작 상태를 `(chapter=1, bundle=NULL)` 행으로 저장 | 수정 | 진도 행이 없으면 GET에서 `{chapterId:1,bundleId:null}`을 반환한다. 저장된 행은 PUT 계약대로 두 값 모두 필수로 한다. |
| FK·UNIQUE·CHECK 보강 | 수용 | 누락된 요청 기간 CHECK, 저장 시 `saved_at`, 비교 Portfolio 동일 소유자 보장까지 추가한다. |
| `stock_asset.name VARCHAR(100)` | 수정 | 100도 API 근거가 없는 임의 제한이다. 표시명은 `TEXT`, code도 예시 길이로 고정하지 않고 `TEXT`로 둔다. |
| 모든 `DATETIME`을 `TIMESTAMPTZ`로 변경 | 수용 | 실제 시각 필드에 적용한다. 분석·평가·사건 날짜는 계속 `DATE`다. |
| `score NUMERIC(6,4)` | 수정 | API가 범위·정밀도를 정하지 않았다. 목표안은 넉넉한 `NUMERIC(20,10)`을 사용하되 전달 계약에서 범위를 확정해야 한다. |
| `story_key` 저장 | 기각 | API v6와 현재 공개 전달 파일 모두에 없는 내부 파이프라인 값이다. 서비스 ERD에 넣을 근거가 없다. |
| `issue_dataset_version.status`에 `FAILED` 포함 | 기각 | 실패 적재는 전체 rollback하고 별도 attempt 이력에 남긴다는 계약과 충돌한다. 버전 테이블에는 `IMPORTED/ACTIVE/SUPERSEDED`만 둔다. |
| attempt에 단계별 상태를 영구 상태처럼 저장 | 수정 | 시도 결과는 `SUCCEEDED/FAILED`와 별도 `outcome_code`로 기록한다. 형식 오류로 버전을 읽지 못한 실패도 남기도록 kind/version은 nullable로 둔다. |
| JSONB 배열 + 출처 정규화 | 조건부 수용 | API 조회 패턴에는 적합하다. 다만 현재 전달 파일의 fact-source 연결을 유지하려면 전달 계약을 API 형태로 바꾸거나 원본 보존 정책을 별도 결정해야 한다. |
| `result_asset_ratio.return_rate`, `final_value` 유지 | 기각 | API의 `endAssetRatios[]`에는 `type`, `ratio`만 있다. 근거 없는 컬럼은 제거한다. |
| `V4/V5/V6` migration 번호 확정 | 보류 | 사용자의 요청대로 현재 구현은 이번 판단에서 제외한다. 실제 migration 목록과 데이터 상태를 본 뒤 번호·backfill·배포 순서를 정한다. |

---

## 3. API v6로부터 직접 도출되는 목표 모델

### 3.1 Auth

- `users.email`은 중복 가입 오류를 안정적으로 만들 수 있도록 UNIQUE여야 한다.
- 이메일 대소문자·공백 정규화 정책은 API에 없다. 애플리케이션 정책 확정 전 DB가 임의로 case-insensitive 의미를 만들지는 않는다.

### 3.2 Portfolio와 비교 전략

- 실행 요청 하나가 원본 `portfolio` 하나를 만들고, 성공 시 `result` 하나와 1:1로 연결된다.
- ETF·단일종목은 실행 당시 `code`, `name`, `amount`를 snapshot으로 보존한다.
- 채권·금·현금은 Portfolio의 금액 컬럼으로 보존한다.
- `is_saved`는 row 존재 여부가 아니라 보관함 노출 상태다. 저장할 때만 title과 saved_at이 필수다. 삭제 API는 row를 삭제하지 않는다.
- 비교 전략은 별도 자식 Portfolio + Result다. `parent_portfolio_id`와 `comparison_type`은 둘 다 NULL이거나 둘 다 값이어야 한다.
- 비교 자식의 `user_id`는 부모와 반드시 같아야 한다. 복합 FK로 보장한다.
- API §10.2에서 `SAVED` 비교 전략의 연결·보관 방식은 미정이다. 현재 ERD는 타입 값만 허용하고 생성 정책은 확정하지 않는다.
- Portfolio 금액 합계와 `stock_asset` 합계의 일치는 여러 행을 보는 규칙이라 일반 CHECK로 강제할 수 없다. backtest 생성 transaction에서 검증한다.

### 3.3 Result

- `portfolio_id` UNIQUE로 성공 실행당 결과 1건을 보장한다.
- `financial_data_version`, `calculation_policy_version`은 Result 생성 시 NOT NULL이다.
- `issue_dataset_version_id`는 생성 시 활성 버전이 없을 수 있어 NULL을 허용한다.
- 이슈 버전이 한 번 채워지면 NULL 복귀나 다른 버전 변경을 금지한다.
- 최초 이슈 조회에서 다음 순서를 한 transaction으로 실행한다.

```sql
SELECT id
FROM issue_dataset_version
WHERE dataset_kind = 'ECONOMIC_ISSUES' AND status = 'ACTIVE'
FOR SHARE;

UPDATE result
SET issue_dataset_version_id = :active_version_id,
    issue_version_pinned_at = now()
WHERE id = :result_id
  AND issue_dataset_version_id IS NULL;

-- UPDATE 결과가 0행이면 다른 요청이 먼저 고정했으므로 현재 Result를 다시 읽는다.
```

- 그래프 시계열은 `(result_id, valuation_date)` PK로 날짜 중복을 막고 부모별 조회를 지원한다.
- `result_asset_ratio`에는 API가 반환하는 종료 비중만 둔다.

### 3.4 Learning

- DB는 마지막 `chapter_id + bundle_id`만 저장한다.
- 미시작 사용자는 진도 row가 없다. GET 서비스가 기본 응답 `{chapterId: 1, bundleId: null}`을 만든다.
- PUT은 둘 다 필수이므로 저장된 row의 두 컬럼은 NOT NULL이다.
- Bundle이 Chapter에 속하는지는 콘텐츠가 JSON 파일에 있으므로 DB FK가 아니라 애플리케이션이 검증한다.
- Item/page 상태, 정답, 수료 상태는 현재 API에 없으므로 저장하지 않는다.

### 3.5 Issue

- 이슈 PK는 `(dataset_version_id, issue_id)`다. 상세 API도 버전과 ID를 함께 사용한다.
- 한 종류의 활성 버전은 한 시점에 하나이며 PostgreSQL partial UNIQUE index로 보호한다.
- 이전 버전은 Result가 참조하므로 삭제하지 않는다.
- 겹침 조회용 scalar(`event_start_date`, `event_end_date`, `score`, `issue_id`)는 컬럼으로 둔다.
- 필터·검색 계약이 없는 표시용 배열은 JSONB, 공개 출처는 별도 테이블로 둔다.
- `event_type`은 API가 향후 값 증가를 허용하므로 DB enum/CHECK로 닫지 않는다.
- 자산군은 API 확정값 `STOCK/BOND/GOLD/CASH`를 사용한다. 전달 파일의 `EQUITY`는 importer에서 `STOCK`으로 바꾼다.
- version row에는 검증된 manifest 원문 JSON과 체크섬을 보존해 importer 감사와 재수신 판정을 가능하게 한다.

---

## 4. ERD 확정 전 선결 블로커: 전달 계약과 API 불일치

현재 `AI/data-pipeline/classet_data/delivery-schema.json` 및 fixture와 API v6 7.5·9.3은 아래처럼 다르다. 이는 단순 컬럼명 차이가 아니라 변환 규칙 없이는 데이터를 만들 수 없는 계약 충돌이다.

| 항목 | 현재 전달 파일 | API v6 | 필요한 결정 |
| --- | --- | --- | --- |
| `eventType` | 없음 | 필수 | 전달 계약에 추가 |
| `eventScope` | 없음 | 필수 | 전달 계약에 추가하거나 날짜로 계산하는 공식 규칙 명시 |
| `score` | 없음 | 구간 매칭 2차 정렬에 필수 | 전달 계약에 추가하고 범위·정밀도 확정 |
| `confirmedFacts` | `{text, sourceIds}` 객체 배열 | 문자열 배열 | importer가 `text`만 projection할지, API를 객체로 바꿀지 결정 |
| `possibleImpactPaths` | `{text, relatedAssets[]}` | `{type, text}` | 다중 자산을 항목별로 분해하는 규칙 확정 또는 한쪽 계약 수정 |
| `verification` | `{method,status}` | `{extractorVersion,semanticReviewPassed}` | 단일 계약으로 통일 |
| `macroVariables` | fixture는 한국어 자유 문자열 | API는 코드 목록 | 생산 단계에서 API 코드로 변환·검증 |
| `sourceType` | 있음 | 응답에는 없음 | DB에 감사용으로 보존하되 API에서는 숨길지 결정 |

**권고:** API v6를 유지할 계획이면 전달 계약을 `classet-handoff.v2`로 올려 API 필수 scalar와 정확한 공개 payload 형태를 직접 전달하는 편이 가장 안전하다. importer에서 의미를 추론하거나 새 값을 만들어내게 하면 재현성과 버전 불변성이 깨진다.

---

## 5. DB에서 강제할 것과 서비스에서 검증할 것

| DB 제약 | 서비스 transaction/validation |
| --- | --- |
| 이메일 UNIQUE | 이메일 정규화 정책 |
| Result↔Portfolio 1:1 | 실패 실행 시 부분 row 처리 |
| 자식 Portfolio와 부모의 동일 user | 비교 전략 생성 정책, 부모가 원본(root)인지 확인 |
| 저장 Portfolio의 title/saved_at 존재 | title 길이·표시 정책 |
| 요청·실제·구간 날짜 순서 | 지원 기간·휴장일·데이터 완전성 |
| 모든 금액 음수 금지 | 전체 자산 금액 합계 = totalAmount |
| 비중 0~1 | 비중 합계와 반올림 오차 정책 |
| 이슈 버전 유일·활성 1개 | 반입 파일 인증·스키마·체크섬 검증 |
| Result의 고정 이슈 버전 불변 | 최초 고정의 transaction과 재조회 |
| 이슈/출처 FK, 사건 날짜 순서 | 구간당 최대 3건 및 정렬 공식 |

---

## 6. 적용 순서

이번 산출물은 구현 migration이 아니라 목표 ERD다. 다음 순서가 안전하다.

1. 팀 합의: API v6를 정본으로 확정하고 위 전달 계약 불일치를 해소한다.
2. 목표 ERD 승인: `ERD_v5_API_v6_target.postgresql.sql`의 테이블·제약·삭제 정책을 검토한다.
3. 그 다음 현재 PostgreSQL migration과 실제 데이터 상태를 조사한다.
4. 기존 행 backfill, lock 시간, 제약 검증 순서를 포함한 Flyway migration을 별도로 작성한다.
5. importer 활성화와 Result 이슈 버전 고정 동시성 테스트를 함께 수행한다.

현재 단계에서 migration 번호를 미리 확정하거나 ERDCloud용 MySQL 문법을 운영 DDL로 사용하는 것은 피한다.
