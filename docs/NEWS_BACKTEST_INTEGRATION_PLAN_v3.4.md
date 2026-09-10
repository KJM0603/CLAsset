# 뉴스 데이터 파이프라인·백테스트 엔진 연결 계획서 v3.4

- 작성일: 2026-09-10
- 상태: **v3.3 재검토 반영안 — 최종 승인 후보**
- 목표 동결일: 2026-09-19
- 기준 문서: 기능 명세서 최종(2026-09-02), API 명세서 v7, AI 데이터 전달 계약 v2, ERD v5 snapshot, `AI/docs/ISSUE_ERD_MINIMUM_REQUIREMENTS.md`

---

## 0. 결론

v3.2를 기준으로 삼되 **v3.3 패치를 그대로 최종 채택하지는 않는다.** 일정과 coverage 정합성 지적은 정확하지만 복구 SQL과 P0 컷라인은 안전 조건이 부족하다. v3.4의 판정은 다음과 같다.

| v3.3 제안 | 판정 | v3.4 반영 |
| --- | --- | --- |
| 9/11 계약 게이트·9/14 구현 게이트 분리 | 채택 | NOT_AVAILABLE 동결 판단은 9/14에만 수행 |
| 모든 이슈 기간을 coverage 안으로 제한 | 채택 | importer 불변식으로 추가하고 PARTIAL 조회 절단 제거 |
| `/api/meta` 확인 | 채택 | 실제 Spring endpoint가 없으므로 P0 동기화 목록에서 삭제 |
| 혼합 버전 수동 복구 | 수정 채택 | 쓰기 중지·특정 트리거만 비활성화·사전/사후 검증·감사를 포함 |
| 매칭 정책 버전의 INSERT 이후 불변 | 채택 | 이슈 버전 조건과 분리해 무조건 변경 금지 |
| migration 전 혼합 버전 검사 정정 | 수정 채택 | 관측 자료로 남기되 V6 방식 선택 게이트로 사용하지 않음 |
| 9.3 상세 API를 9/14에 함께 구현 | 채택 | 7.5와 같은 repository 경로에서 완성 |
| P0에서 9.3 백엔드 컷 가능 | 거절 | API v7 제공 조건을 깨므로 endpoint는 코어; 화면 상세 이동만 축소 가능 |
| 핵심 동시성 자동 테스트를 수동으로 대체 | 수정 채택 | 2-thread 1건은 유지하고 추가 조합만 P1로 이동 |
| coverage 예시를 지원 기간과 일치 | 거절 | 뉴스 coverage와 백테스트 지원 기간은 독립; 예시는 비계약 값으로 명시 |

v3.4의 핵심은 다음 한 문장이다.

> AI가 만든 버전형 뉴스 묶음을 Spring이 검증·저장하고, 원본 Portfolio와 그 비교 Portfolio 전체가 같은 뉴스 버전을 한 번만 고정한 뒤, 백테스트가 만든 각 주요 변동 구간에 날짜가 겹치는 뉴스를 사후 설명으로 붙인다.

뉴스는 수익률 계산 입력이 아니다. 화면에 표시되는 뉴스는 **“이 구간과 시기가 겹친 주요 사건”**이지, 수익률의 원인으로 판정된 사건이 아니다.

---

## 1. 저장소 대조로 확정된 현재 사실

### 1.1 백테스트 지원 기간 — 문서 3곳 `2015-03-01` 동기화

제품 지원 기간은 **`2015-03-01 ~ 2026-07-31`로 확정됐다.** 더 이상 선택하거나 재논의할 계약 항목이 아니다.

엔진·테스트·백필·엔진 계약 문서는 커밋 `d6097cc`에서 이 값으로 통일됐다. 이 문서를 작성한 현재 Spark 작업 브랜치에는 해당 커밋이 아직 병합되지 않아 과거 값이 보일 수 있으나, 이는 정책 충돌이 아니라 브랜치 동기화 문제다. 구현 브랜치는 `origin/dev`의 해당 변경을 병합한 뒤 작업한다.

P0에서 남은 일은 다음 세 계약 표면을 같은 값으로 동기화하는 것이다.

- 기능 명세서의 입력 가능 기간
- API 10.2의 지원 기간, 6.2의 검증 규칙과 오류 예시
- 프론트 날짜 선택기의 `min/max`와 안내 문구

지원 기간 후보를 다시 열지 않는다. 프론트가 별도 값을 정의하지 않고 위 계약을 그대로 사용한다.

엔진 README에는 `/api/meta` 아이디어가 있지만 현재 Spring controller와 API v7에는 endpoint가 없다. 이번 P0에 새 endpoint를 만들지 않으며, 프론트는 확정된 API 명세와 설정값을 따른다. 추후 실제 endpoint를 만들 때 별도 API 계약으로 문서화한다.

뉴스 coverage는 이 결정과 별개다. 백테스트 지원 기간과 뉴스 데이터셋의 coverage 기간은 서로 다를 수 있다.

### 1.2 AI 전달 자산 코드

AI handoff v2가 허용하는 코드는 아래 네 개뿐이다.

```text
EQUITY, BOND, GOLD, CASH
```

Spring importer가 `EQUITY`를 DB/API의 `STOCK`으로 변환한다. AI 파일의 `STOCK` 또는 그 밖의 코드는 입력 오류로 거절한다.

### 1.3 ERD v5 target의 기존 설계와 본 계획의 신규 제안

ERD v5 snapshot과 `AI/docs/ISSUE_ERD_MINIMUM_REQUIREMENTS.md`를 함께 대조한다. snapshot은 다음 물리 구현 방식까지 이미 target으로 명시한다.

| ERD v5 target에 이미 있는 설계 | 근거 |
| --- | --- |
| `issue_dataset_version.coverage_start_date`, `coverage_end_date`, `coverage_complete` | snapshot 컬럼 |
| 데이터셋 종류별 `ACTIVE` 최대 1개 | `dataset_kind` 주석에 `WHERE status='ACTIVE'` 부분 유니크 인덱스 명시 |
| `result.issue_dataset_version_id`, `issue_version_pinned_at` | Result FK 관계와 컬럼 |
| 한 번 고정된 Result의 버전 변경 금지 | FK·고정시각 주석에 불변 trigger 명시 |

