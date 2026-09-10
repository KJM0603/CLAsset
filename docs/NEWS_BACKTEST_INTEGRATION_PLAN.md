# 뉴스 데이터 파이프라인·백테스트 엔진 연결 계획서

작성일: 2026-09-10  
상태: 구현 착수 기준안  
기준 계약: Classet API 명세서 v7 최신 첨부본(2026-09-10 13:50), ERD v5 snapshot, handoff v2

---

## 1. 목표

AI 뉴스 파이프라인이 만든 검증된 경제 이슈를 백테스트 결과의 주요 변동 구간에 연결한다.

이번 연결의 의미는 **뉴스를 이용해 수익률을 계산하는 것**이 아니다. 백테스트 엔진이 금융 데이터로 수익률·MDD·주요 변동 구간을 먼저 계산하고, Spring이 그 구간과 날짜가 겹치는 경제 이슈를 최대 3건 찾아 결과 화면에 제공한다.

사용자에게 제공하는 최종 경험은 다음과 같다.

1. 사용자가 백테스트를 실행한다.
2. 결과 화면에서 MDD, 20거래일 하락, 20거래일 상승 구간을 본다.
3. 각 구간에서 같은 기간에 있었던 경제 이슈를 0~3건 확인한다.
4. 나중에 같은 결과를 다시 열어도 당시 고정된 이슈 버전으로 같은 내용을 본다.

---

## 2. 검토 기준과 현재 상태

### 2.1 확인한 기준 자료

- API 명세서 v7
  - `POST /api/rehearsal/backtest`
  - `GET /api/result/issues?portfolioId=`
  - `GET /api/issues/{issueId}?issueDataVersion=`
  - 데이터 버전 고정 규칙
  - handoff v2 반입·활성화 규칙
- 첨부 ERD v5 snapshot과 저장소에 정리된 `Back/docs/erd/v5-final-snapshot.json`·`ERD_v5_API_v7_target.postgresql.sql`
  - 전체 엔터티 15개
  - 뉴스 연결 관련 엔터티: `issue_dataset_version`, `issue_import_attempt`, `economic_issue`, `economic_issue_source`
  - `result.issue_dataset_version_id`, `result.issue_version_pinned_at`
- AI 전달 계약
  - `classet-handoff.v2`
  - `classet-issue-payload.v2`
- 백테스트 엔진
  - `IssueRef`
  - `IssueMatcher`
  - `BacktestResult.intervals`

최신 API 첨부본은 문서 export 과정에서 동일 본문이 중복되고 마지막 일부가 역순으로 붙은 형태였다. 따라서 첫 번째 정상 본문을 기준으로 비교했다. 학습 API의 Chapter 공통화가 확인됐지만 뉴스·백테스트 연결 계약은 변경되지 않았다. 첨부본에서 `0.186`이 나타낸 부분은 -18.6%를 설명하므로 저장소 명세의 정정값 `-0.186`을 유지한다.

### 2.2 현재 준비된 부분

| 영역 | 현재 상태 |
| --- | --- |
| AI 뉴스 수집·검증 | 파이프라인과 테스트 존재 |
| 전달 파일 생성 | handoff v2 생성·검증 코드 존재 |
| 이슈 매칭 규칙 | Java `IssueMatcher`와 단위 테스트 존재 |
| 백테스트 계산 | 독립 Java 엔진 존재 |
| API 계약 | v7에 실행·조회·버전 규칙 명시 |
| 목표 ERD | 첨부 snapshot과 목표 PostgreSQL 설계 존재 |

### 2.3 아직 구현되지 않은 부분

| 영역 | 필요한 작업 |
| --- | --- |
| Spring↔백테스트 엔진 | Gradle 모듈 연결과 금융 데이터 SPI 어댑터 구현 |
| 뉴스 DB | 실제 Flyway migration과 JPA/JDBC 모델 구현 |
| 뉴스 반입 | handoff v2 검증·적재·활성화 구현 |
| Result 버전 고정 | 현재 문자열 기반 Entity를 ERD의 버전 FK 구조로 전환 |
| 이슈 조회 | 7.5와 9.3 Controller·Service·Repository 구현 |
| 통합 검증 | 버전 재현성, 동시성, API 계약 테스트 추가 |

---

## 3. 범위

### 3.1 이번 구현 범위

- AI가 만든 handoff v2 파일 묶음을 Spring DB로 반입
- 검증된 이슈 버전의 활성화
- 백테스트 Result에 이슈 버전 고정
- ResultInterval과 EconomicIssue의 날짜 겹침 매칭
- 구간별 이슈 최대 3건 반환
- 이슈 상세 조회
- 버전 변경 이후에도 과거 결과 재현

