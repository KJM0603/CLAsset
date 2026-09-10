# 백테스트 주요 변동 구간 경제 이슈 Top 3 최종 계획

확정일: 2026-09-09  
상태: **FINAL / FROZEN**  
정식 이슈 카탈로그 범위: **2016-01-01 ~ 2025-12-31**  
발표 기준일: **2026-09-22**

이 문서는 `BACKTEST_INTERVAL_NEWS_TOP3_PLAN_v7.md`, `TOP3_PLAN_v7_REVIEW_and_v7.1.md`, `TOP3_PLAN_v7.1_REVIEW_and_v7.2.md`, `TOP3_PLAN_v7.2_REVIEW_and_v7.3_delta.md`를 하나로 합친 최종 실행 기준이다. 충돌하면 이 문서가 우선한다. 이후에는 검토 델타를 더 만들지 않고, 실제 측정 결과와 승인된 계약 변경만 이 문서의 변경 이력에 반영한다.

9월 22일까지의 항목은 발표 전 실행 범위이고, 그 뒤 Phase 0~4는 **후속 로드맵**이다. 프로젝트 연장이 확정될 때만 담당자와 날짜를 붙인 스프린트 일정으로 전환한다.

---

## 1. 최종 목표와 범위

목표는 GDELT 기사를 많이 저장하는 것이 아니다. 백테스트 엔진이 실제로 만든 주요 상승·하락·최대 낙폭 구간마다 한국 경제와 해당 포트폴리오의 움직임을 설명할 가능성이 높은 경제 이슈를 **0~3건** 제공하는 것이다.

- 한국 경제 뉴스는 한국어 기사나 국내 발생 사건에 한정하지 않는다. 코로나19, 미국 금리, 반도체 규제, 전쟁·원자재 충격처럼 한국 경제에 전달되는 글로벌 사건을 포함한다.
- 뉴스와 수익률의 동시 움직임은 인과관계의 증명이 아니다. UI와 API에서는 `관련 가능성이 높은 이슈` 또는 `당시 시장 맥락`으로 표현한다.
- 억지로 세 건을 채우지 않는다. 설명력이 부족하면 `UNEXPLAINED`와 빈 목록을 정상 결과로 허용한다.
- 배당·분배금은 MVP에서 제외한다.
- 현금 기준 금리는 팀 합의대로 콜금리가 목표다. 다만 현재 Back 코드는 CD91 계약이므로, 콜금리 전환 전 결과와 전환 후 결과를 같은 `financialDataVersion`으로 취급하지 않는다.

## 2. 지금 먼저 해결할 문제

현재 실패의 직접 원인은 분산 처리 용량보다 후보 품질이다.

1. `TAX_`를 경제 테마로 오해해 비경제 기사가 대량 통과한다.
2. Spark 제목에서 HTML 엔티티를 풀지 않아 한국어·비영어 기대어 매칭과 군집이 깨진다.
3. Python과 Spark의 URL 정규화가 달라 중복 제거와 비교 결과가 어긋난다.

따라서 랭커나 10년 확장보다 같은 입력에서 이 세 문제를 먼저 수정하고 재측정한다. 이 게이트를 통과하지 못하면 Spark 처리량을 늘려도 잘못된 후보만 더 빨리 만든다.

## 3. 최종 시스템 경계

```text
[오프라인 AI/Data]
GDELT 다운로드 → Spark 파싱·경제 후보 축소 → 군집 → 의미 검증
→ 안정 ID 부여 → versioned issue bundle v2

[온라인 Back/Spring — 외부 AI 호출 없음]
백테스트 Result와 실제 변동 구간
→ 확장 후보 조회(구간 시작 전 3거래일~종료일)
→ 금융 데이터 버전에 묶인 시장 시계열 조회
→ 필수 조건·중복 제거 → 구간/포트폴리오별 점수
→ Top 0~3와 attributionMode 반환

[교차검증]
동일 ranking-policy와 동일 입력
→ Python 참조 결과 ↔ Java 결과 diff 0건
```

### 3.1 AI/Data 담당

AI는 기사 수집, 경제 후보 축소, 군집, 사건 의미 검증, 한국 연결 경로, 안정 ID와 버전 묶음을 책임진다. 이슈 묶음에는 다음과 같은 **사건 고유 정보**만 넣는다.

- `issueId`, `issueFamilyKey`, 제목, 유형, 시작일·종료일, 대표 출처
- `issueImportance`
- `koreaConnection`: `DOMESTIC_DIRECT`, `GLOBAL_TRANSMISSION`, `CONTEXT_ONLY`, `NONE`
- `transmissionStrength`와 근거 채널
- `sourceReliability`
- `kstEventTime`, `firstTradableDate`
- `relatedAssets`
- `verification`과 생산 정책 버전