| 본 계획의 신규 제안 | 구현 방식 |
| --- | --- |
| `result.matching_policy_version` | V6에서 추가하고 기존 행은 `DATE_OVERLAP_V1`로 backfill |
| `economic_issue.event_start_date_basis`, `event_end_date_basis` | P1에서 schema·생성기·validator·DB와 함께 추가 |

단, snapshot은 **목표 ERD**이지 실행 DB에 적용된 migration이 아니다. 현재 실제 DB는 Flyway V1~V5뿐이며 이슈 테이블·부분 유니크 인덱스·불변 trigger가 없다. 따라서 부분 유니크 인덱스와 trigger는 설계 신규 제안이 아니라, 기존 ERD target을 V6에서 처음 구현하는 항목이다.

### 1.4 금융 데이터 기준

코드와 migration은 이미 현금 수익률 기준을 CD91에서 한국은행 ECOS 콜금리 `817Y002 / 010101000`으로 변경했다. `financial_data_version` 개념도 Result와 데이터 버전 양쪽에 존재한다.

남은 일은 “코드를 콜금리로 바꾸기”가 아니라, 실행 환경 DB에 유효한 콜금리 묶음과 `financial_data_version`이 실제로 적재됐는지 확인하는 것이다.

### 1.5 현재 구현의 빈칸

target ERD와 API 명세에는 뉴스 구조가 있지만, Spring migration·entity·repository·service·controller 구현은 아직 없다. 따라서 문서 완료와 기능 완료를 혼동하면 안 된다.

---

## 2. 최종 범위와 컷라인

### 2.1 9월 19일 동결 전 P0

- 확정 지원 기간을 기능 명세·API·프론트 3곳에 동기화하고 엔진 변경 커밋을 작업 브랜치에 반영
- handoff v2 `manifest.json`, `manifest.sha256`, `issues.json` 검증
- 뉴스 버전·이슈·출처·분류 JSONB 필드의 원자적 반입
- 활성 뉴스 버전 단일성 보장
- 원본 및 비교 Result의 동일 데이터·매칭 정책 버전 고정
- `GET /api/result/issues?portfolioId=` 구현
- `GET /api/issues/{issueId}?issueDataVersion=` 구현
- 구간별 coverage 상태와 최대 3건 날짜 겹침 매칭
- `NOT_AVAILABLE` 및 빈 목록 화면 처리
- fixture 기반 수직 통합 테스트
- 실제 첫 handoff가 오면 교체할 수 있는 실행 절차와 runbook
- 9월 11일 계약 게이트·9월 14일 구현 게이트와 API 10.3 동기화

### 2.2 P1 — P0 이후 또는 시간이 남을 때

- 운영 지표와 관리자용 조회
- 실데이터 전체 회귀·성능 테스트 확대
- 부분 coverage 안내 문구의 화면 고도화
- `eventDateBasis` schema·생성기·validator·DB 보존
- source batch 조회의 query-count/N+1 성능 검증

### 2.3 P2 — 동결 후

- 스케줄 반입과 자동 활성화
- 관리자 UI
- 별도 `backtest_run` 도메인 도입
- 기존 `result.issue_data_version` 문자열 컬럼 contract migration
- 저장된 매칭 결과 또는 복수 매칭 정책 지원
- 의미 기반 검색·벡터 검색·원인 분석

P0가 늦어지면 관리자 기능과 화면 고도화를 먼저 미룬다. API v7에 이미 합의된 7.5 구간 매칭과 9.3 상세 조회는 함께 유지한다.

---

## 3. 전체 연결 구조

```text
AI 뉴스 수집·정제
    ↓ handoff v2 파일
Spring 일회성 importer
    ↓ 검증 성공 시 한 트랜잭션 저장
Issue Dataset Version + Economic Issue(JSONB 분류 필드) + Source
    ↓ 운영자가 검증된 버전을 ACTIVE로 전환
원본 Portfolio를 기준으로 뉴스 버전 1회 고정
    ↓
Result의 주요 변동 구간 0~3개
    ↓ 날짜 겹침 + 고정 정렬
구간별 주요 이슈 최대 3건
    ↓
GET /api/result/issues
    ↓
프론트 결과 화면의 “같은 시기에 있었던 주요 뉴스” 영역
```

수익률, MDD, 비교 포트폴리오 계산은 기존 금융 시계열만 사용한다. 뉴스 장애가 백테스트 계산 성공 여부를 바꾸면 안 된다.

---

## 4. 계약 수정안 — API v7.1의 최소 추가

기존 endpoint와 응답 구조를 유지하면서 coverage 표현만 additive하게 보강한다. AI 후속 계획과 이름이 갈라진 상태를 구현 전에 다음으로 통일한다.

| 의미 | 확정 이름과 값 |
| --- | --- |
| 응답 전체 데이터 가용 여부 | top-level `dataStatus`: `AVAILABLE`, `NOT_AVAILABLE` |
| 구간별 날짜 coverage | `intervals[].coverageStatus`: `COVERED`, `PARTIAL`, `OUT_OF_RANGE`; 데이터셋이 없으면 `null` |
| Result에 고정하는 정책 버전 | `matchingPolicyVersion`: P0 `DATE_OVERLAP_V1`, 후속 귀인 정책 `ATTRIBUTION_V1` |
| 정책 계열 표시 | top-level `matchMode`: P0 `DATE_OVERLAP`, 후속 귀인 정책 `ATTRIBUTION` |

`rankingPolicyVersion`은 별도 중복 필드로 추가하지 않는다. 정책 구현 선택은 하나의 `matchingPolicyVersion`으로 재현한다. `attributionMode`가 후속 귀인 결과의 `SINGLE_DOMINANT`·`MULTIPLE_PLAUSIBLE`·`UNEXPLAINED`를 표현해야 한다면 그때 구간 레벨 산출값으로 추가하며, 정책 버전 필드로 사용하지 않는다.

### 4.1 top-level coverage