### 3.2 이번 구현에서 제외

- 뉴스로 투자 비중이나 종목을 결정하는 기능
- 뉴스 감성으로 수익률을 예측하는 기능
- 특정 이슈가 가격 변동의 원인이라고 판정하는 기능
- `period_attribution` 고급 순위
- 실시간 AI 호출
- 이슈 검색·목록 API

`DATE_OVERLAP`은 “같은 기간에 있었던 사건”을 보여주는 기능이며 인과관계를 의미하지 않는다.

---

## 4. 목표 구조

```text
[AI/Data 영역]
GDELT 수집 → 후보 정제 → AI 의미 검증 → 게시 검증
          → 불변 handoff v2 묶음 생성
                       │
                       ▼
[Spring 반입 영역]
파일·체크섬·스키마·참조 검증
          → 버전별 DB 적재 → 활성 버전 전환
                       │
                       ▼
[백테스트 실행 영역]
사용자 요청 → Spring → 백테스트 엔진 → Result·ResultInterval 저장
                       └→ 실행 시점의 이슈 버전 고정
                                      │
                                      ▼
[결과 조회 영역]
ResultInterval + 고정 이슈 버전
          → IssueRef 변환 → IssueMatcher → 화면용 이슈·출처 결합
```

연결 중심은 다음 세 데이터다.

```text
Result
  ├─ 어떤 이슈 버전을 사용하는가
  └─ 어떤 ResultInterval을 가졌는가

IssueDatasetVersion
  └─ 해당 버전에 어떤 EconomicIssue가 있는가
```

구간과 이슈 사이의 연결 행은 저장하지 않는다. 고정된 버전과 날짜를 이용해 조회 시 다시 계산한다.

---

## 5. 시스템별 책임

### 5.1 AI 뉴스 파이프라인

- 기사를 수집하고 사건 단위로 묶는다.
- 경제적 관련성, 근거, 게시 가능 여부를 검증한다.
- 안정적인 `issueId`를 부여한다.
- `score`, 사건 기간, 출처, 검증 정보를 포함한 handoff v2를 생성한다.
- 한번 발행한 같은 버전의 내용을 덮어쓰지 않는다.

AI는 백테스트 Result ID나 구간 ID를 알 필요가 없다.

### 5.2 Spring 반입기

- handoff v2만 입력으로 허용한다.
- 파일 세 개, SHA-256, JSON Schema, 참조 무결성을 다시 검증한다.
- `synthetic=true` 묶음을 운영에서 거절한다.
- `EQUITY`를 서비스 표준 `STOCK`으로 변환한다.
- 버전·이슈·출처를 한 트랜잭션으로 저장한다.
- 적재 성공과 활성화를 구분한다.
- 실패 이력을 별도 트랜잭션으로 남긴다.

### 5.3 백테스트 엔진

- 금융 시계열로 Result와 ResultInterval을 계산한다.
- 이슈 후보를 받으면 날짜 겹침과 점수로 최대 3건을 고른다.
- 뉴스 본문이나 AI 모델 결과를 수익률 계산에 사용하지 않는다.

### 5.4 Spring 결과 서비스

- 실행 시작 시 금융 버전과 이슈 버전을 한 번 읽는다.
- 엔진 결과를 Portfolio·Result·ResultInterval로 저장한다.
- 같은 실행의 원본 Result와 비교 Result에 같은 이슈 버전을 고정한다.
- 이슈 조회 시 고정 버전만 사용한다.
- API용 필드 변환과 소유권 검사를 담당한다.

### 5.5 Frontend

- 결과 조회 후 `/api/result/issues`를 한 번 호출한다.
- `NOT_AVAILABLE`은 오류가 아니라 “데이터 준비 중”으로 표시한다.
- 빈 `issues`는 “겹치는 이슈 없음”으로 표시한다.
- `coverage.note`와 비인과 문구를 항상 표시한다.

---

## 6. 데이터 전달 계약

Spring이 받는 디렉터리는 다음 세 파일만 가져야 한다.

```text
<issueDataVersion>/
├── manifest.json
├── manifest.sha256
└── issues.json
```

Spring은 `classet_news.publisher.publish_snapshot()`의 중간 공개 스냅샷이나 `classet_news.query.build_issue_response()` 결과를 반입하지 않는다. 두 형식은 최신 handoff/API와 다음 항목이 다르다.