AI 이슈 묶음에는 수익률, `marketTimeAlignment`, `directionConsistency`, `attributionScore`, `rank`, `attributionMode`, `financialDataVersion`을 넣지 않는다. 이 값들은 금융 데이터·백테스트 구간·포트폴리오에 따라 바뀌기 때문이다.

### 3.2 Back/Spring 담당

Back은 다음을 책임진다.

- Result가 고정한 금융 데이터로 가격·거래일·현금 수익률을 제공하는 Spring 어댑터
- 구간 시작 전 3거래일부터 종료일까지의 이슈 후보 조회
- 포트폴리오 자산·기여도와 실제 시장 반응을 이용한 최종 순위
- 커버리지 판정, Top 0~3, 근거 신호, 불확실성 반환
- Result 버전 고정과 재조회 재현성

중요한 현재 상태는 다음과 같다.

- `backtest-engine`에는 `PriceProvider`, `TradingCalendar`, `CashRateProvider` SPI가 있다.
- 하지만 `Back/src/main`에는 이를 DB에 연결하는 Spring 구현이 아직 없다. 따라서 “Spring이 이미 계산 가능하다”가 아니라 **버전 고정형 어댑터 구현이 선행 과제**다.
- `PriceProvider`는 주식·채권 대표(`BOND_REP`)·금 대표(`GOLD_REP`) 시계열에 사용한다.
- 현금은 `CashRateProvider`와 엔진의 동일 일수 계산 정책을 사용한다. 현재 CD91 명칭과 컬럼은 콜금리로 별도 마이그레이션해야 한다.

### 3.3 시장 반응 계산 원칙

시장 반응은 전부 Back에서 계산한다. 이로써 `issueDataVersion`과 `financialDataVersion`을 독립적으로 유지한다.

단, 현재 SPI 메서드에 버전 인자가 없으므로 각 요청의 제공자 묶음은 반드시 Result의 `financialDataVersion`에 **생성 시점부터 바인딩**되어야 한다. 활성 최신 버전을 임의로 읽으면 과거 Result 재조회 결과가 바뀌므로 금지한다.

```text
Result.financialDataVersion
→ VersionBoundMarketContext
   ├─ PriceProvider
   ├─ TradingCalendar
   └─ CashRateProvider
→ 사건 후 1·3·5거래일 반응과 구간 정합 계산
```

후보마다 DB를 반복 조회하지 않는다. 요청 단위로 필요한 날짜 범위와 자산 시계열을 한 번에 읽어 캐시한 뒤 모든 후보가 공유한다.

`market_context.v1`은 제품 전달 계약이 아니다. Python 참조 랭커와 골드셋 평가를 위한 Back의 테스트 export로만 유지한다. export의 버전·달력·단위·결측 정책·수익률은 동일 버전에 묶인 Java 제공자 결과와 일치해야 한다.

## 4. 후보 선택과 순위 정책

순서는 고정한다.

```text
후보 조회
→ 필수 조건 필터
→ issueFamilyKey hard dedup
→ 후보별 독립 점수 계산
→ 결정적 정렬
→ 게시 임계값 미달 제거
→ Top 3
→ Top 1·2 격차로 attributionMode 판정
```

### 4.1 후보 창

- 기존 `period_issue_match`: 구간과 날짜가 직접 겹치는 이슈만 제공한다.
- 신규 `period_attribution`: 구간 시작 전 3거래일부터 구간 종료일까지 조회한다.
- `firstTradableDate <= intervalEnd`인 사건만 허용한다.
- 시작 전 사건은 `PRE_INTERVAL_TRIGGER`, 구간 내 사건은 `WITHIN_INTERVAL`로 표시한다.
- 기존 `IssueMatcher`의 날짜 겹침 의미는 바꾸지 않는다. 신규 `IssueCandidateSelector`와 `IssueRanker`를 별도로 둔다.

### 4.2 점수 구성

최종 점수는 다음 신호를 사용한다.

- AI 저장값: 중요도, 한국 전달 강도, 출처 신뢰도, 관련 자산
- Back 계산값: 시장 시점 정합, 방향 일치, 포트폴리오 자산 관련성

중복은 감점이 아니라 제거 조건이다. 모호성도 점수를 다시 깎지 않고 결과 모드만 정한다. 동점 정렬 키와 소수점 반올림 규칙까지 `ranking-policy.v1`에 넣는다.