```json
"coverage": {
  "startDate": "2016-01-01",
  "endDate": "2025-12-31",
  "complete": false,
  "note": "이 데이터셋은 기간 내 모든 경제 이슈를 보장하지 않습니다."
}
```

활성 또는 고정된 데이터셋이 없으면 `startDate`와 `endDate`는 `null`이다.

위 날짜는 첫 카탈로그를 설명하기 위한 예시이며 백테스트 지원 기간 계약이 아니다. 실제 응답은 고정된 manifest의 coverage를 그대로 반환한다.

### 4.2 구간별 coverageStatus

각 `intervals[]`에 아래 필드를 추가한다.

| 값 | 의미 | 조회 동작 | 화면 문구 예시 |
| --- | --- | --- | --- |
| `COVERED` | 구간 전체가 coverage 날짜 안 | 구간 전체 조회 | “이 기간에 데이터셋과 겹친 주요 이슈” |
| `PARTIAL` | 구간 일부만 coverage 날짜와 겹침 | 구간 전체로 조회; 이슈 기간은 반입 시 coverage 내부임을 보장 | “일부 기간의 뉴스만 제공됨” |
| `OUT_OF_RANGE` | 날짜가 전혀 겹치지 않음 | 조회하지 않음 | “뉴스 제공 범위 밖” |

`coverageStatus`는 **날짜 범위의 포함 상태**만 뜻한다. `coverage.complete=false`이면 `COVERED`여도 모든 사건이 수록됐다는 뜻이 아니다.

### 4.3 응답 예시

```json
{
  "portfolioId": 1,
  "resultId": 1,
  "issueDataVersion": "issues-2026.09.17-1",
  "dataStatus": "AVAILABLE",
  "matchMode": "DATE_OVERLAP",
  "matchingPolicyVersion": "DATE_OVERLAP_V1",
  "maxIssuesPerInterval": 3,
  "coverage": {
    "startDate": "2016-01-01",
    "endDate": "2025-12-31",
    "complete": false,
    "note": "이 데이터셋은 기간 내 모든 경제 이슈를 보장하지 않습니다."
  },
  "intervals": [
    {
      "intervalId": 10,
      "types": ["MDD"],
      "startDate": "2020-02-19",
      "endDate": "2020-03-23",
      "coverageStatus": "COVERED",
      "issues": []
    }
  ]
}
```

### 4.4 빈 배열의 정확한 의미

- `COVERED` + `issues: []`: “이 데이터셋에서 해당 기간과 겹치는 게시 이슈를 찾지 못함”
- `PARTIAL` + `issues: []`: “제공 가능한 일부 날짜에서 겹치는 게시 이슈를 찾지 못함”
- `OUT_OF_RANGE`: “뉴스 제공 날짜 범위 밖”
- `dataStatus: NOT_AVAILABLE` + `coverageStatus: null`: “뉴스 데이터 준비 중”

`coverage.complete=false`인 상황에서 “이 기간에는 경제 사건이 없었다”라고 단정하면 안 된다.

### 4.5 호환성

`coverage.startDate`, `coverage.endDate`, `intervals[].coverageStatus`, `matchingPolicyVersion`은 추가 필드이므로 기존 endpoint를 깨지 않는다. 기존 `matchMode: DATE_OVERLAP` 값도 유지한다.

프론트 분기의 정본은 top-level `dataStatus`다.

- `dataStatus: NOT_AVAILABLE`: 영역 전체를 준비 중으로 표시하고 모든 interval의 `coverageStatus`는 `null`이다.
- `dataStatus: AVAILABLE`: 각 interval의 `COVERED`, `PARTIAL`, `OUT_OF_RANGE`를 해석한다.

`PARTIAL_COVERAGE`를 top-level `dataStatus`에 추가하지 않는다. 일부 coverage는 구간 속성이므로 구간 레벨에서만 표현한다. API 문서와 mock은 같은 날 확정한다.

### 4.6 기존 상세 API 9.3

`GET /api/issues/{issueId}?issueDataVersion=`은 이미 API v7에 합의됐으므로 P0에서 구현한다. 결과 카드에서 진입할 때 `issueDataVersion`을 반드시 전달하고, 지정 버전의 `PUBLISHED` 이슈 한 건만 반환한다.

- 버전이 없음: `ISSUE_DATA_VERSION_NOT_FOUND`
- 버전은 있으나 게시 이슈가 없음: `ISSUE_NOT_FOUND`

구간 문맥인 `rank`, `overlapDays`는 상세 응답에 포함하지 않는다.

---

## 5. 실행 묶음의 뉴스 버전 고정

### 5.1 해결해야 하는 문제

원본 Result와 비교 Result가 각각 최초 조회 시 활성 버전을 읽으면 다음 경합이 생긴다.

```text
원본 조회 → 버전 A 고정
운영자 활성화 → 버전 B 활성
비교 조회 → 버전 B 고정
```

같은 백테스트 화면 안에서 서로 다른 뉴스판을 보게 되므로 허용할 수 없다.

### 5.2 v3의 고정 단위

MVP에서는 새 `backtest_run` 테이블을 만들지 않는다. 현재 Portfolio 관계를 그대로 사용한다.

- 원본 Portfolio: `parent_portfolio_id IS NULL`
- 비교 Portfolio: `parent_portfolio_id = 원본 Portfolio ID`
- 실행 묶음 키: 원본 Portfolio ID

즉, 원본 하나와 그 비교 포트폴리오들을 한 봉투로 취급한다.

### 5.3 최초 조회 트랜잭션

`GET /api/result/issues`는 빠른 경로와 고정 경로를 나눈다.

빠른 경로:

1. 요청 Portfolio가 원본인지 비교인지 확인해 원본 Portfolio ID를 구한다.
2. 잠금 없이 원본 및 모든 비교 Portfolio의 Result를 읽는다.
3. 가족 Result가 모두 같은 비-null 이슈 버전 문자열·FK와 매칭 정책 버전을 가지며 문자열이 FK 대상의 `dataset_version`과 일치하면 바로 조회한다.

고정 경로:

1. 하나라도 이슈 버전이 null이거나 가족 값이 섞여 있으면 원본 Portfolio 행을 `FOR UPDATE`로 잠근다.
2. 잠금 획득 후 가족 Result를 다시 읽는다. 첫 조회 결과만 믿지 않는다.
3. 같은 비-null 버전 하나와 null만 있으면 모든 null Result에 기존 버전의 문자열·FK·고정시각을 함께 고정한다.
4. 모두 null이면 현재 `ACTIVE` 이슈 버전을 한 번만 읽어 전체 Result에 버전 문자열·FK·고정시각을 함께 고정한다.
5. 활성 버전도 없으면 DB를 바꾸지 않고 `NOT_AVAILABLE`을 반환한다.
6. 요청한 Result는 확정된 FK와 Result에 저장된 매칭 정책 버전으로만 조회하고, API의 `issueDataVersion`에는 함께 저장한 문자열을 반환한다.

잠금 후에도 서로 다른 비-null 데이터 버전 또는 정책 버전이 남거나 문자열과 FK 대상 버전이 다르면 정합성 사고다. ERROR 로그와 지표를 남기고 요청을 `500`으로 종료한다. 요청 Result 한 건의 버전으로 정상 응답하면 원본·비교 화면이 서로 다른 사실을 보여도 성공처럼 보이므로 허용하지 않는다. API의 공통 `500` 계약으로 처리하되 내부 오류 코드는 `RESULT_ISSUE_VERSION_CONFLICT`로 구분한다.

현재 코드는 `SAVED`를 시스템 비교 자식으로 만들지 않으며 `Portfolio.comparison()`도 이를 거절한다. 따라서 미확정 SAVED 정책은 혼합 버전을 정상 허용할 근거가 아니다. 향후 SAVED를 가족에 포함하려면 생성 시 root 잠금과 버전 상속 계약을 먼저 확정한다.

비교 Result를 나중에 추가하는 코드도 원본 Portfolio를 먼저 잠그고, 원본 Result의 고정 버전이 있으면 그대로 상속해야 한다.

### 5.4 DB 방어선

- V6는 **expand-only migration**이다. 이슈 테이블과 `result.issue_dataset_version_id`, `issue_version_pinned_at`, `matching_policy_version`을 추가하되 기존 `result.issue_data_version` 문자열은 삭제·이름 변경하지 않는다.
- `matching_policy_version VARCHAR(40) NOT NULL DEFAULT 'DATE_OVERLAP_V1'`을 추가하고 기존 Result도 같은 값으로 backfill한다.
- 서비스의 최초 고정 update는 `issue_dataset_version_id IS NULL` 조건을 사용하며 `issue_data_version`, `issue_dataset_version_id`, `issue_version_pinned_at`을 한 트랜잭션에서 함께 쓴다.
- V6에서 `trg_result_issue_version_immutable`을 **신설**한다. 고정 후 버전 문자열·FK·고정시각의 변경 또는 NULL 복귀를 막고, 문자열과 FK 대상의 `dataset_version` 일치도 검사한다. `matching_policy_version`은 INSERT 이후 어떤 UPDATE에서도 변경할 수 없게 한다.
- 데이터셋 종류별 `ACTIVE` 최대 1개를 강제하는 부분 유니크 인덱스도 V6에서 신설한다.
- FK로 존재하는 데이터셋 버전만 새로 고정한다.
- 고정된 버전은 `SUPERSEDED`가 되어도 삭제하지 않는다.
- 기존 문자열만 가진 Result는 대응하는 데이터셋 버전 반입 후 idempotent backfill로 FK와 고정시각을 채운다. 대응 버전이 없거나 가족 문자열이 섞였으면 최신 `ACTIVE`로 덮지 않고 fail closed한다.
- 문자열 컬럼 제거와 전체 read path의 FK 전환은 P2 contract migration으로 분리한다.

서비스 조건문은 정상 흐름을 만들고, DB 트리거는 실수와 우회 변경을 막는다. 둘은 중복이 아니라 역할이 다르다.

### 5.5 혼합 버전 운영 복구 runbook

fail closed에는 수동 복구 절차가 반드시 있어야 한다. 다만 일반 애플리케이션 계정이 트리거를 끄거나 고정값을 고칠 권한을 가지면 안 된다.

P0에서는 다음 복구 절차를 실행 가능한 runbook으로 문서화한다. 도달 불가능 상태를 staging에 인위적으로 만드는 복구 리허설은 동결 차단 조건이 아니며 P2 장애 복구 훈련에서 수행한다.

1. 알림의 root Portfolio ID로 원본·비교 Result, 현재 데이터 버전·정책 버전, FK 대상 존재 여부를 조회해 증거를 저장한다.
2. 원본 Result의 데이터 버전과 정책 버전이 모두 유효할 때만 이를 복구 정본으로 선택한다. 원본이 null이거나 FK 대상이 없으면 추측해서 고치지 않고 중단한다.
3. 짧은 유지보수 창을 열어 애플리케이션 쓰기를 중지한다.
4. DB owner 또는 전용 운영 역할로 한 트랜잭션을 시작한다.
5. `result` 쓰기 잠금을 획득하고 **V6에서 신설한 해당 불변 트리거 하나만** 비활성화한다. `ALL` 또는 FK 관련 trigger는 건드리지 않는다.
6. 가족 전체의 `issue_data_version`, `issue_dataset_version_id`, `issue_version_pinned_at`, `matching_policy_version`을 원본 Result 값으로 통일한다.
7. 같은 트랜잭션에서 행 수·FK·가족 단일성을 다시 검사하고 트리거를 즉시 활성화한다.
8. 검증이 모두 성공해야 commit한다. 실패하면 rollback하며 서비스 재개 전에 트리거 활성 상태를 별도로 확인한다.
9. 변경 전후 값, 실행자, 사유, incident ID를 운영 감사 로그에 남긴다. 뉴스 반입 실패가 아니므로 `issue_import_attempt`에 억지로 기록하지 않는다.

PostgreSQL의 특정 trigger 비활성화는 테이블 정의 변경이며 쓰기 잠금을 수반한다. 따라서 정상 API 경로가 아니라 승인된 유지보수 절차로만 사용한다. 자동 복구 API는 만들지 않는다.

