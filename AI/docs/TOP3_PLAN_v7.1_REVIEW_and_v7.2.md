# v7.1 「Top 3 계획 수정안」 검토와 v7.2 최종 델타

> **대체됨:** 최종 실행 기준은 `BACKTEST_INTERVAL_NEWS_TOP3_FINAL_PLAN.md`다. 이 문서는 설계 변천 기록으로만 보관한다.

검토일: 2026-09-09  
검토 대상: `BACKTEST_INTERVAL_NEWS_TOP3_PLAN_v7.md`, `TOP3_PLAN_v7_REVIEW_and_v7.1.md`  
코드 근거: Spark `candidate_policy.py`·`parse_filter.py`, 뉴스 `publisher.py`·`query.py`·`news.py`, Back `IssueMatcher`, `data-backfill`

## 1. 최종 판정

**v7.1의 핵심 진단은 맞지만 그대로 실행하지는 않는다.** Phase −1을 최우선으로 둔 판단, 발표 전·후 범위 분리, 서비스가 AI를 실시간 호출하지 않는 구조, Python–Java 교차검증, 용어 통일, 골드셋 포트폴리오 고정은 채택한다.

다만 v7.1에는 다음 새 문제가 있다.

1. `marketTimeAlignment`를 사건 고유 오프라인 값이라고 하면서 구간 방향·종료일로 계산하도록 정의했다.
2. 중복과 모호성을 점수 감점으로 처리해 순위 규칙이 순환적이다.
3. 현재 제목 기반 결정적 해시가 버전 간 동일 사건 ID를 보장한다고 과대평가했다.
4. v7의 구간 시작 전 3거래일 선행 탐색이 `IssueMatcher` 사전 선별 과정에서 사라졌다.
5. `daily_returns.csv` 계약에 단위·달력·결측·정책 버전이 없고, Back에는 아직 콜금리가 아니라 CD91이 구현돼 있다.
6. 발표 전 Python 랭커를 만든다고 해놓고 실제 Phase 표에서는 발표 후로 배치했다.
7. Phase −1 게이트인 “연예·관광·과거사 0건”은 라벨 기준이 아니며 관광처럼 실제 경제 영향이 있는 사건까지 일괄 배제할 수 있다.
8. `koreaScope`는 기사 수집 범위인데 이를 사건의 한국 영향 강도로 직접 사용했다.
9. 알려진 사건 회귀 창과 실제 엔진이 산출한 백테스트 구간이 섞여 있다.
10. 전달 파일에 `evidence`를 추가한다고 했지만 현재 publisher·검증기·Spring 계약 변경 작업이 일정에 반영되지 않았다.

v7.2는 위 열 가지를 수정한다. 이 문서는 v7.1 위에 덧씌우는 최종 델타이며, 명시적으로 수정하지 않은 v7.1 내용은 유지한다.

---

## 2. 코드로 확인된 v7.1의 올바른 지적

### 2.1 `TAX_` 경제 마커는 실제 버그다

현재 `ECONOMY_THEME_MARKERS`에는 `TAX_`가 있고 Spark와 Python 모두 테마 원소가 아니라 전체 문자열의 부분문자열로 판정한다.

2024-11-11 00:00 UTC English GKG 841행을 다시 계산한 결과는 다음과 같다.

```text
TAX_ 포함 행                         630
ECON_ 부분문자열 포함 행             148
ECON_으로 시작하는 실제 테마 보유 행 100
TAX_는 있고 ECON_ 시작 테마는 없는 행 531
```

`TAX_`는 taxation이 아니라 GDELT taxonomy 접두사다. `TAX_ECON_PRICE` 같은 값 때문에 `ECON_` 부분문자열 검사도 오염된다. 따라서 **테마를 `;`로 나누고 각 `THEME,offset`의 THEME 값에 대해 허용된 접두사·정확값을 검사해야 한다.** `TAX_`, 범용 `FINANCIAL`, 검증되지 않은 `TRADE_`는 허용 목록에서 제거하고 실제 경제 테마를 명시한다.

### 2.2 제목 HTML 엔티티 미해제도 실제 버그다