가중치와 임계값은 지금 임의로 확정하지 않는다. Phase -1 재측정과 골드셋 결과가 나온 뒤 AI·Back이 `ranking-policy.v1` 하나를 승인하며, Python과 Java가 같은 파일을 읽는다.

### 4.3 결과 모드

- `SINGLE_DOMINANT`: 한 후보가 임계값을 넘고 2위와 충분히 차이 난다.
- `MULTIPLE_PLAUSIBLE`: 복수 후보가 비슷한 설명력을 가진다.
- `UNEXPLAINED`: 게시 임계값을 넘는 후보가 없다.

## 5. 안정 ID 저장소

`issue_identity_registry`는 선택지가 아니라 **SQLite 단일 작성자 저장소**로 확정한다. JSON Lines는 동시성·원자성·유일성 보장이 약하므로 정본으로 사용하지 않는다.

- 소유자: AI Job3
- 쓰기 방식: 한 프로세스만 트랜잭션으로 작성
- 잠금: OS 파일 잠금과 SQLite 트랜잭션을 함께 사용; 단순 잠금 파일 존재 여부만으로 판단하지 않음
- 공개 ID: 양의 64비트 정수, 한 번 발급한 값은 재사용하지 않음
- 동일 사건: 기존 ID 유지
- 병합: 대표 ID 유지, 나머지는 alias로 기록
- 분할: 대표 하나만 기존 ID 유지, 나머지는 신규 ID 발급
- 감사: 발급·재사용·병합·분할을 append-only `identity_event`에 기록
- 백업: 복구 등급 A, 별도 위치 복사와 정기 복원 테스트
- 배포: release bundle에 읽기 전용 registry 스냅샷과 SHA-256 포함
- manifest: `identityRegistryVersion`과 snapshot checksum 기록

Job3 재실행은 현재 매핑을 읽고 필요한 신규 ID와 감사 이벤트만 트랜잭션으로 추가한다. registry를 잃으면 이전 ID를 안전하게 복원할 수 없으므로 원본 GDELT보다 우선순위가 높은 백업 대상이다.

## 6. 전달 계약과 API v6.1

### 6.1 `classet-handoff.v2`

v2에는 사건 고유 정보와 검증 상태만 전달한다. 구간 의존 순위 값은 전달하지 않는다.

- 신규 반입기는 v2만 받는다.
- 전환 시점 이전에 정상 반입된 v1 데이터와 이를 고정한 기존 Result는 읽기 전용으로 계속 조회할 수 있다.
- 전환 뒤 새로운 v1 파일 반입은 명시적으로 거절한다.
- `RULE_ONLY`는 내부 파이프라인·산술 fixture다. `PUBLISHED`로 승격하지 않고 제품 카탈로그 및 정밀도 수치에 포함하지 않는다.

### 6.2 API 응답 위치

구간 응답의 책임을 다음과 같이 고정한다.

| 위치 | 필드 |
| --- | --- |
| 응답 전체 | `dataStatus`, `matchMode`, 카탈로그 `coverage.startDate/endDate`, 사용된 버전 묶음과 `matchingPolicyVersion` |
| 각 구간 | `coverageStatus`, `attributionMode`, `issues[]` |
| 각 이슈 | `attributionScore`, `evidenceSignals[]`, `originWindow` |
| 이슈 상세 | `koreaConnection`, `firstTradableDate`, `kstEventTime`, 공개 가능한 검증 정보 |

`attributionMode`는 개별 이슈 필드나 정책 버전이 아니라 **귀인 정책의 구간별 판정 결과**다. 커버리지도 프론트가 날짜를 비교해 추론하지 않는다. Back이 각 구간에 대해 `COVERED`, `PARTIAL`, `OUT_OF_RANGE`를 계산하고, top-level `dataStatus`는 데이터셋 존재 여부만 `AVAILABLE` 또는 `NOT_AVAILABLE`로 표시한다. 데이터셋이 없으면 구간 `coverageStatus`는 `null`이며 프론트는 판정 결과를 표시만 한다.

제품 API는 `RULE_ONLY`를 정상 검증 모드로 노출하지 않는다. 필요하면 내부 디버그 응답에서만 볼 수 있다. 제품 이슈는 승인된 `MODEL_REVIEWED` 또는 향후 정의할 사람 검수 상태만 반환한다.

API v6.1의 명시적 변경 목록은 다음과 같다.