| 항목 | 최신 서비스 계약 |
| --- | --- |
| 게시 상태 | `verification.publicationStatus=PUBLISHED` |
| 정렬 점수 | `score` 필수 저장, API에는 미노출 |
| 자산 코드 | 반입 시 `EQUITY→STOCK` |
| 사실 | DB에는 `{text,sourceIds}`, API에는 `text`만 반환 |
| 영향 경로 | DB에는 자산 배열 보존, API에서 자산별 `{type,text}`로 펼침 |
| 출처 유형 | DB에는 `sourceType` 보존, API에는 미노출 |

### 6.1 재반입 규칙

| 상황 | 처리 |
| --- | --- |
| 새 버전 + 정상 파일 | `IMPORTED`로 적재 |
| 같은 버전 + 같은 체크섬 | 성공한 재시도로 처리 |
| 같은 버전 + 다른 체크섬 | `IMMUTABLE_VERSION_CONFLICT`로 거절 |
| 스키마·참조 오류 | 전체 적재 취소, 실패 이력 저장 |
| 테스트용 묶음의 운영 반입 | 거절 |

---

## 7. DB 적용 계획

### 7.1 추가할 테이블

#### `issue_dataset_version`

뉴스 묶음의 버전과 활성 상태를 관리한다. 같은 `dataset_kind`에는 `ACTIVE`가 하나만 존재해야 한다.

#### `issue_import_attempt`

반입 성공·실패와 원인 코드를 기록한다. manifest를 읽기 전에 실패할 수 있으므로 버전은 NULL을 허용한다.

#### `economic_issue`

버전별 경제 사건과 정렬 점수를 저장한다. PK는 `(dataset_version_id, issue_id)`다.

#### `economic_issue_source`

이슈별 공개 출처를 저장한다. PK는 `(dataset_version_id, issue_id, source_id)`다.

### 7.2 Result 변경

목표 컬럼은 다음과 같다.

```text
issue_dataset_version_id  nullable FK
issue_version_pinned_at   nullable timestamp
```

두 컬럼은 둘 다 NULL이거나 둘 다 값이어야 한다. 한 번 값이 저장되면 다른 버전으로 바꾸거나 NULL로 되돌릴 수 없다.

현재 운영 migration의 `result.issue_data_version` 문자열 컬럼은 즉시 삭제하지 않는다.

1. 신규 FK 컬럼을 추가한다.
2. 기존 문자열과 일치하는 반입 버전이 있으면 FK를 backfill한다.
3. 애플리케이션 읽기·쓰기를 FK 기준으로 전환한다.
4. 호환 기간과 데이터 확인 후 별도 migration에서 문자열 컬럼 제거를 검토한다.

### 7.3 저장하지 않을 테이블

`result_interval_issue` 같은 연결 테이블은 MVP에서 만들지 않는다.

- 같은 버전과 같은 날짜라면 결과를 다시 계산할 수 있다.
- 중복 데이터를 줄일 수 있다.
- 일부 연결 행만 저장되는 불완전 상태를 피할 수 있다.
- 매칭 규칙의 정본을 `IssueMatcher` 한 곳에 유지할 수 있다.

---

## 8. 주요 처리 흐름

### 8.1 이슈 버전 반입과 활성화

1. 배포 작업이 인증된 위치에 handoff 묶음을 전달한다.
2. Spring importer가 전체 파일을 검증한다.
3. `issue_dataset_version=IMPORTED`와 하위 이슈·출처를 한 트랜잭션으로 저장한다.
4. 저장 건수와 참조 무결성을 확인한다.
5. 운영 smoke test를 통과하면 활성화 명령을 수행한다.
6. 기존 `ACTIVE`를 `SUPERSEDED`로, 새 버전을 `ACTIVE`로 한 트랜잭션에서 바꾼다.

활성화 작업은 동시에 하나만 실행되도록 DB 잠금을 사용한다.

### 8.2 백테스트 실행

1. 사용자를 확인하고 요청을 검증한다.
2. 실행에 사용할 금융 버전과 활성 이슈 버전을 각각 한 번 읽는다.
3. Spring이 요청을 `BacktestSpec`으로 변환한다.
4. 백테스트 엔진이 Result와 ResultInterval을 계산한다.
5. 원본과 비교 Portfolio·Result를 저장한다.
6. 2번에서 읽은 동일한 이슈 버전을 모든 Result에 기록한다.
7. 이슈 데이터는 실행 응답에 포함하지 않는다.