Python 참조의 `clean_title()`은 `html.unescape`를 수행하지만 Spark `normalize_gkg()`는 태그와 공백만 제거한다. 같은 841행에서 제목에 숫자형 HTML 엔티티가 있는 행이 40건이었다. Translingual에서는 영향이 더 크다.

이 버그는 다음을 동시에 망친다.

- 한국어 기대어 매칭
- 비영어 제목 기반 경제어 매칭
- 제목 정규화와 군집
- Python–Spark diff

제목 한 컬럼에 한정한 unescape UDF를 허용한다. 필터·집계 전체를 Python UDF로 옮기지 않는다.

### 2.3 URL 정규화 불일치도 먼저 고쳐야 한다

Spark는 현재 URL 전체를 소문자로 바꾸지만 Python 참조는 scheme·host만 소문자로 만들고 추적 파라미터를 제거·정렬한다. 이 차이는 중복 기사 수와 군집 결과를 바꾸므로 랭커 이전에 diff 0건을 만들어야 한다.

### 2.4 온라인 AI 호출 금지와 Java 랭커 방향은 맞다

현재 시스템 원칙은 사용자 요청 중 외부 데이터 API나 AI 서버를 호출하지 않는 것이다. 포트폴리오별 결과는 사용자마다 달라지므로 최종 순위 계산은 Spring/Java의 순수 함수가 맡고, Python은 참조 구현으로 두는 방향이 맞다.

---

## 3. v7.1에서 다시 수정할 문제

### R1. `marketTimeAlignment`는 사건 고유값이 아니다

v7.1은 `marketTimeAlignment`를 AI가 오프라인으로 저장한다고 했다. 그러나 같은 절에서 다음을 요구한다.

- 상승·하락 구간 방향과 비교
- 임의의 백테스트 구간 종료 이후 관측 제외
- 사건 후 1·3·5거래일 중 사용할 기간 선택

이 값은 백테스트 구간이 정해져야 계산할 수 있다. 같은 사건도 2025년 단독 백테스트와 10년 백테스트에서 구간 경계와 유형이 다르므로 하나의 고정 점수가 될 수 없다.

**수정:** AI는 점수가 아니라 관측 가능한 원시 반응 벡터를 저장한다.

```json
{
  "marketReactionEvidence": {
    "financialDataVersion": "...",
    "observations": [
      {
        "assetClass": "EQUITY",
        "horizonTradingDays": 1,
        "startDate": "2024-12-04",
        "endDate": "2024-12-04",
        "cumulativeReturn": -0.0144
      }
    ]
  }
}
```

Spring `IssueRanker`가 해당 관측의 날짜가 구간 안에 있는지 확인한 뒤 `marketTimeAlignment`를 계산한다. 사건 고유 오프라인 값은 `issueImportance`, `koreaTransmissionStrength`, `sourceReliability`, 사건 시각과 최초 거래 가능일까지만 둔다.

### R2. 중복과 모호성은 감점 항목이 아니다

`duplicatePenalty`는 같은 사건을 이미 군집했다면 원칙적으로 발생하면 안 된다. 중복 후보를 점수만 낮추면 두 복제본이 모두 Top 3에 남을 수 있다. `ambiguityPenalty`도 1·2위 차이가 작다는 이유로 두 점수를 다시 낮추면 순위와 판정이 서로를 참조한다.

**수정된 순서:** 

```text
후보 조회
→ 필수 조건 필터
→ issueFamilyKey 기준 hard dedup
→ 각 후보 독립 점수 계산
→ 결정적 정렬
→ 임계값 미달 제거
→ Top 3
→ 1·2위 margin으로 attributionMode만 판정
```

- 중복은 hard constraint로 제거한다.
- 모호성은 점수를 바꾸지 않고 `SINGLE_DOMINANT`와 `MULTIPLE_PLAUSIBLE`을 고르는 데만 사용한다.
- 최고 점수가 게시 임계값보다 낮으면 `UNEXPLAINED`다.

### R3. 제목 해시는 안정적인 사건 식별자가 아니다

현재 `to_draft()`는 `eventStartDate|eventType|normalizedTitle`의 SHA-256 앞 13자리를 정수로 바꾼다. 같은 입력에서는 결정적이지만 다음 상황에서는 동일 사건의 ID가 바뀐다.