### 5.6 장기 확장 조건

다음 중 하나가 생기면 P2에서 `backtest_run` 도입을 다시 검토한다.

- 하나의 원본 Portfolio가 여러 번 실행될 수 있음
- 한 실행 안에 Portfolio 외의 독립 산출물이 추가됨
- 실행 자체의 상태·소유자·재시도 이력이 필요함

현재는 Portfolio당 Result가 하나라는 제약 때문에 원본 Portfolio ID가 충분한 실행 묶음 키다.

---

## 6. AI handoff 계약

### 6.1 전달 구조

```text
<handoff-root>/<datasetVersion>/
├─ manifest.json
├─ manifest.sha256
└─ issues.json
```

현재 API v7 9.5, `HANDOFF_CONTRACT.md`, 생성·검증 코드 모두 **정확히 세 파일**을 정본으로 사용한다. `manifest.sha256`은 `manifest.json` 원본 바이트의 SHA-256이고, manifest의 `files[]`는 `issues.json`의 크기와 SHA-256을 가진다. 둘 다 일치해야 반입한다.

### 6.2 coverage 필드

현재 manifest schema의 구조를 그대로 사용한다.

```json
"coverage": {
  "startDate": "2016-01-01",
  "endDate": "2025-12-31",
  "complete": false,
  "discoveryMethod": "GDELT"
}
```

`coverageStart` 같은 평면 필드를 새로 만들지 않는다.

### 6.3 자산 코드 변환

| AI 입력 | DB/API 저장 |
| --- | --- |
| `EQUITY` | `STOCK` |
| `BOND` | `BOND` |
| `GOLD` | `GOLD` |
| `CASH` | `CASH` |

AI 입력에 `STOCK` 또는 미등록 코드가 있으면 묵시적으로 고치지 않고 반입 전체를 실패시킨다.

### 6.4 날짜·시간 기준

- API의 `eventStartDate`, `eventEndDate`는 `Asia/Seoul` 달력일이며 양끝을 포함한다.
- 출처가 사건 발생일·발효일을 명시하면 그 사실 날짜를 보존한다.
- 출처에 timestamp만 있고 별도의 사건일이 없을 때만 그 시각을 KST로 바꾸어 달력일을 정한다.
- `publishedAt`은 원문 메타데이터의 ISO-8601 timestamp로 유지한다.
- 게시시각을 이미 알려진 사건 발생일 대신 사용하지 않는다.

예를 들어 미국에서 늦은 오후에 게시된 기사는 KST로 다음 날일 수 있지만, 기사 안에 “8월 5일 발표”라고 명시돼 있으면 사건일은 그 명시된 날짜를 따른다.

### 6.5 사건일 산출 근거 — P1

`eventDateBasis`의 schema·생성기·validator·DB 반영은 P1로 확정한다. 구현할 때 handoff의 `verification`에 아래 필드를 추가하고 DB에 보존하되 공개 API에는 노출하지 않는다.

```json
"eventDateBasis": {
  "start": "EXPLICIT",
  "end": "SAME_AS_START"
}
```

시작일 허용값은 `EXPLICIT`, `DERIVED_FROM_TIMESTAMP`이고 종료일에는 `SAME_AS_START`를 추가한다. 단일 문자열이면 시작일은 명시됐지만 종료일은 시작일을 복사한 경우를 표현하지 못하므로 start/end를 나눈다. 현재 issue schema는 `additionalProperties: false`이므로 문서만 먼저 추가해서는 안 되며 schema·fixture·생성기·validator·DB를 함께 바꿔야 한다.

P0에서는 schema를 변경하지 않는다. 대신 handoff마다 명시 사건일과 timestamp 파생일 표본을 수동 검수하고 그 증거를 bundle 외부 QA 기록으로 남긴다. bundle 자체는 정확히 세 파일이어야 한다.

---

## 7. 반입과 활성화

### 7.1 실행 형태

Spring Boot JAR의 일회성 non-web profile로 실행한다.

```text
java -jar app.jar \
  --spring.profiles.active=issue-import \
  --spring.main.web-application-type=none \
  --issue-import.path=<버전 디렉터리>
```

성공 시 exit code 0, 검증·DB 오류 시 non-zero로 종료한다. 일반 API 서버 기동 때 importer가 자동 실행되면 안 된다.

### 7.2 검증 순서

1. 전달 디렉터리가 정확히 세 파일인지 검증
2. `manifest.sha256`과 `manifest.json` 원본 바이트의 SHA-256 비교
3. manifest JSON Schema 검증
4. manifest `files[]`의 `issues.json` 크기·SHA-256 검증
5. issues JSON Schema 검증
6. dataset version 형식과 중복 여부 확인
7. coverage 날짜 순서 확인
8. 모든 이슈에 `coverage.startDate <= eventStartDate <= eventEndDate <= coverage.endDate`가 성립하는지 확인; 하나라도 위반하면 전체 실패
9. 이슈 날짜 순서·필수 필드·enum 확인
10. source URL·sourceId·중복 확인
11. `EQUITY → STOCK` 변환과 알 수 없는 코드 거절
12. 의미 검수 통과 상태 확인

모든 검증이 성공해야 하나의 DB 트랜잭션을 시작한다. 일부 행만 저장하는 성공은 허용하지 않는다.

### 7.3 재실행 정책

- 같은 dataset version + 같은 checksum: 성공으로 간주하는 idempotent no-op
- 같은 dataset version + 다른 checksum: 계약 위반으로 실패
- 새 version: `IMPORTED` 상태로 저장
- 실패: 기존 `ACTIVE` 버전에 영향 없음

실패 이력은 본 저장 트랜잭션과 분리해 남긴다. 본 트랜잭션 rollback 때문에 실패 감사 기록까지 사라지지 않게 한다.

### 7.4 활성화

활성화는 공개 관리자 API가 아니라 운영 명령으로 수행한다.

한 트랜잭션에서 다음을 수행한다.

1. 대상 버전이 `IMPORTED`이고 검증을 통과했는지 확인
2. 기존 `ACTIVE`를 `SUPERSEDED`로 변경
3. 대상을 `ACTIVE`로 변경
4. commit