활성 버전이 계산 중 바뀌더라도 이미 2번에서 선택한 버전을 사용한다. 이를 통해 한 실행 내부의 결과가 섞이지 않는다.

### 8.3 Result 생성 당시 활성 이슈 버전이 없었던 경우

1. Result는 이슈 버전 NULL로 저장한다.
2. `/api/result/issues` 최초 호출 시 현재 활성 버전을 확인한다.
3. `issue_dataset_version_id IS NULL` 조건을 건 UPDATE로 한 번만 고정한다.
4. 동시에 두 요청이 들어오면 먼저 성공한 한 요청만 값을 기록한다.
5. 나머지 요청은 Result를 다시 읽어 이미 고정된 버전을 사용한다.

활성 버전이 여전히 없으면 DB를 변경하지 않고 `NOT_AVAILABLE`을 반환한다.

### 8.4 주요 구간 이슈 조회

1. Portfolio 존재와 사용자 소유권을 확인한다.
2. Result와 모든 ResultInterval을 읽는다.
3. Result가 고정한 이슈 버전을 확인한다.
4. 모든 구간의 최소 시작일~최대 종료일과 겹치는 게시 이슈를 한 번에 조회한다.
5. 각 이슈를 `IssueRef(issueId,start,end,score)`로 변환한다.
6. 각 구간에 `IssueMatcher.match(..., 3)`을 적용한다.
7. 선택된 이슈와 출처를 한 번에 조회한다.
8. API 표시 형태로 변환해 반환한다.

후보와 출처를 일괄 조회해 구간마다 DB를 반복 조회하는 N+1 문제를 피한다.

### 8.5 이슈 상세 조회

`GET /api/issues/{issueId}?issueDataVersion={version}`은 버전과 ID를 함께 조회한다.

- Result 화면에서 진입할 때는 Result가 고정한 버전을 반드시 전달한다.
- 버전을 생략한 일반 진입은 현재 활성 버전을 사용한다.
- 지정 버전이 없으면 `ISSUE_DATA_VERSION_NOT_FOUND`를 반환한다.
- 버전은 있지만 이슈가 없으면 `ISSUE_NOT_FOUND`를 반환한다.

---

## 9. Spring 구현 구성안

```text
com.classet.issue
├── entity
│   ├── IssueDatasetVersion
│   ├── IssueImportAttempt
│   ├── EconomicIssue
│   └── EconomicIssueSource
├── repository
│   ├── IssueDatasetVersionRepository
│   ├── EconomicIssueRepository
│   └── EconomicIssueSourceRepository
├── importer
│   ├── IssueBundleValidator
│   ├── IssueBundleImporter
│   └── IssueDatasetActivator
├── service
│   ├── ResultIssueService
│   └── IssueDetailService
├── controller
│   ├── ResultIssueController
│   └── IssueController
└── dto

com.classet.rehearsal
├── service
│   └── BacktestExecutionService
└── adapter
    ├── JdbcPriceProvider
    ├── JdbcTradingCalendar
    └── JdbcCashRateProvider
```

`BacktestExecutionService`가 백테스트 엔진 호출과 Result 저장을 조율하지만 이슈 매칭까지 실행하지는 않는다. 이슈 매칭은 `ResultIssueService`가 조회 시 처리한다.

---

## 10. 오류와 사용자 응답

| 상황 | 내부 처리 | API 결과 |
| --- | --- | --- |
| 활성 이슈 버전 없음 | 정상 상태 | `200 NOT_AVAILABLE` |
| 구간과 겹치는 이슈 없음 | 정상 상태 | `issues: []` |
| 고정 버전이 DB에서 사라짐 | 데이터 무결성 사고 | `500 ISSUE_DATA_UNAVAILABLE` |
| 잘못된 handoff 파일 | 반입 rollback, attempt 실패 기록 | 사용자 API 영향 없음 |
| 같은 버전의 다른 파일 | 반입 거절 | `IMMUTABLE_VERSION_CONFLICT` |
| 다른 사용자의 Portfolio | 조회 차단 | `403 PORTFOLIO_ACCESS_DENIED` |
| Portfolio 또는 Result 없음 | 조회 실패 | 각각의 `404` 오류 |

새로운 이슈 버전의 반입 실패가 기존 활성 버전과 기존 Result 조회를 중단시키면 안 된다.

---

## 11. 구현 순서

### 1단계: 계산 엔진을 Spring에 연결

쉬운 설명: 완성된 계산기를 서비스 본체에 꽂는 단계다.