- 대표 기사 제목 변경
- 한국어 번역 제목 변경
- 다국어 군집 병합
- 사건 시작일 보정
- eventType 정책 변경

따라서 “연도별 처리여도 같은 사건이면 같은 ID”는 현재 코드로 보장되지 않는다. `aliasIssueIds[]`만 추가해도 이전 ID와 새 ID를 누가 결정하는지 해결되지 않으며 현재 공개 publisher가 해당 필드를 내보내지도 않는다.

**수정:** 게시 전 단계에 작은 영속 `issue_identity_registry`를 둔다.

```text
새 군집
→ 이전 카탈로그의 source URL·story key·날짜·유형·핵심 엔티티와 대조
→ 동일 사건이면 기존 issueId 재사용
→ 신규 사건이면 새 ID 발급 후 registry 저장
→ 병합 시 기존 primary ID 유지 + 내부 alias 매핑
→ 분할 시 대표 사건 하나만 기존 ID 유지, 나머지는 신규 발급
```

결정적 해시는 신규 후보의 `provisionalIssueKey`와 빠른 대조에 사용한다. 공개 `issueId`의 안정성은 registry와 merge/split 정책이 보장한다. 해시 충돌 검사도 발급 단계에 포함한다.

### R4. 설명 후보는 기존 `IssueMatcher`만으로 선별할 수 없다

v7은 구간 시작 전 3거래일 사건을 `PRE_INTERVAL_TRIGGER`로 허용했다. 기존 `IssueMatcher`는 구간과 날짜가 직접 겹치는 이슈만 남기므로 이를 사전 선별기로 그대로 사용하면 선행 사건이 사라진다.

**수정:** 두 조회를 구분한다.

```text
period_issue_match:
  기존 intervalStart ~ intervalEnd 날짜 겹침

period_attribution:
  previousTradingDay(intervalStart, 3) ~ intervalEnd 후보 조회
  + firstTradableDate <= intervalEnd 필수
```

`IssueRanker`는 확장된 후보 창을 직접 받거나 `IssueCandidateSelector`를 별도로 사용한다. 기존 `IssueMatcher`의 의미를 몰래 바꾸지 않는다. 선행 탐색 3거래일은 `rankingPolicyVersion`에 포함한다.

### R5. 시장 맥락 파일 계약이 부족하고 현금 금리 구현도 불일치한다

v7.1의 `daily_returns.csv(date, equityReturn, bondReturn, goldReturn, callRate)`만으로는 다음이 불명확하다.

- 수익률이 소수인지 퍼센트인지
- 종가 기준인지 수정종가 기준인지
- 현금 값이 금리 수준인지 일수익률인지
- 결측과 전일 채움 여부
- 어떤 거래일 달력과 계산 정책을 사용했는지
- 파일과 백테스트 Result의 금융 버전이 같은지

또한 현재 Back `data-backfill`과 DB는 `cd91_rate`를 사용한다. AI 수집기는 ECOS `817Y002:010101000` 콜금리를 수집하지만 Back 구현에는 아직 반영되지 않았다. 팀이 콜금리로 합의했다는 것과 코드가 변경됐다는 것은 다르다.

**수정:** `market_context.v1` manifest와 데이터를 함께 전달한다.

```text
manifest.json
  schemaVersion
  financialDataVersion
  calculationPolicyVersion
  tradingCalendarVersion
  timezone=Asia/Seoul
  returnUnit=DECIMAL
  equityPriceBasis
  cashSeriesCode
  cashValueType
  missingValuePolicy
  rowCount
  sha256

daily_returns.csv
  date
  equity_return
  bond_return
  gold_return
  cash_daily_return
```

행은 BacktestEngine이 실제 사용한 거래일 축과 동일해야 한다. `cash_daily_return`은 합의된 콜금리와 동일한 일수 계산 정책으로 변환된 값이어야 한다. 변환 전 연율을 함께 보낼 필요가 있으면 단위가 명시된 별도 열로 둔다.

상태는 다음처럼 기록한다.