V6에서 부분 유니크 인덱스 `WHERE status='ACTIVE'`를 신설해 최종 방어선으로 사용한다. 활성화 실패 시 기존 활성 버전이 그대로 보여야 한다.

---

## 8. 이슈 조회와 매칭

### 8.1 후보 조회

Result의 합쳐진 주요 변동 구간은 0~3개다. 각 구간과 coverage를 비교해 상태를 계산하되 후보 이슈는 원래 구간 날짜로 조회한다.

importer가 모든 이슈 기간을 coverage 안에 포함되도록 보장하므로 구간을 coverage 교집합으로 잘라도 결과는 변하지 않는다. 즉 `interval ∩ issue = interval ∩ coverage ∩ issue`다. 불필요한 절단 코드는 만들지 않고 `PARTIAL`은 정직한 라벨로만 사용한다.

권장 순서는 다음과 같다.

1. 하나의 SQL에서 최대 3개 날짜 조건을 `OR` 또는 `VALUES`로 묶어 후보를 한 번 조회
2. 후보 ID를 중복 제거
3. 별도 테이블인 출처를 batch fetch; 분류·영향 경로는 `economic_issue`의 JSONB 필드에서 읽음
4. 각 구간마다 `IssueMatcher` 적용

동결 일정상 복잡한 쿼리 구현이 위험하면 **구간별 최대 3회 bounded query**도 허용한다. 떨어져 있는 구간 사이의 큰 공백까지 최소~최대 날짜로 한꺼번에 읽는 방식은 피한다. source batch 조회의 query-count/N+1 성능 검증은 9월 16일 P1 성능 항목으로 두되, 구현 리뷰에서 명백한 이슈별 반복 조회가 보이면 수정한다.

### 8.2 매칭 정책 동결

P0의 정책 식별자는 `DATE_OVERLAP_V1`이다.

- 겹침: `issue.start <= interval.end && issue.end >= interval.start`
- 겹침 일수: 양끝을 포함한 달력일 수
- 정렬: 겹침 일수 내림차순 → score 내림차순 → issueId 오름차순
- 제한: 구간당 최대 3건
- 대상: 고정된 데이터셋 버전의 `PUBLISHED` 이슈만

과거 Result 재현성을 위해 `DATE_OVERLAP_V1`의 동작을 바꾸지 않는다. 순위 또는 필터 정책을 바꿀 때는 새 버전 이름과 새 구현을 추가하고, 이전 구현도 유지한다. 발표 후 귀인 랭커를 도입하면 같은 필드에 `ATTRIBUTION_V1`을 저장한다.

새 이슈 데이터셋 버전을 발행하는 것만으로 알고리즘 재현성이 해결되지는 않는다. P0에서는 기존 `matchMode: DATE_OVERLAP`을 유지하고 응답에 `matchingPolicyVersion`을 추가한다. 값은 상수가 아니라 `result.matching_policy_version`에서 읽는다. `rankingPolicyVersion`을 별도로 추가하지 않는다. 후속 정책을 만들 때도 기존 Result는 저장된 정책 구현을 사용하며, 구현 제거가 필요하면 먼저 매칭 결과 저장 방식으로 이관한다.

### 8.3 비인과 표현

허용:

- “이 구간과 날짜가 겹친 주요 경제 이슈”
- “같은 시기에 보도된 사건”
- “영향 가능 경로”

금지:

- “이 뉴스 때문에 하락했다”
- “AI가 하락 원인을 증명했다”
- “이 사건이 수익률을 발생시켰다”

---

## 9. V6 expand-only migration

V6의 방식은 환경별 Result 행 수와 관계없이 고정한다.

1. 이슈 데이터셋·이슈·출처·반입 이력 테이블을 신설한다.
2. `result.issue_dataset_version_id`, `issue_version_pinned_at`, `matching_policy_version`을 추가한다.
3. 기존 Result의 `matching_policy_version`을 `DATE_OVERLAP_V1`로 backfill한다.
4. 기존 `result.issue_data_version` 문자열은 유지하고 신규 고정부터 문자열·FK·고정시각을 원자적으로 기록한다.
5. 부분 유니크 인덱스와 불변 trigger를 신설한다.

기존 행 수와 null/non-null 분포는 배포 전 관측 자료로 기록할 수 있지만 migration 방식의 선택 게이트로 쓰지 않는다. 문자열 제거, read path 완전 전환, 최종 NOT NULL/CHECK 강화는 실제 전환 증거를 확보한 뒤 P2 contract migration에서 수행한다.

---

## 10. 담당 파트별 작업

### 10.1 AI·데이터 파이프라인 담당

- handoff v2의 3파일 묶음으로 첫 실데이터 생성
- event date와 published timestamp를 구분
- 명시 사건일·timestamp 파생일 표본을 수동 검수하고 QA 기록으로 보존
- coverage 기간과 `complete`의 근거 기록
- 자산 코드는 `EQUITY/BOND/GOLD/CASH`만 출력
- checksum과 공개 출처 포함
- 9월 15일 fixture, 9월 17일 실제 후보 묶음 전달

완료 증거: schema 검증 통과 로그, manifest와 issues 체크섬, 샘플 이슈의 출처 검수표.

### 10.2 백엔드·DB 담당

- target ERD를 Flyway로 구현
- Result의 `matching_policy_version`과 불변 제약 구현
- importer와 activation command 구현
- 원본 Portfolio 단위 버전 고정의 빠른/고정 경로 구현
- coverage 판정, 구간 이슈 API, 상세 이슈 API 구현
- source batch 조회 구현; query-count/N+1 성능 검증은 P1에서 수행
- 불변 트리거와 ACTIVE 부분 유니크 인덱스 신설
- 콜금리 및 금융 데이터 버전의 실제 적재 확인

완료 증거: migration 테스트, importer 재실행 테스트, 동시성 테스트, API 통합 테스트.

### 10.3 엔진 담당