기술 작업:

- `backtest-engine`을 Spring Gradle 빌드에 포함
- 가격·거래일·현금금리 DB 어댑터 구현
- `BacktestRequest → BacktestSpec` 변환
- 엔진 결과의 Portfolio·Result·Interval 저장

완료 기준:

- Spring 통합 테스트에서 백테스트 한 건과 비교 결과가 저장된다.
- 엔진 단위 테스트와 Spring 테스트가 모두 통과한다.

### 2단계: 뉴스 보관함을 DB에 구현

쉬운 설명: 버전별 뉴스 묶음을 안전하게 보관할 선반을 만드는 단계다.

기술 작업:

- 이슈 4개 테이블 Flyway migration
- Result의 이슈 버전 FK·고정 시각 추가
- Entity·Repository 구현
- 기존 문자열 버전의 호환·backfill 처리

완료 기준:

- 스키마 검증 테스트 통과
- 한 종류의 활성 버전이 두 개 만들어지지 않음
- 고정된 Result 버전을 변경할 수 없음

### 3단계: 뉴스 검수·반입 기능 구현

쉬운 설명: 택배가 오면 내용과 송장을 검사한 뒤 선반에 넣는 담당자를 만드는 단계다.

기술 작업:

- handoff v2 파일 검증
- 스키마·체크섬·참조 검증
- 이슈·출처 원자적 저장
- 재반입 판정과 실패 감사 로그
- 활성 버전 전환 명령

완료 기준:

- 정상 fixture 반입 성공
- 손상 파일, 가짜 운영 파일, 충돌 버전 반입 실패
- 반입 실패 후 일부 이슈가 남지 않음

### 4단계: Result에 버전 스티커 부착

쉬운 설명: 백테스트 영수증에 “어느 뉴스판을 사용했는지” 적는 단계다.

기술 작업:

- 실행 시작 시 활성 이슈 버전 한 번 조회
- 원본·비교 Result에 동일 버전 저장
- 버전 부재 시 최초 조회 고정 로직 구현
- 동시 요청 조건부 갱신 구현

완료 기준:

- 실행 중 활성 버전이 바뀌어도 한 실행 내부 버전이 같음
- 최초 조회가 동시에 발생해도 한 버전만 고정됨

### 5단계: 구간별 이슈 조회 API 구현

쉬운 설명: 계산 결과의 날짜와 뉴스 날짜를 대조해 관련 카드를 고르는 단계다.

기술 작업:

- `/api/result/issues`
- 후보 일괄 조회
- `EconomicIssue → IssueRef` 변환
- Java `IssueMatcher` 재사용
- 화면용 projection과 출처 일괄 조회
- `/api/issues/{issueId}` 상세 조회

완료 기준:

- 겹침 일수 → score → issueId 순서가 정확함
- 구간당 0~3건 반환
- API v7 fixture와 JSON 구조가 일치함

### 6단계: 전체 시나리오와 배포 검증

쉬운 설명: 새 뉴스판을 발행해도 예전 영수증의 내용이 바뀌지 않는지 확인하는 단계다.

기술 작업:

- handoff 생성 → 반입 → 활성화 → 백테스트 → 조회 E2E 테스트
- 버전 A/B 전환 재현성 테스트
- 실패·rollback·동시성 테스트
- 운영 모니터링과 배포 runbook 작성

완료 기준:

- 기존 Result는 버전 A를 계속 사용한다.
- 새 Result만 버전 B를 사용한다.
- 반입 실패 중에도 버전 A 조회는 정상이다.

---

## 12. 필수 테스트 목록

### 반입 계약

- 정상 handoff v2 반입
- 파일 누락·추가 파일 거절
- manifest SHA 불일치 거절
- issues SHA·크기 불일치 거절
- 중복 JSON key·잘못된 날짜·잘못된 출처 참조 거절
- `synthetic=true` 운영 반입 거절
- 같은 버전·같은 파일 재시도 성공
- 같은 버전·다른 파일 충돌 거절

### 버전 수명주기

- 활성 버전 최대 하나
- `IMPORTED → ACTIVE → SUPERSEDED`
- 활성화 도중 실패 시 기존 활성 버전 유지
- Result가 참조하는 이전 버전 삭제 차단
- Result 버전 재고정·해제 차단

### 매칭

- 구간 경계 하루 겹침 포함
- 겹치지 않는 이슈 제외
- 겹침 일수 내림차순
- 동일 겹침이면 score 내림차순
- 동일 score면 issueId 오름차순
- 최대 3건
- 여러 interval 일괄 조회