```text
market_context export          NEW_BACK_CONTRACT
Back call-rate migration       PENDING_BACK_CHANGE
AI call-rate observation       AVAILABLE_NOT_SERVICE_ACTIVE
KOSDAQ/sector/USD-KRW          OPTIONAL_FUTURE
```

Back 변경이 완료되기 전에는 CD91과 콜금리를 섞은 파일로 시장 정합 점수를 만들지 않는다.

### R6. 발표 전 Python 랭커 일정이 서로 충돌한다

v7.1 §4.1은 발표 전 추가 항목에 Python 참조 랭커와 fixture 출력을 포함하지만 §4.8은 Python 랭커를 발표 후 Phase 1에 둔다. 시장 맥락 계약과 가중치 정의도 발표 후 Phase 0이므로 발표 전에 정확한 참조 구현을 완성할 입력이 없다.

**수정:** 발표 전 필수 작업에서 랭커 구현을 뺀다.

- 발표 전 필수: Phase −1, 같은 8개 아카이브 재측정, 12일 그물 2 표본, 가능하면 Linux/HDFS 1회.
- 발표 전 선택: 고정된 합성 fixture 한 건으로 점수 계산 예시만 문서화. 제품 정확도나 연결 완료 증거로 사용하지 않음.
- 발표 후 Phase 0: 시장 맥락·식별자·점수 정책 계약 확정.
- 발표 후 Phase 1: Python 참조 랭커 구현과 실제 구간 보고서.

핵심 파서가 불량인 상태에서 발표용 랭커를 병행 구현하지 않는다.

### R7. Phase −1 게이트는 뉴스 종류가 아니라 라벨로 판정해야 한다

“연예·관광·과거사 0건”은 너무 거칠다. 관광 정책·항공 수요·전쟁 과거사에서 비롯된 현재 배상 정책처럼 경제 영향이 있는 예외가 존재할 수 있다. 반대로 경제라는 단어가 있어도 당일 시장과 무관할 수 있다.

**수정된 게이트:** 같은 8개 아카이브의 고정 상위 후보를 사람이 다음으로 라벨링한다.

```text
ECONOMIC_RELEVANT
MARKET_CONTEXT_ONLY
IRRELEVANT
DUPLICATE
UNCERTAIN
```

Phase −1 통과 조건:

- Python–Spark 정책 필드 diff 0건
- `TAX_`만으로 `themeEconomy=true`가 된 행 0건
- HTML 해제 후 한국어 `계엄` 기대어 실제 매칭 1건 이상
- `PUBLISHABLE_CANDIDATE` 상위 20의 `IRRELEVANT` 10% 이하
- `CONTEXT_WATCH` 단독 후보는 게시 상위 20과 분리
- v4가 잡은 필수 직접 경제 사건의 회수 저하 없음

표본이 작으므로 이 수치를 일반 정밀도로 발표하지 않고 `fixed-sample regression`으로 표시한다.

### R8. `koreaScope`와 한국 경제 영향 강도는 같은 값이 아니다

`KOREAN_SOURCE`는 한국 매체가 작성했다는 뜻이지 사건이 한국에 영향을 줬다는 뜻이 아니다. 한국 매체가 쓴 미국 지역 뉴스에 일률적으로 0.8을 주면 다시 오탐이 증가한다. `DIRECT_GEO`도 기사 어딘가에 한국이 언급됐다는 수집 메타데이터일 뿐 사건 중심지가 한국이라는 보장이 없다.

**수정:** 기사 수준 `koreaScope`와 이슈 수준 `koreaConnection`을 분리한다.

```text
koreaScope (기사 수집 메타데이터)
  DIRECT_GEO / KOREAN_SOURCE / GLOBAL

koreaConnection (검증된 이슈 의미)
  DOMESTIC_DIRECT
  GLOBAL_TRANSMISSION
  CONTEXT_ONLY
  NONE
```

`koreaTransmissionStrength`는 `koreaConnection`, 확인된 경제 채널, 주요 행위자·지역 근거로 계산한다. 출처가 한국 매체라는 사실만으로 점수를 주지 않는다.

중요도 백분위는 다음처럼 보완한다.