- `dataStatus`는 `AVAILABLE` / `NOT_AVAILABLE` 이진 계약 유지
- `coverage.startDate`, `coverage.endDate` 추가
- `matchMode`에 `ATTRIBUTION` 추가
- 구간에 `coverageStatus`, `attributionMode` 추가
- 구간의 `issues[]`에 온라인 산출값 `attributionScore`, `evidenceSignals[]`, `originWindow` 추가
- 이슈 상세에 `koreaConnection`, `firstTradableDate`, `kstEventTime` 추가
- `matchingPolicyVersion` 추가. 별도 `rankingPolicyVersion`은 만들지 않음
- 반입 계약을 `classet-handoff.v2`로 전환

ERD에는 최소한 `economic_issue.korea_connection`, `economic_issue.first_tradable_date`, `economic_issue.kst_event_time`, 내부 검증 상태와 `issue_dataset_version.producer_policy.identityRegistryVersion`을 저장한다. 구간별 점수와 순위는 Result 응답 산출값이며 이슈 정본 테이블에 영속 고유값처럼 저장하지 않는다.

### 6.3 버전 고정

Result 재현에 필요한 버전은 다음과 같다.

```text
financialDataVersion
calculationPolicyVersion
issueDataVersion
matchingPolicyVersion
```

`financialDataVersion`과 계산 정책은 백테스트 생성 때 고정한다. `matchingPolicyVersion`은 Result 생성 시 `DATE_OVERLAP_V1`로 고정하며, 후속 귀인 정책 Result에는 `ATTRIBUTION_V1`을 저장한다. `issueDataVersion`을 첫 이슈 조회에서 지연 고정하는 동안에도 저장된 `matchingPolicyVersion`을 바꾸지 않는다. 데이터 버전과 정책 버전 중 하나만 최신값으로 갈아끼우는 상태는 허용하지 않는다.

## 7. 커버리지와 데이터 상태

첫 정식 카탈로그는 2016-01-01부터 2025-12-31까지다. 2015년 백테스트는 실행할 수 있어도 뉴스 카탈로그 범위 밖일 수 있다.

- 구간 전체가 범위 안이고 필요한 월이 모두 게시됨: `COVERED`
- 일부 날짜 또는 월만 게시됨: `PARTIAL`
- 전체가 범위 밖: `OUT_OF_RANGE`
- 일부 불완전 구간이 있어도 데이터셋이 존재하면 top-level `dataStatus=AVAILABLE`; 불완전성은 구간 `coverageStatus=PARTIAL`로만 표현
- 데이터 미지원과 “지원 범위 안이지만 설명 후보 없음”을 구분한다. 후자는 `COVERED + UNEXPLAINED`다.

## 8. 검증 체계

### 8.1 Phase -1 고정 표본 게이트

같은 8개 아카이브를 수정 전후로 비교한다.

- 테마를 원소 단위로 파싱하고 `TAX_`만으로 경제 판정된 행 0건
- Spark 제목에 HTML unescape 적용
- 한국어 `계엄` 기대어 실제 매칭 1건 이상
- Python·Spark 정책 필드와 canonical URL diff 0건
- `PUBLISHABLE_CANDIDATE` 상위 20을 `ECONOMIC_RELEVANT`, `MARKET_CONTEXT_ONLY`, `IRRELEVANT`, `DUPLICATE`, `UNCERTAIN`으로 고정 라벨링
- 상위 20 `IRRELEVANT` 10% 이하
- 기존 필수 직접 경제 사건 회수 저하 없음

이는 일반 정밀도 주장이 아니라 `fixed-sample regression`으로 발표한다.

### 8.2 두 종류의 품질 테스트

1. `issue-detection regression`: 코로나, 계엄, 반도체 규제 등 고정 사건 창에서 회수·군집·KST·최초 거래 가능일을 검증한다.
2. `backtest-attribution goldset`: 엔진이 실제 생성한 구간만 사용해 Top 0~3, hard negative, `UNEXPLAINED`를 검증한다.

골드 포트폴리오는 다음 세 개다.

- A: KODEX 200 100%
- B: 주식 60% + 채권 40%
- C: 주식·채권·금·현금 각 25%

기간은 2020년, 2024-07-01~2024-12-31, 2025년, 2016-01-01~2025-12-31로 고정한다. 12개 백테스트에서 엔진이 만든 구간 중 최소 12개를 사람이 검토하고, 상승·하락·비사건 구간을 각각 최소 3개 포함한다.

### 8.3 Python–Java 동일성

- 동일 `ranking-policy.v1`, 동일 이슈 fixture, 동일 구간, 동일 포트폴리오를 사용한다.
- `market_context.v1` export와 버전 고정 Java 제공자의 날짜·가격·수익률이 합의한 오차 범위 안에서 일치해야 한다.
- 필수 필터, 점수 구성값, 반올림, 순위, 결과 모드 diff 0건이어야 한다.