### API

- 활성 버전 없음: `NOT_AVAILABLE`
- 겹치는 이슈 없음: 빈 배열
- `EQUITY→STOCK`
- `score`, `sourceType` 미노출
- fact는 text만 노출
- impact path 자산별 펼침 순서 유지
- 다른 사용자 Portfolio 접근 차단

### 재현성

- 버전 A Result 생성 후 버전 B 활성화
- 기존 Result 재조회 결과가 A와 동일
- 새 Result는 B 사용
- 원본·비교 Result가 항상 같은 버전 사용

---

## 13. 배포와 롤백

### 권장 배포 순서

1. 하위 호환 DB migration 배포
2. 새 컬럼을 읽을 수 있는 Spring 코드 배포
3. 이슈 반입기 배포
4. 첫 운영 handoff 반입
5. API smoke test
6. 이슈 버전 활성화
7. Frontend 이슈 영역 활성화

### 롤백 원칙

- 새 버전이 잘못되면 파일이나 행을 수정하지 않는다.
- 직전 버전을 다시 `ACTIVE`로 전환한다.
- 이미 특정 버전을 고정한 Result는 자동 변경하지 않는다.
- 정정 데이터는 새로운 `issueDataVersion`으로 다시 발행한다.
- destructive schema rollback보다 애플리케이션 기능 플래그와 버전 재활성화를 우선한다.

---

## 14. 위험과 대응

| 위험 | 영향 | 대응 |
| --- | --- | --- |
| 구버전 Python 응답을 Spring 계약으로 오인 | 이슈 누락·TOP 3 불일치 | handoff v2만 수신 정본으로 사용 |
| 반입과 활성화를 한 작업으로 처리 | 불완전 데이터 노출 | 적재와 활성화 단계 분리 |
| Result가 현재 활성 버전을 매번 조회 | 과거 화면 변경 | Result에 버전 FK 고정 |
| 매칭 규칙을 Python·SQL·Java에 중복 구현 | 결과 불일치 | Java `IssueMatcher`를 서비스 정본으로 사용 |
| 구간마다 개별 DB 조회 | 성능 저하 | 후보·출처 일괄 조회 |
| 뉴스를 원인으로 표현 | 사용자 오해 | `DATE_OVERLAP`과 비인과 문구 유지 |
| 미래 정보를 전략에 사용 | 시점 누수 | 뉴스는 MVP에서 사후 설명으로만 사용 |

---

## 15. 담당 영역별 산출물

| 담당 | 산출물 |
| --- | --- |
| AI/Data | 운영 handoff v2 묶음, 체크섬, 버전, 생성 보고서 |
| Backend·Engine | Gradle 연결, 금융 SPI 어댑터, Result 저장 |
| Backend·Issue | Flyway, importer, activator, 이슈 API |
| Frontend | AVAILABLE·NOT_AVAILABLE·빈 목록 화면 처리 |
| Infra | 인증된 전달 위치, 반입 실행 경로, 로그·알림·백업 |

---

## 16. 구현 전 최종 확인 항목

다음 세 항목은 구현 착수 전에 팀이 이름과 운영 방식을 확정해야 한다.

1. handoff 파일을 전달할 인증된 위치: 배포 artifact, 서버 디렉터리, 또는 object storage
2. 활성화 명령 실행 주체: 배포 파이프라인 또는 운영자용 내부 명령
3. 기존 `result.issue_data_version` 문자열 데이터를 FK로 옮길 수 없는 경우의 보존 정책

이 세 항목은 구조를 바꾸지는 않지만 실제 배포 절차와 backfill 방법에 영향을 준다.

---

## 17. 최종 완료 조건

아래 조건을 모두 만족하면 연결 완료로 판단한다.

- Spring이 실제 DB 데이터를 사용해 백테스트 엔진을 실행한다.
- 운영 handoff v2가 검증 후 버전별로 적재된다.
- 활성 이슈 버전은 한 시점에 하나다.
- Result와 비교 Result가 동일한 이슈 버전을 고정한다.
- 각 ResultInterval에 이슈가 공식 정렬로 최대 3건 반환된다.
- 활성 버전이 바뀌어도 기존 Result의 이슈 응답이 변하지 않는다.
- 데이터가 없을 때도 결과 화면은 오류 없이 `NOT_AVAILABLE`을 처리한다.
- 화면과 API가 경제 이슈를 가격 변동의 확정 원인으로 표현하지 않는다.