- `DOMESTIC_DIRECT`, `GLOBAL_TRANSMISSION`, `CONTEXT_ONLY`를 별도 기준 집단으로 계산
- 일·스트림·언어별 전체 수집량을 보정
- 상대 백분위와 함께 최소 독립 매체 수·절대 기사 수를 요구
- raw count와 percentile을 모두 보관

상대 백분위만 사용하면 작은 집단의 사소한 사건도 항상 상위 1%가 되는 문제를 막는다.

### R9. 사건 회귀 테스트와 백테스트 Top 3 테스트를 분리한다

2024년 계엄이 임의의 포트폴리오·기간에서 반드시 MDD·DOWN20·UP20으로 선택된다는 보장은 없다. 실제 엔진 구간만 사용한다는 원칙과 계엄을 반드시 회귀 검사한다는 요구를 한 테스트에 섞으면 테스트가 불안정해진다.

**수정:** 테스트 모음을 둘로 나눈다.

1. `issue-detection regression`: 코로나, 계엄, 반도체 규제처럼 날짜를 고정한 사건 창. 후보 회수·군집·KST·다음 거래일을 검증한다.
2. `backtest-attribution goldset`: 포트폴리오와 기간을 고정하고 BacktestEngine이 실제 생성한 구간만 사용한다. Top 3 관련성과 `UNEXPLAINED`를 검증한다.

계엄이 실제 엔진 구간에 포함되면 두 테스트가 겹칠 수 있지만 이를 전제로 하지 않는다.

### R10. `issues.json` 필드 추가는 스키마·코드 변경이다

현재 `publisher._public_issue()`는 공개 필드를 명시적으로 다시 구성하므로 draft에 `evidence`를 넣어도 `issues.json`에서 제거된다. 기존 `IssueRef`도 ID·시작일·종료일·score만 가진다.

**수정:** 단순 필드 추가가 아니라 다음을 하나의 계약 변경 묶음으로 계획한다.

- `classet-handoff.v2` 또는 호환 가능한 issue schema 정의
- publisher 공개 필드 추가
- Python validation과 fixture 갱신
- Back importer·DB 저장 구조 갱신
- Java `IssueEvidence`·`IssueRanker` DTO 추가
- API 7.5 응답 스키마 갱신
- 이전 `classet-handoff.v1` 읽기 또는 명시적 거절 정책

`RULE_ONLY` 산출물은 `verification.status=PUBLISHED`가 아니므로 현재 `query.py`에서 자동 제외된다. 이는 유지한다. RULE_ONLY 데이터는 파이프라인·랭커 산술 검증에만 쓰고 제품 Top 3 정밀도 지표에는 포함하지 않는다.

---

## 4. v7.2 확정 아키텍처

```text
[오프라인 AI/Data]
GDELT → Spark 후보 → story cluster → issue 후보 → 검증
  → issue 고유 evidence
       issueImportance
       koreaConnection / transmissionStrength
       sourceReliability
       kstEventTime / firstTradableDate
       marketReactionEvidence(raw d1/d3/d5 observations)
  → issue identity registry로 안정 ID 부여
  → versioned issues bundle v2

[온라인 Spring/Java — 외부 AI 호출 없음]
ResultInterval + interval assets/contribution
  → IssueCandidateSelector(시작 전 3거래일~종료일)
  → hard eligibility
  → issueFamilyKey hard dedup
  → IssueRanker가 구간 의존 점수 계산
  → threshold + deterministic sort
  → Top 0~3 + attributionMode

[교차검증]
동일 ranking-policy.json + 동일 fixture
  → Python reference
  ↔ Java IssueRanker
  → 필드·점수·순위 diff 0건
```

### 점수 계산 주체