- `IssueMatcher`의 `DATE_OVERLAP_V1` 행동을 테스트로 동결
- interval cardinality 0~3 및 현재 비교 결과 2~3 계약 확인
- 뉴스 객체가 수익률 계산 입력 경로에 들어가지 않는지 확인
- 경계일 포함, 동률 정렬, 최대 3건 테스트 제공

완료 증거: 순수 단위 테스트와 기존 수익률 회귀 테스트 통과.

### 10.4 프론트엔드 담당

- API mock으로 세 coverage 상태와 `NOT_AVAILABLE` 화면 구현
- `NOT_AVAILABLE`, 빈 결과, 부분 범위, 범위 밖을 서로 다르게 표시
- 비인과 문구 사용
- source 링크와 coverage 안내 표시
- 상세 화면은 9.3 API에 `issueDataVersion`을 반드시 전달

완료 증거: 세 coverage 상태와 데이터 없음 화면 캡처, 원본/비교 전환 시 같은 issueDataVersion 확인.

### 10.5 QA·기획 담당

- 문구가 원인을 단정하지 않는지 검수
- 실제 사건일·게시시각·KST 경계 사례 검수
- P0 합격 기준과 컷라인 운영
- 첫 실데이터 묶음이 늦으면 fixture 수직 통합과 준비 중 화면으로 동결 여부 결정

---

## 11. 9월 19일 동결 일정

세 트랙을 병렬로 진행한다.

| 날짜 | 트랙 A — 백엔드/엔진 | 트랙 B — 뉴스 반입 | 트랙 C — API/화면/QA | 공동 게이트 |
| --- | --- | --- | --- | --- |
| 9/10 | root Portfolio 고정 방식·V6 expand 검토 | 3파일·날짜·자산 코드 확인 | API v7.1 additive delta와 mock 확정 | 계약 충돌 목록 동결 |
| 9/11 12:00 | 확정 지원 기간 커밋 병합 확인 | 금융·뉴스 coverage 증거 제출 | 기능 명세·API·날짜 선택기를 `2015-03-01~2026-07-31`로 동기화 | **지원 기간 문서 동기화 완료** |
| 9/11 18:00 | Flyway 파일 리뷰 + IssueMatcher V1 테스트 | 3파일 fixture 생성 완료 | API delta·세 coverage 상태 + NOT_AVAILABLE mock 승인 | **계약 게이트(API 10.3 개정)** |
| 9/12~13 | migration/entity/repository 구현 | importer 정상·실패 경로 구현 | mock 기반 화면 완성 | **주말 작업 합의 시 진행** |
| 9/14 10:00 | migration 실제 적용 | fixture 정상 반입 | 7.5가 `AVAILABLE` 1건 반환 | **구현 go/no-go** |
| 9/14 오후 | 7.5와 9.3 서비스·controller 완성 | activation·rollback | 실제 API 연결 | P0 endpoint 수직 연결 |
| 9/15 | 원본/비교 동일 버전 검증 | fixture 최종본 | 비인과·빈 상태·coverage QA | 수직 슬라이스 P0 통과 |
| 9/16 | 성능·N+1·동시성·회귀 수정 | 실데이터 후보 검증 | 상세 이동·경계·부분 coverage QA | D-3 컷라인 적용 |
| 9/17 | 실데이터 반입 지원 | 첫 실데이터 handoff | 화면 실데이터 확인 | 실데이터 go/no-go |
| 9/18 | 결함 수정만, 기능 추가 금지 | runbook 인계 | 회귀 및 시연 시나리오 | 릴리스 후보 고정 |
| 9/19 | 배포·복구 절차 확인 | 재반입 대기 | 최종 smoke test | 기능 동결 |

9월 11일 계약 게이트는 구현 중단 판정이 아니다. 지원 기간은 다시 결정하지 않고 문서 동기화 완료 여부만 확인한다. 그 밖의 미합의 항목은 책임자와 종료 시각을 확정하고 구현은 계속한다. **9월 14일 10:00 구현 게이트가 no-go일 때만** 9월 19일 운영 화면을 `NOT_AVAILABLE`로 고정하고 기능 활성화를 발표 이후로 미룬다. API 7.5·9.3 계약 자체를 삭제하거나 모양을 임의 축소하지 않는다.

9월 14일 구현 게이트는 팀이 9월 12~13일 주말 작업에 합의한 경우의 일정이다. 주말 작업을 하지 않으면 구현 게이트를 9월 15일 10:00로 이동하며, 동결 전 안정화 기간은 4일로 줄어든다. 주말 작업 여부와 담당자별 가능 시간을 9월 11일 계약 게이트에서 명시적으로 확정한다.

9월 15일까지 fixture 기반 수직 슬라이스가 통과하지 못하면 P1을 전부 중단한다. `PARTIAL`은 P0에서 유지하되 반입 불변식 덕분에 별도 날짜 절단 계산은 만들지 않는다. 프론트 디자인이 늦으면 화려한 전용 화면 대신 공통 경고 문구로 단순화할 수 있다. 9월 17일까지 실제 handoff가 도착하지 않으면 코드는 fixture로 검증하되 운영 화면은 `NOT_AVAILABLE`을 기본으로 동결한다.

### 11.1 P0 내부 축소 순서

일정이 밀리면 아래 순서대로 범위를 줄인다.

1. 상세 화면으로 이동하는 프론트 UX를 숨기고 카드 정보만 표시한다. **9.3 백엔드 endpoint 계약과 테스트는 유지한다.**
2. 동시성 조합 테스트를 줄이되 “원본·비교 2-thread 최초 조회가 한 버전으로 고정됨” 자동 테스트 1건은 유지한다.
3. 대량 성능·운영 지표·화면 고도화는 P1로 넘긴다.

그 이하로는 줄이지 않는다. 3파일 반입, 가족 버전 고정, 7.5·9.3 백엔드, coverage 라벨, `NOT_AVAILABLE`, 핵심 동시성 자동 테스트는 코어다.

---

## 12. 테스트 우선순위

### 12.1 P0 — 동결 차단 테스트

P0 자동 테스트는 아래 18개로 고정한다.