## 9. 실행 일정

### 9.1 9월 22일 발표 전 필수

1. `TAX_`와 범용 부분문자열 경제 마커 수정
2. Spark 제목 HTML unescape 적용
3. Python·Spark URL 정규화 통일
4. Python–Spark diff와 회귀 테스트 작성
5. 같은 8개 아카이브 재실행 및 상위 20 고정 라벨 검토
6. 통과 후 12일 동일 시각 표본으로 그물 2 추가 회수 확인
7. 가능하면 Linux/HDFS에서 skip-write 없는 1회 실행

발표 전에는 Java 랭커, registry, API v6.1, 10년 카탈로그가 완료됐다고 말하지 않는다. 시연에 합성 fixture를 쓰면 화면에 합성 데이터임을 표시한다.

### 9.2 발표 후 후속 로드맵

| Phase | 예상 | 작업 | 종료 조건 |
| --- | --- | --- | --- |
| 0 | 1주 | handoff v2, registry, ranking policy, 버전 고정 시장 어댑터, 테스트 계약 | AI·Back 계약 승인 |
| 1 | 1주 | 탐지 회귀, 실제 엔진 구간 fixture, Python 참조 랭커 | 회귀 통과·Top 3 보고서 |
| 2 | 1주 | 1개월 연속 처리, 그물 2, 처리량·용량 측정 | 월간 품질·무결성 게이트 |
| 3 | 2주 | 2025 카탈로그, Java 랭커, Spring 반입·API | 2025 실제 구간 승인 |
| 4 | 이후 | 2016~2025 월별 순차 처리 | 월별 manifest와 10년 승인 |

## 10. 팀 합의 사항

### AI 담당이 Back 담당에게 요청할 것

1. Result의 `financialDataVersion`에 바인딩된 `PriceProvider`·`TradingCalendar`·`CashRateProvider` Spring 구현
2. CD91에서 콜금리로의 데이터·엔티티·정책·버전 마이그레이션 여부와 완료 버전
3. `classet-handoff.v2` importer와 이슈 evidence 저장 구조
4. `IssueCandidateSelector`·`IssueRanker` 및 요청 단위 시장 데이터 캐시
5. API v6.1의 구간별 커버리지·귀인 응답
6. `issueDataVersion`과 Result의 `matchingPolicyVersion` 정합성 보장
7. Python 검증용 `market_context.v1` export

### AI 담당이 제공할 것

1. 검증된 versioned issue bundle v2
2. `issue_identity_registry` 스냅샷·체크섬·manifest
3. `ranking-policy.v1` 공동 검토용 초안과 Python 참조 구현
4. 탐지 회귀 자료, 골드 이슈 근거, hard negative
5. Python–Spark 및 Python–Java diff 보고서

## 11. 완료 정의

### 발표 전 완료

- 세 후보 품질 버그가 코드와 테스트에서 수정됨
- 같은 8개 입력의 전후 비교와 고정 표본 라벨 존재
- Python–Spark 정책 필드 diff 0건
- 그물 2가 그물 1에서 놓친 유효 경제 후보를 실제로 추가 회수함

### 제품 완료

- 안정 ID 신규·재사용·병합·분할·복원 테스트 통과
- 금융 버전 재발행 후에도 과거 Result 재조회 결과 불변
- Python–Java 점수·순위·모드 diff 0건
- 2025년 실제 구간 Top 0~3 사람 검토 통과
- 2016~2025 실제 구간 Top 0~3 사람 검토 통과
- `RULE_ONLY`가 제품 게시와 정밀도 수치에 포함되지 않음
- 범위 밖, 부분 범위, 설명 없음이 서로 다른 상태로 반환됨

## 12. 최종 결정

v7.3의 핵심 제안인 “AI 카탈로그에서 시장 수익률을 제거하고 Spring이 Result의 금융 데이터로 계산한다”는 채택한다. 다만 현 코드에는 Spring 제공자 구현이 없으므로 버전 고정 어댑터를 선행 구현하며, 현금에는 `CashRateProvider`를 별도로 사용한다. registry는 SQLite로 확정하고, API에서는 구간 레벨 필드·서버 커버리지 판정·RULE_ONLY 비공개·버전 원자 고정을 적용한다.

지금 실행 순서는 변하지 않는다. **`TAX_` 수정 → HTML unescape → URL 정규화 → diff → 같은 8개 아카이브 재실행 → 고정 표본 판정 → 12일 그물 2 검증**이다. 이 결과가 통과된 뒤에만 랭커·registry·API 구현으로 넘어간다.