| 항목 | 저장/계산 위치 | 비고 |
| --- | --- | --- |
| `issueImportance` | AI 오프라인 | 의미 집단별 상대값 + 절대 최소치 |
| `koreaTransmissionStrength` | AI 오프라인 | 검증된 `koreaConnection` 기반 |
| `sourceReliability` | AI 오프라인 | 출처 정책 버전 포함 |
| `marketReactionEvidence` | AI 오프라인 저장 | 점수가 아닌 날짜 포함 원시 반응 벡터 |
| `marketTimeAlignment` | Spring 온라인 | 구간 방향·종료일 적용 |
| `portfolioAssetRelevance` | Spring 온라인 | 관련 자산과 기여도 크기 |
| `directionConsistency` | Spring 온라인 | 관측 반응과 구간 자산 움직임의 부호 비교 |
| 중복 제거 | Spring 온라인 hard filter | 감점 아님 |
| `attributionMode` | Spring 온라인 후처리 | 임계값·Top1 margin 기준 |

`portfolioAssetRelevance`는 기여도의 절대값을 사용하므로 방향을 설명하지 않는다. 방향 일치는 별도 `directionConsistency`로 계산한다.

---

## 5. 기간 범위 확정

첫 정식 카탈로그 범위는 사용자가 요구한 **2016-01-01 ~ 2025-12-31**로 유지한다. Back이 2015-03-02부터 실행 가능하더라도 이슈 카탈로그가 준비되지 않은 2015년은 다음처럼 정직하게 반환한다.

```text
coverage.startDate=2016-01-01
coverage.endDate=2025-12-31
coverage.complete=<실제 월별 완료 여부>
issues=[]
dataStatus=PARTIAL_COVERAGE
coverage.note=해당 백테스트 구간은 현재 이슈 카탈로그 범위 밖입니다.
```

2015년 확장은 후속 작업이다. 확장할 경우 시작일은 금융 데이터와 뉴스 데이터가 함께 존재하는 `max(backtestSupportedStart, gdeltAvailableStart)`로 정하며, 현재 계약 기준 후보는 2015-03-02다. GDELT 시작일만 보고 2015-02-19로 확장하지 않는다.

---

## 6. 수정된 일정과 게이트

### 발표 전 — 기존 v5·v6 일정 유지

| 우선순위 | 작업 | 완료 증거 |
| --- | --- | --- |
| P0 | `TAX_`·범용 마커 수정, HTML unescape, canonical URL 통일 | 같은 8개 아카이브 v5 결과 비교 |
| P0 | Python–Spark diff 도구 | 정책 필드 diff 0건 |
| P0 | 고정 표본 상위 20 라벨 | Phase −1 게이트 표 |
| P0 | 12일 동일 시각 표본으로 그물 2 발화 | 그물 1 미통과 추가 회수 사례 |
| P1 | Linux/HDFS 무 skip-write 1회 | Parquet·HDFS 크기·재실행 결과 |
| 선택 | 합성 fixture 점수 예시 | 후속 설계 표시, 제품 증거 아님 |

Phase −1이 실패하면 랭커·1개월·1년 확장 작업을 시작하지 않는다.

### 발표 후

| Phase | 기간 | 작업 | 게이트 |
| --- | --- | --- | --- |
| 0 | 1주 | `market_context.v1`, `issue_identity_registry`, `ranking-policy.v1`, 두 테스트 모음, handoff v2 계약 | AI·Back 계약 승인 |
| 1 | 1주 | 코로나·계엄 탐지 회귀, 실제 엔진 구간 fixture, Python 랭커 | 탐지 회귀 통과, Top 3 보고서 |
| 2 | 1주 | 1개월 연속 처리·그물 2·성능·용량 | 월간 무결성·품질 게이트 |
| 3 | 2주 | 2025년 카탈로그, Java `IssueRanker`, Python diff, Spring 반입 | 2025년 실제 구간 승인 |
| 4 | 이후 | 2016~2025 월별 순차 처리 | 월별 manifest, 10년 Top 3 승인 |
| 5 | Phase 3 병행 | Front 설명·근거·불확실성 표시 | fixture/실데이터 표시 구분 |

GMS 키가 없으면 `RULE_ONLY`로 구조와 산술만 검증한다. 의미 품질 게이트와 게시 승인은 `MODEL_REVIEWED` 또는 사람이 근거를 검수한 제한 골드 이슈로만 수행한다.

---

## 7. 골드셋과 포트폴리오

v7.1의 포트폴리오 세 종류를 채택한다.

```text
A: 주식 100% (KODEX 200)
B: 주식 60% + 채권 40%
C: 주식·채권·금·현금 각 25%
```