1. 유효한 3파일 fixture가 한 트랜잭션으로 반입된다.
2. `manifest.sha256`, `issues.json` checksum·size, schema·enum·날짜 오류는 전체 rollback된다.
3. 같은 버전·같은 checksum 재실행은 no-op이다.
4. 같은 버전·다른 checksum은 실패한다.
5. DB 통합 테스트에서 같은 종류의 두 번째 `ACTIVE` 입력이 부분 유니크 인덱스 위반으로 거절되고, 활성화 실패 시 이전 `ACTIVE`가 유지된다.
6. 최초 원본/비교 조회가 동시에 와도 같은 issueDataVersion을 가진다.
7. 이미 고정된 정상 조회는 쓰기 잠금 없이 처리되고, null이 있을 때만 잠금 후 재확인한다.
8. 이미 고정된 Result의 버전 문자열·FK·고정시각·매칭 정책 버전은 서비스와 DB 양쪽에서 변경할 수 없다.
9. Result에 고정된 버전과 현재 ACTIVE가 달라도 고정 버전으로 조회한다.
10. 가족 내 혼합 버전 또는 문자열·FK 불일치는 로그·지표를 남기고 정상 응답하지 않는다.
11. 활성 버전이 없으면 `dataStatus=NOT_AVAILABLE`, 구간 `coverageStatus=null`이며 백테스트 결과는 정상이다.
12. `COVERED`, `PARTIAL`, `OUT_OF_RANGE`가 경계일을 포함해 정확하다.
13. coverage 밖 사건 기간이 하나라도 있으면 bundle 전체가 거절된다.
14. 매칭 순서와 최대 3건이 Result의 `DATE_OVERLAP_V1`과 일치한다.
15. `EQUITY`는 `STOCK`으로 저장되고 AI 입력 `STOCK`은 거절된다.
16. 9.3 상세 API가 지정 버전의 게시 이슈만 반환하고 두 404를 구분한다.
17. 기존 수익률·MDD 결과가 뉴스 연결 전후 동일하다.
18. 현재 엔진의 원본 Result 1개 + 비교 Result 2~3개, 각 Result 구간 0~3개를 모두 처리한다.

KST 자정 경계와 명시 사건일 보존의 수동 표본 검수는 6.5와 10.1의 AI 전달 QA 증거로 받으며 P0 자동 테스트 수에 포함하지 않는다. 혼합 버전 복구는 runbook 문서 완성까지만 P0이고 staging 리허설은 P2다.

### 12.2 P1

- 대용량 묶음 성능 및 메모리
- 운영 audit 조회
- 부분 coverage 화면 접근성
- superseded 버전 장기 조회
- 3개 이상 동시 요청·활성화 교차 등 추가 동시성 조합
- source batch 조회 query-count와 N+1 성능 검증

### 12.3 P2

- 자동 스케줄 반입
- 장애 복구 훈련
- 복수 매칭 정책 공존
- 과거 결과 매칭 materialization 검토

---

## 13. 완료 기준

다음 조건을 모두 만족해야 “백테스트 엔진에 주요 뉴스가 연결됐다”고 말한다.

- 실제 또는 승인된 fixture 이슈 버전이 importer로 저장된다.
- 원본과 모든 비교 Result가 같은 issueDataVersion과 matchingPolicyVersion을 사용한다.
- 각 Result의 0~3개 구간에 coverage 상태가 붙는다.
- 제공 범위와 겹치는 구간에는 `DATE_OVERLAP_V1` 기준 최대 3건이 나온다.
- 9.3 상세 API가 결과 카드의 버전과 ID로 같은 게시 이슈를 반환한다.
- 범위 안 빈 결과, 부분 범위, 범위 밖, 데이터 없음이 구분된다.
- 화면이 뉴스를 원인으로 단정하지 않는다.
- 뉴스 데이터가 없어도 기존 백테스트는 성공한다.
- 활성화·재반입 rollback이 자동 테스트로 검증되고 혼합 버전 복구 runbook이 실행 가능한 수준으로 문서화된다.
- P0 테스트가 모두 통과한다.

단순히 API가 `200`을 반환하거나 fixture 한 건이 화면에 보이는 것만으로는 완료가 아니다.

---

## 14. 착수 게이트에서 닫을 두 가지

아래는 설계를 다시 열기 위한 질문이 아니라 착수 당일 증거로 닫아야 하는 실행 게이트다.

1. 실행 환경 DB에 `2015-03-01~2026-07-31` 지원 기간을 만족하는 콜금리 기반 금융 데이터 버전이 실제로 적재돼 있는가?
2. AI 첫 실데이터 handoff가 9월 17일까지 가능한가?

1번 실패 시 금융 데이터 적재를 즉시 복구한다. 2번 실패 시 `NOT_AVAILABLE` 운영 화면으로 동결한다. V6는 Result 행 수와 무관하게 expand-only로 진행한다. `eventDateBasis` schema는 P1이며 P0에서는 수동 표본 검수를 AI 전달 QA 증거로 남긴다. 나머지 P0 계약은 본 문서대로 바로 구현한다.

---

## 15. 최종 권고

지원 기간은 더 이상 의사결정 게이트가 아니며 `2015-03-01~2026-07-31` 문서 동기화 작업으로 닫는다. ERD v5 target에 이미 명시된 부분 유니크 인덱스와 불변 trigger를 실제 DB에는 V6에서 처음 구현한다.

API 명명은 top-level 이진 `dataStatus`, 구간 `COVERED/PARTIAL/OUT_OF_RANGE`, Result의 단일 `matchingPolicyVersion`으로 통일한다. V6는 기존 문자열을 유지하는 expand-only migration으로 진행하고 contract는 P2로 보낸다.

P0 자동 테스트는 18개로 줄이되 반입·rollback, 가족 고정·불변, `NOT_AVAILABLE`, coverage·매칭, 상세 API의 두 404, 수익률 불변을 유지한다. 활성화 동시 실행 대신 부분 유니크 인덱스 위반을 DB 통합 테스트로 증명하고, KST 수동 표본은 AI 전달 QA 증거, N+1은 P1 성능 검증, 복구 리허설은 P2로 분리한다.

이 기준으로 **본 v3.4를 최종 구현 기준으로 채택한다.**