기간은 다음 네 종류로 고정한다.

```text
2020년
2024-07-01 ~ 2024-12-31
2025년
2016-01-01 ~ 2025-12-31
```

3×4=12개 백테스트를 실행하고, 엔진이 산출한 병합 구간 중 최소 12개를 사람이 검토한다. 하락·상승·비사건 구간이 각각 최소 3개 포함돼야 한다.

fixture 파일명에는 다음을 포함한다.

```text
<period>_<portfolio>_<financialDataVersion>_<calculationPolicyVersion>.json
```

골드셋에는 이슈 제목만 기록하지 않고 다음을 함께 기록한다.

- 반드시 Top 3에 들어야 하는 지배적 이슈
- 들어갈 수 있는 복수 설명 후보
- 들어가면 안 되는 hard negative
- 판단 근거 출처
- 검토자와 검토 시각
- `SINGLE_DOMINANT`, `MULTIPLE_PLAUSIBLE`, `UNEXPLAINED` 기대값

---

## 8. v7.2 완료 조건

### Phase −1 완료

- `TAX_`·HTML 엔티티·canonical URL 문제가 코드와 테스트에서 수정됨
- 같은 8개 아카이브 전후 비교표 존재
- Python–Spark diff 0건
- 게시 후보 상위 20의 고정 표본 회귀 기준 통과
- 그물 2의 실제 추가 회수 사례 존재

### Top 3 설계 완료

- 오프라인 고유 evidence와 온라인 구간 점수가 분리됨
- pre-interval 3거래일 후보 조회가 테스트됨
- 중복은 hard dedup, 모호성은 mode 판정으로 구현됨
- 시장 맥락 manifest에 단위·달력·버전·결측 정책이 있음
- Call rate와 CD91 중 활성 서비스 계열이 하나로 일치함
- 안정 ID registry의 신규·재사용·병합·분할 테스트가 있음
- Python과 Java의 점수·순위 diff 0건

### 제품 완료

- 2025년 실제 백테스트 구간별 Top 0~3 검토 통과
- 2016~2025 실제 백테스트 구간별 Top 0~3 검토 통과
- RULE_ONLY 결과가 제품 게시·정밀도 수치에 포함되지 않음
- 카탈로그 범위 밖 요청이 빈 정상 결과와 coverage 설명을 반환함
- 같은 Result의 `issueDataVersion`, `financialDataVersion`, `rankingPolicyVersion`이 재조회에도 고정됨

---

## 9. 바로 실행할 작업

지금은 랭커를 만들지 않는다. 다음 순서만 수행한다.

1. 테마를 원소로 파싱하고 `TAX_`·범용 부분문자열 마커를 제거한다.
2. Spark 제목에 `html.unescape`를 적용한다.
3. Spark와 Python URL 정규화를 일치시킨다.
4. Python–Spark diff 도구와 회귀 테스트를 만든다.
5. 같은 8개 아카이브를 `three-net-v5`로 재실행한다.
6. 상위 후보를 고정 라벨로 검토하고 v4→v5 비교표를 작성한다.
7. 통과 후 12일 동일 시각 표본으로 그물 2를 확인한다.

이 결과가 나온 뒤에만 `ranking-policy.v1`의 가중치와 Java `IssueRanker` 범위를 확정한다.

## 10. 한 문단 결론

v7.1은 깨진 필터 위에 랭커를 세우지 말아야 한다는 핵심을 정확히 짚었다. 그러나 시장 정합 점수를 오프라인 고유값으로 본 것, 제목 해시를 안정 ID로 간주한 것, 선행 사건을 기존 날짜 매처로 찾으려 한 것, CD91과 콜금리의 구현 차이를 생략한 것은 수정이 필요하다. v7.2는 AI가 사건 고유 근거와 날짜가 포함된 시장 반응 벡터를 오프라인으로 만들고, Spring이 실제 백테스트 구간과 포트폴리오를 기준으로 최종 점수를 계산하도록 경계를 확정한다. 지금 당장은 `TAX_`·HTML 엔티티·URL 정규화·diff부터 고치고 같은 8개 파일을 재측정한다.
