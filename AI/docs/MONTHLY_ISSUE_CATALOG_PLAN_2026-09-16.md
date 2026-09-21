# 장기 이슈 카탈로그 계획 — 봉인 holdout과 비용 제약을 포함한 다연도 검증 (2026-09-16, 4판)

작성일: 2026-09-16
브랜치: `feat/S15P21A607-167-paired-validation`
상태: **검증 계획. 봉인 holdout·비용 임계값·coverage 등급을 동결하기 전에는 Phase 1을 시작하지 않는다.**
관련: [11년 실행 계획](ELEVEN_YEAR_BACKTEST_EXECUTION_PLAN_2026-09-16.md), [비용 게이트](GMS_MAJOR_NEWS_COST_GATE_2026-09-15.md), [짝비교 계획](PAIRED_VALIDATION_PLAN_S15P21A607-167_2026-09-16.md), [TOP3 최종 계획](BACKTEST_INTERVAL_NEWS_TOP3_FINAL_PLAN.md)

## 0. 결론

현재 가장 큰 위험은 이슈가 너무 많이 생성되는 것이 아니라, **시대와 사건 유형에 따라 필요한 뉴스가 BigQuery·Spark 앞단에서 아예 사라지는 것**이다.

2024-12-03 표본은 BigQuery → HDFS → Spark → AI → Back → 화면의 E2E 연결과 지정학 사건의 중복 양상을 확인하는 데는 유효하다. 그러나 그 표본만으로 장기 카탈로그의 recall, 연간 적정 건수, reducer 정확도를 승인할 수 없다. 실제 코드에서 AI는 `CORPORATE_GOVERNANCE`를 판정할 수 있지만 Spark의 경제 어휘·전파 채널에는 상법·주주권·이사 의무·자사주 같은 지배구조 어휘가 충분히 없다. 따라서 상법 개정·지배구조 개선 뉴스는 AI가 판단하기 전에 탈락할 수 있다.

이에 따라 작업 순서를 다음과 같이 고정한다.

```text
시장 사건 분류체계와 시기별 어휘 사전
  → 여러 연도·사건 유형의 필수 보존 goldset
  → BigQuery·Spark 단계별 recall 검증 및 정책 보완
  → 소수 후보의 AI 품질·비용 검증
  → pre-GMS 중복 축소 검증
  → 연 9/12/18건 비교
  → 1년 rehearsal
  → 11년 생산
```

연 12건·월 최대 3건은 **비교할 후보 정책**일 뿐 현재 운영 기본값이 아니다. 필수 사건 recall을 통과하기 전에 총량부터 줄이지 않는다.

3판의 방향은 유지하되 검증 구조를 다음처럼 고친다.

- 개발용 tuning set과 **봉인 holdout**을 분리한다. holdout은 규칙과 임계값을 동결한 뒤 한 번만 연다.
- recall만 높이고 비용이 폭증하는 정책을 막기 위해 negative 통과율과 전체 잔존율을 결합 게이트로 둔다.
- registry는 production release 전체에서 freeze한다. 연도별로 다른 registry를 쓴 결과를 하나의 11년 release로 비교하지 않는다.
- 연도별 source coverage 등급에 따라 `FULL`, `LIMITED`, `UNSUPPORTED`를 판정하며, 데이터가 부족하면 뉴스 지원 기간을 줄인다.
- reducer는 실제 중복 호출을 충분히 줄일 때만 도입하고, 효과가 없으면 **도입하지 않는 것**을 정상 결론으로 인정한다.

## 1. 2판을 폐기한 이유

### 1.1 2024년 12월에 과적합됐다

2판은 계엄 관련 2024-12-03 표본과 2024년 기준 카탈로그에 과도하게 의존했다. 그 결과 다음 질문에 답하지 못했다.

- 금리·환율·무역이 아닌 기업지배구조 사건도 살아남는가?
- 2017·2020·2022·2026처럼 GDELT 필드와 기사 작성 관행이 다른 시기에도 같은 정책이 동작하는가?
- 시장에 필요한 사건이 BigQuery에서 빠진 것인지, Spark에서 빠진 것인지, AI가 거절한 것인지 구분할 수 있는가?

2024-12-03의 계엄 키워드 intake cluster 81개가 모두 `GEOPOLITICAL_RISK`였다는 사실은 해당 사건의 중복 실험 자료일 뿐이다. 모든 사건 유형의 대표 표본도 아니고, 81개를 적은 수로 줄였다는 것만으로 reducer 성공을 말할 수도 없다.

### 1.2 연 단위 실행이 중복을 자동 해결한다는 주장은 틀렸다

`issue_family.py`의 실제 병합 조건은 실행 범위보다 엄격하다.

- `DAILY`: 시작일과 종료일이 완전히 같아야 한다.
- `MULTI_DAY`·`STRUCTURAL`: 기간이 겹쳐야 한다.
- `eventType`, `primaryChannel`, 제목 유사도와 anchor 조건도 통과해야 한다.

따라서 같은 사건을 1년치 한 실행에 넣어도 날짜·유형·제목이 다르면 병합되지 않는다. 연 단위 실행은 월별 실행보다 비교 기회를 늘릴 뿐, 중복 해결책이 아니다.

### 1.3 Back이 최종적으로 좋은 3건을 골라 준다는 전제도 없다

현재 Back에는 `IssueRanker`가 없다. `IssueMatcher`는 날짜 겹침 일수 → 저장된 `score` → `issueId` 순으로 최대 3건을 고른다. `ResultIssueService`도 날짜로 매칭한다고 명시한다. Back에는 `issueFamilyKey` 기반 중복 제거도 없다.

따라서 앞단에서 필수 사건을 버리거나 같은 사건을 여러 ID로 내보내면 현재 화면 품질에 그대로 반영된다.

### 1.4 기준 카탈로그를 같은 정책으로 만드는 것은 순환 검증이다

월 상한과 같은 정렬 규칙으로 만든 “큰 카탈로그”를 기준으로 두고 연 9/12/18건을 비교하면, 사람에게 필요한 사건을 보존했는지가 아니라 **같은 정책의 자기 출력을 얼마나 보존했는지**만 측정한다. 2024년 게시 family 36건을 먼저 만드는 2판의 고비용 실험은 중단한다.

## 2. 코드에서 확인한 현재 상태

| 구간 | 확인된 상태 | 의미 |
| --- | --- | --- |
| BigQuery 사전 필터 | Python 정책의 필요조건을 SQL 상위집합으로 옮기는 실험 완료 | 전송량은 줄일 수 있으나 어휘 정책 누락은 그대로 복제될 수 있음 |
| Spark 후보 정책 | `ECONOMY_TERMS`, `TRANSMISSION_TERMS`, `WATCH_CHANNELS` 중심 | 지배구조 어휘와 독립 채널이 부족함 |
| AI relevance | `CORPORATE_GOVERNANCE`를 상법·이사 의무·주주권·배당·자사주·지배구조로 정의 | AI가 처리할 능력은 있으나 앞단에서 도달하지 못할 수 있음 |
| family 병합 | 엄격한 구조·날짜·유형·채널·제목·anchor 조건 | 실행 범위를 늘려도 자동 병합되지 않음 |
| Back 선택 | `DATE_OVERLAP`, 최대 3건 | 가격 반응 기반 ranker와 family dedup은 미구현 |
| 엔진 기간 | 기본 상한 `2026-07-31` | 이후 2026 사건 검증에는 금융 데이터 범위 확장이 별도 필요 |

핵심 결함은 **뒤 단계가 지원하는 사건 유형을 앞 단계의 고정 어휘가 막을 수 있다는 것**이다. 이 문제를 해결하지 않고 연간 총량을 줄이면 싸지만 불완전한 카탈로그가 된다.

## 3. 사건을 정의하는 방법

### 3.1 연도별 사건명을 하드코딩하지 않는다

“2024 계엄”, “2026 상법 개정” 같은 사건명 예외를 필터에 넣지 않는다. 대신 시대가 바뀌어도 유지되는 사건 분류체계를 둔다.

초기 분류체계는 다음 범주를 포함한다.

| category | 예시 범위 |
| --- | --- |
| `RATES_LIQUIDITY` | 기준금리, 채권 매입, 유동성, 중앙은행 정책 |
| `FX_CURRENCY` | 환율 급변, 외환시장 조치, 통화 가치 |
| `TRADE_EXPORT` | 관세, 수출통제, 무역분쟁, 공급망 규제 |
| `CORPORATE_GOVERNANCE` | 상법·자본시장법, 이사 의무, 주주권, 배당, 자사주, 지배구조 |
| `FISCAL_TAX` | 재정지출, 추경, 법인세·금융세제 |
| `MARKET_REGULATION_STRESS` | 공매도, 거래중단, 금융기관 위기, 시장안정 조치 |
| `MACRO_GROWTH` | 물가, 고용, 성장률, 산업 생산 |
| `ENERGY_COMMODITY` | 유가, 가스, 원자재 공급 충격 |
| `HEALTH_ACTIVITY` | 감염병과 경제활동 제한·재개 |
| `GEOPOLITICAL_RISK` | 전쟁·정치 충격 중 시장 전달 경로가 있는 사건 |

분류체계는 “이 단어가 있으면 게시”라는 규칙이 아니다. BigQuery와 Spark가 AI에게 판단 기회를 줄 **후보 상위집합**을 만드는 공통 언어다.

### 3.2 시기별 어휘는 분류체계 아래에서 버전 관리한다

정책 용어는 시간이 지나며 바뀐다. 연도별 또는 분기별 시장 분석은 필요하지만, 결과를 코드의 사건명 예외로 흩뿌리지 않고 하나의 시기 유효 어휘 사전으로 관리한다.

권장 필드:

```json
{
  "term": "이사의 충실의무",
  "category": "CORPORATE_GOVERNANCE",
  "aliases": ["director fiduciary duty", "shareholder duty"],
  "validFrom": "2024-01-01",
  "validTo": null,
  "language": "ko",
  "provenance": "공식 법안명·거래소/정부 자료·사람 검토",
  "status": "ACTIVE"
}
```

원칙:

- 공통 기본 사전은 여러 연도에 유지한다.
- 분기별 분석은 새 표현·별칭·기관명·법안 용어를 추가하는 delta다.
- 유효기간은 용어의 시대적 의미를 제한할 때만 사용한다.
- 가격 상승·하락을 본 뒤 사건을 추가하지 않는다. 이는 미래정보 누수와 선택 편향을 만든다.
- BigQuery SQL, Spark, Python 참조 구현이 같은 registry 버전을 사용한다.
- 변경 시 `filterRuleVersion`과 manifest에 registry digest를 기록한다.

### 3.3 goldset은 tuning과 봉인 holdout으로 분리한다

어휘만으로 recall을 증명할 수 없다. 여러 시기와 범주에서 “앞단 필터가 반드시 AI까지 보내야 하는 기사/사건”과 “비슷하지만 보내지 않아야 하는 hard negative”를 사람이 지정한다.

goldset의 최소 필드:

```text
caseId, observationDate, era, category, title, url/source,
expectedBigQuery, expectedSparkCandidate, expectedAiDecision,
mustKeep, negativeReason, evidence, reviewer, reviewedAt
```

goldset은 최종 뉴스 정답 전체가 아니다. **파이프라인이 판단할 기회조차 잃으면 안 되는 사례**를 고정한 회귀 자료다.

두 집합의 책임을 섞지 않는다.

| 집합 | 용도 | 규칙 |
| --- | --- | --- |
| tuning set | 어휘·정규화·SQL/Spark 구현 개발 | 반복 실행 가능. 이 집합의 100%는 품질 증거로 보고하지 않음 |
| sealed holdout | 최종 일반화 평가 | 별도 검토자가 사례·기대값을 보관하고 manifest hash만 먼저 공개. Phase 1 규칙·임계값 동결 후 한 번만 공개·실행 |

holdout 실패 후 같은 holdout에 맞춰 단어를 추가하지 않는다. 실패하면 `DESIGN_REVIEW_REQUIRED`로 종료하고, 원인을 분석한 새 정책은 **새 holdout과 새 policy version**으로 평가한다.

또한 negative를 두 종류로 구분한다.

- `FILTER_NEGATIVE`: BigQuery/Spark 단계에서 제거해야 하는 명확한 비사건·오탐. 비용 게이트의 분모다.
- `AI_NEGATIVE`: 앞단에서는 애매해 보존할 수 있지만 AI가 게시하면 안 되는 사례. 앞단 통과 자체를 실패로 보지 않는다.

### 3.4 goldset 선정은 당시 이용 가능 정보만 사용한다

2026년에 가격 결과를 보고 2017 사건을 고르는 사후 선택을 금지한다. 사례 선정 근거는 관측 당시 이용 가능했던 자료로 제한한다.

- 한국은행·금융위원회·기획재정부·거래소의 당시 보도자료·공시 일람.
- 국회 의안정보의 당시 접수·의결·공포 기록.
- 관측일 당시 발행된 주요 언론 기사와 당일 지면.
- 사전에 공표된 공식 일정.

`evidencePublishedAt <= observationDate 종료시각`을 만족해야 한다. 나중에 작성된 회고 기사, 이후 가격 급변, 사후 분석 보고서를 선정 근거로 쓰지 않는다. `evidence`는 URL만이 아니라 발행시각·당시 확인 가능 상태·선정 이유를 함께 기록한다.

## 4. 현실적인 초기 표본과 holdout

5개 연도 × 10개 category × 3집합을 모두 채우지 않는다. 초기 작업량은 다음으로 제한한다.

| 구분 | 시기 | 범위 | 목표량 |
| --- | --- | --- | ---: |
| tuning | 2020·2022·2024 | 핵심 5개 category, 빈 칸은 `NO_FIXTURE` 허용 | 총 20~30건 |
| sealed holdout | 2017·2026 | 과거 coverage와 최근 지배구조 표현을 포함하되 개발자에게 기대값 비공개 | 총 20건 이상 |
| reducer 회귀 | 2024-12-03 + 최소 2개 다른 category | 동일 family와 hard negative pair | 별도 pair fixture |

초기 핵심 5개 category는 다음처럼 묶는다.

1. 금리·유동성·환율.
2. 무역·수출·공급망.
3. 기업지배구조·시장규제.
4. 거시·재정·세제.
5. 에너지·금융스트레스·보건/지정학 전달.

2026 표본은 엔진 범위 안인 `2026-07-31` 이전을 우선 사용한다. 2024 계엄 81개는 reducer 회귀 자료이지 recall holdout 전체가 아니다. 초기 holdout을 통과한 뒤에만 5개 연도·10개 category로 확대한다.

## 5. 단계별 trace와 통과 조건

각 gold case를 아래 퍼널 끝까지 추적한다.

```text
GDELT 원본 존재
  → BigQuery 사전 필터 통과
  → Spark candidate 통과
  → intake 순위·상한 통과
  → 원문 확보
  → AI relevance/contract 통과
  → family 병합
  → delivery·Back import
  → 조회 구간에서 화면 노출
```

| 단계 | 1차 통과 조건 | 실패 시 해석 |
| --- | --- | --- |
| GDELT 존재 | fixture 원문 또는 레코드 식별 가능 | 데이터 원천 결손. 정책 문제와 분리 |
| BigQuery | sealed holdout `MUST_KEEP` 100% 통과 | SQL 상위집합 또는 공유 사전 결함 |
| Spark | sealed holdout `MUST_KEEP` 100% candidate | 어휘·채널·정규화·범위 결함 |
| intake | 상한 적용 전 `MUST_KEEP` 보존 | 정렬/상한은 별도 품질 문제 |
| 원문 확보 | 성공률을 시대별 기록 | Wayback·게시시각 정책 문제 |
| AI | 근거·계약·게시 판정 기록 | 모델·프롬프트·기사 품질 문제 |
| family | 과병합 0건, 미병합률 기록 | post-GMS identity 정책 문제 |
| Back/화면 | 기대 구간에서 중복 없이 조회 | release/Back dedup·matcher 문제 |

`MUST_KEEP` 100%는 봉인된 작은 평가 집합에 대한 안전 조건이다. 전체 세상의 recall이 100%라는 주장이 아니다.

### 5.1 Phase 1은 recall과 비용의 결합 게이트다

정책 수정 전에 tuning·holdout과 별도의 고정 population에서 **현재 정책 baseline**을 먼저 측정하고 hash로 동결한다. 새 정책은 다음을 동시에 만족해야 한다.

```text
sealed holdout MUST_KEEP 통과율 = 100%
AND FILTER_NEGATIVE 통과율 <= 25%
AND BigQuery detail 잔존율 <= 같은 population의 현재 정책 × 2.0
AND Spark candidate 수 <= 같은 population의 현재 정책 × 2.0
```

현재 2024년 14일 BigQuery detail 잔존율 2.8922%를 그대로 비교 population으로 사용할 경우 절대 상한은 5.7844%다. 다른 연도에는 그 연도의 **변경 전 정책 baseline**을 먼저 재고 같은 2배 규칙을 적용한다. `AI_NEGATIVE`는 비용을 유발할 수 있으므로 별도 보고하지만, 앞단 fail-open 특성상 25% 분모에 넣지 않는다.

어느 하나라도 실패하면 holdout에 맞춰 단어를 더 넣지 않는다. 정책을 단순화하거나 구조적 feature를 추가하는 설계 검토로 돌아가고 새 holdout을 만든다. 숫자는 Phase 1 실행 전에 변경 이력과 함께 freeze한다.

## 6. 먼저 고칠 정책 경계

### 6.1 기업지배구조를 독립 범주로 앞단까지 연결한다

`CORPORATE_GOVERNANCE`를 넓은 `POLICY_REGIME`에 묻지 않는다. 예를 들어 다음 개념군을 공통 registry에 두고 한국어·영어 별칭을 관리한다.

- 상법·자본시장법 개정
- 이사 충실의무·이사회 책임
- 소수주주권·주주환원·배당
- 자사주 취득·소각·처분 제한
- 감사위원 분리선출·집중투표
- 지배구조 개선·기업가치 제고

단순 회사 인사, 개별 주주총회 안내, 일반 ESG 홍보처럼 시장 구조 변화가 아닌 사례는 hard negative로 함께 둔다. 단어 하나로 확정하지 않고 조합·출처·범위로 후보 상위집합을 만든다.

### 6.2 하나의 registry에서 SQL·Spark·Python을 생성한다

동일한 용어를 세 구현에 손으로 복사하면 다시 어긋난다.

```text
market-event-taxonomy.v1.json
market-lexicon.v1.json
        ├─ BigQuery SQL regex 생성
        ├─ Spark candidate policy 로딩
        └─ Python reference/equivalence test
```

BigQuery는 Spark/Python보다 넓거나 같아야 한다. equality나 XOR 0을 요구하지 않는다. BigQuery-only 행은 의도한 fail-open 상위집합일 수 있기 때문이다. 14일 표본·다연도 goldset·선정한 실제 하루 전량에서 다음을 자동 검증한다.

```text
BigQuery 통과 집합 ⊇ Spark reference 통과 집합
SparkPass \ BigQueryPass = 0
Spark MUST_KEEP 통과율 = 100%
registry digest가 SQL 결과·Spark manifest에 동일하게 기록됨
```

동등성 테스트는 어휘뿐 아니라 정규화 계층을 별도 fixture로 둔다.

- Unicode NFC/NFD/NFKC, 전각 문자.
- 한글 조사·붙여쓰기·다중 공백.
- 영문 대소문자와 단어 경계.
- HTML entity·tag, URL percent decoding과 slug fallback.
- NULL·빈 제목·GDELT field encoding.
- BigQuery RE2와 Python `re`의 경계 표현 차이.

실제 하루 전량에서는 `SparkPass \ BigQueryPass = 0`을 회귀 조건으로 걸고, `BigQueryPass \ SparkPass`는 행 수·비율·원인을 보고해 §5.1의 잔존율 상한으로 제어한다.

### 6.3 production release는 registry snapshot을 freeze한다

한 production catalog release의 모든 연도 shard는 하나의 immutable taxonomy·lexicon registry snapshot으로 **논리적으로 재평가**돼야 한다. 분기 delta는 그 snapshot 안에 유효기간과 함께 포함할 수 있지만, 연도별 실행 시점의 최신 registry를 제각각 사용하지 않는다.

registry가 바뀌면 다음 중 하나만 허용한다.

1. 영향받는 모든 shard를 새 registry로 재실행하고, 영향받지 않은 shard도 applicability 검증과 digest를 새 release manifest에 기록한다.
2. 서로 다른 registry 경계를 별도 release로 유지하고, 경계를 넘는 연도 간 뉴스 밀도·품질 비교를 금지한다.

“digest를 기록했으므로 비교 가능하다”는 주장을 하지 않는다. 동일 snapshot 또는 영향 없음의 기계적 증명이 있어야 비교 가능하다.

### 6.4 이 단계에서는 AI 계약 버전을 올리지 않는다

앞단 후보 정책과 registry를 고치는 동안 AI의 `extractorVersion`, prompt, output schema는 유지한다. 후보가 AI에 도달하는 경로만 바뀌므로 기존 응답 캐시를 불필요하게 무효화하지 않는다. AI 계약 변경이 필요해지면 별도 실험과 버전 상승으로 분리한다.

## 7. pre-GMS reducer의 위치와 평가

pre-GMS reducer는 **비용 절감 장치**이며 최종 정합성 보장 장치가 아니다. 잘못 합치면 후보가 AI에 영원히 도달하지 못하므로 fail-open이어야 한다.

세 층의 책임을 분리한다.

| 층 | 역할 | 실패 방향 |
| --- | --- | --- |
| pre-GMS reducer | 확실한 기사 중복만 묶어 호출 절감 | 애매하면 분리 |
| post-GMS `issue_family` | AI 의미·날짜·유형을 이용한 family 병합 | 과병합 금지 |
| release/Back dedup | Top 3의 동일 family 중복 점유 방지 | 제품 정합성 보장 |

2024-12-03 계엄 관련 81개와 같은 날 비계엄 hard negative를 reducer 회귀 fixture 중 하나로 사용한다. 그러나 이 fixture 하나로 승인하지 않는다. 기업지배구조·금리·무역 등 최소 세 범주를 추가한다.

평가 지표:

- 과병합 수: 봉인 reducer holdout에서 **0건 필수**.
- 동일 family pair recall: **50% 이상**.
- 예상 GMS 호출 감소: 고정 population에서 **10% 이상**.
- pairwise precision/recall과 잔존 후보 수.

세 조건 중 하나라도 실패하면 reducer를 도입하지 않는다. “아무것도 합치지 않아 과병합 0”은 성공이 아니다. Python 중간 단계로 먼저 실험하고, Spark 이식은 실제 병목이 확인된 뒤 결정한다. 이 단계에 `preGmsFamilyPolicyVersion`을 별도로 부여한다.

post-GMS `issue_family`도 반대 방향의 게이트를 둔다. 봉인된 family pair에서 과병합 0과 pair recall **80% 이상**을 동시에 요구한다. recall 미달이면 `DAILY`의 완전 날짜 일치 규칙을 그대로 승인하지 않고, ±1일 후보 규칙 등을 hard negative와 함께 비교한다. 규칙 완화로 과병합이 발생하면 채택하지 않는다.

## 8. 연간 총량 정책은 recall 복구 뒤 비교한다

후보 정책이 다연도 goldset을 통과한 다음에만 다음 안을 비교한다.

| 안 | 연간 고유 게시 family 목표 | 월 관측 상한 | 용도 |
| --- | ---: | ---: | --- |
| A | 9 | 3 | 최소안 |
| B | 12 | 3 | 시작 비교안 |
| C | 18 | 3 | recall 우선안 |
| deep reference pool | 고정 게시 목표 없음 | 상한 없음 또는 충분히 큼 | 사람 평가용 비교 기준 |

월 상한의 입력 시각은 GMS 전 단계에서 알 수 있는 GDELT 관측일 `eventDate`다. 다만 calendar month로 바로 확정하지 않고 다음 세 안을 동일 reference pool에서 비교한다.

1. calendar month 최대 3.
2. rolling 30일 최대 3.
3. 분기 concentration cap + 연간 목표.

월말·월초 ±3일에 걸친 동일 family의 선택 변화와 제품 구간 설명 점수를 비교해 경계 왜곡이 가장 작은 안을 고른다. manifest에 기록하는 것만으로 완화됐다고 간주하지 않는다.

deep reference pool은 같은 월 3 상한으로 만들지 않는다. 연도·category·점수 구간을 층화해 상위뿐 아니라 중위 후보도 포함하고, 제목·출처 1차 사람 검토 후 가능성이 있는 후보만 GMS에 보낸다. 처음부터 게시 family 180개나 15,000~25,000크레딧을 승인하지 않는다.

초기에는 20~30개 후보의 실측으로 다음을 다시 계산한다.

- 후보 시도당 GMS 크레딧.
- 원문 확보 성공률.
- AI 게시 통과율.
- 고유 게시 family 1건당 크레딧.
- reducer 적용 전후 호출 감소율.

그 결과로 reference pool과 A/B/C 비교 예산을 승인한다.

A/B/C 비교에서는 reducer on/off를 섞지 않는다. reducer가 승인되기 전 비교의 기본값은 `OFF`다. 승인 후에는 동일 입력에 `OFF`와 고정된 `preGmsFamilyPolicyVersion`을 각각 적용한 별도 실험으로 비교한다. 대표 기사·source set이 바뀌면 AI 입력 digest와 cache key도 달라지므로 기존 cache 재사용을 전제로 비용을 계산하지 않는다.

## 9. 실행 단계와 중단 조건

### Phase 0 — 분류체계·어휘·goldset (GMS 0)

1. 안정 사건 taxonomy 초안 작성.
2. 연도별 기본 어휘와 분기 delta를 versioned registry로 작성.
3. 2020·2022·2024 tuning 20~30건 작성.
4. 별도 검토자가 2017·2026 sealed holdout 20건 이상을 만들고 manifest hash만 공개.
5. `FILTER_NEGATIVE`와 `AI_NEGATIVE`를 구분하고 §5.1 임계값을 동결.
6. 당시 이용 가능 근거의 발행시각을 검증하고 최소 2인 검토.

**중단:** category 정의가 겹치거나 contemporaneous 근거가 없거나, holdout이 개발자에게 노출되거나, 비용 임계값을 동결하지 못하면 코드 변경으로 가지 않는다.

### Phase 1 — BigQuery·Spark recall trace (GMS 0, BigQuery 소량)

1. fixture가 GDELT에 존재하는지 확인.
2. 현재 BigQuery SQL과 Spark 정책에서 최초 탈락 지점을 기록.
3. tuning set에서 지배구조 등 누락 범주를 공통 registry로 보완.
4. Unicode·한글 경계·HTML·URL·RE2 차이를 포함한 정규화 테스트 실행.
5. 정책과 임계값을 freeze한 뒤 sealed holdout을 한 번 실행.

**통과:** §5.1 네 조건을 동시에 만족하고, 실제 하루 전량에서 `SparkPass \ BigQueryPass = 0`.
**중단:** holdout recall·negative·잔존율 중 하나라도 실패하면 같은 holdout을 다시 튜닝하지 않고 새 설계·새 holdout으로 돌아간다.

### Phase 2 — 소수 AI 검증

1. 각 category에서 층화한 20~30개 후보만 처리.
2. 전체 검증 campaign 누적 hard cap은 7,000으로 고정하되 1차 실행 cap은 2,000으로 제한.
3. 실제 대시보드 크레딧, 계약 통과, 게시 판정, 원문 확보율을 기록.

이 단계는 **전체 단가와 계약 건강도 측정**이다. category당 2~3개로 품질 우열을 판정하지 않는다.
**중단:** 모델·단가·usage 원장이 대시보드와 맞지 않거나 연속 시스템 실패가 발생하면 범위를 확대하지 않는다.

나머지 5,000은 자동 예산이 아니다. coverage가 `FULL`/`LIMITED`, 원장-대시보드 차이 1% 이내 또는 완전 설명, 비합성 게시 1건 이상, 추가 표본 manifest 사전 동결을 모두 만족할 때만 Phase 3의 category당 8~10개 품질 표본에 단계적으로 사용한다. `UNSUPPORTED` 연도를 호출량으로 메우는 데 사용하지 않는다.

### Phase 3 — reducer와 연간 총량 비교

1. 여러 category의 사람 family label로 pre/post-GMS 병합을 평가.
2. pre-GMS는 과병합 0·pair recall 50%·호출 감소 10%를 모두 통과한 경우만 사용.
3. category 품질은 핵심 category별 최소 8~10개를 확보한 뒤 판정.
4. deep reference pool에서 A/B/C와 calendar/rolling/quarter cap을 비교.
5. 현재 Back `DATE_OVERLAP` 기준으로 제품 설명력을 눈가림 평가.

제품 설명력 rubric:

| 점수 | 정의 |
| ---: | --- |
| 0 | 세 뉴스가 구간 변동과 무관하거나 중대한 사실 오류가 있음 |
| 1 | 배경 맥락만 제공하고 구간의 주요 동인을 설명하지 못함 |
| 2 | 세 뉴스 중 하나 이상이 근거 있게 주요 동인 일부를 설명 |
| 3 | 중복 없이 주요 동인을 직접·근거 기반으로 설명 |

최소 30개 구간을 현재 정책 baseline과 눈가림 비교한다. 새 정책 통과 조건은 평균 점수 **+0.3 이상**, 2점 이상 구간 비율 **+10%p 이상**, 동일 family Top 3 중복 점유율 **10% 이하이면서 baseline 이하**, 중대 사실 오류 0건이다.

**중단:** 필수 사건 손실, 설명력 개선 미달, post-GMS pair recall 80% 미달 또는 중복 점유 초과가 있으면 연간 기본값을 확정하지 않는다.

### Phase 4 — 1년 rehearsal

1. 1년 intake 전체 정렬의 실제 메모리·시간을 측정한다. 하루 1,239레코드/1.6MB에서 계산한 연 45만/0.59GB는 선형 **추정**일 뿐이다.
2. BigQuery → HDFS → Spark → AI → delivery → Back → 화면을 한 release로 실행한다.
3. BigQuery bytes billed, Spark wall time, GMS 실청구, 게시 family, 화면 중복을 함께 기록한다.

**통과:** 재개 가능한 실행, 예산 준수, goldset recall 유지, 화면 조회 성공.
**중단:** 메모리 병목이 실측되면 그때 외부 정렬 또는 shard ledger를 도입한다.

### Phase 5 — 11년 생산

연도별 shard와 release 승인을 사용한다. 한 번에 11년 전체를 실행하지 않으며, 각 연도 완료 후 비용·품질·coverage gate를 통과해야 다음 연도로 간다. 한 release의 모든 shard는 §6.3의 동일 registry snapshot으로 평가한다. registry 변경 시 영향 shard 재실행/검증이 완료되기 전에는 서로 다른 버전의 연도를 하나의 11년 비교 결과로 묶지 않는다.

## 10. 비용 원칙

- Phase 0은 GMS 0, Phase 1은 소량 BigQuery만 사용한다.
- 전체 GMS 검증 누적 hard cap은 7,000이고 1차 tranche는 2,000이다. 1차 gate 전 자동 증액하지 않으며, 추가 5,000은 Phase 2 통과 후 고정된 Phase 3 표본에만 사용한다.
- 비용 분모를 혼용하지 않는다: `후보`, `GMS 호출`, `AI 게시 건`, `고유 family`를 별도 기록한다.
- 2024 E2E의 게시 family당 70크레딧과 14일 환산 약 166크레딧은 범위 추정치이며, 새 정책의 실청구값으로 대체한다.
- BigQuery 비용은 스캔 bytes와 export bytes를 분리한다. 필터 잔존율 3%가 스캔 비용 97% 절감을 뜻하지 않는다.
- 기준 카탈로그를 만들기 위해 15,000~25,000크레딧을 선승인하지 않는다. 20~30후보 실측 뒤 단계적으로 결정한다.

## 11. 별도 차단 조건

### 11.1 release/Back family dedup

pre-GMS reducer와 post-GMS 병합만으로 제품 정합성을 보장하지 않는다. 같은 family가 여러 ID로 release에 존재해도 Back Top 3를 중복 점유하지 않도록 `issueFamilyKey` 또는 동등한 release-level dedup 계약이 필요하다.

### 11.2 Back의 최종 순위

현재는 날짜 겹침 기반이다. 가격 반응·자산 관련성을 쓰는 `IssueRanker`는 설계 문서에만 있고 미구현이다. 구현 전까지 계획·발표·검증 결과에서 가격 기반 Top 3라고 표현하지 않는다.

### 11.3 2026-07-31 이후 금융 데이터

뉴스 후보를 찾을 수 있는 것과 백테스트가 실행되는 것은 별개다. 엔진의 금융 데이터 지원 상한 이후를 검증하려면 거래일·가격 데이터 coverage를 먼저 확장하고 버전에 고정해야 한다.

### 11.4 과거 원문과 게시시각

2020년 이전 원문 확보율과 게시시각 신뢰도가 낮다. Wayback 사용 여부, 원문 없는 후보 처리, 게시시각 fallback을 정하지 않으면 시대별 AI 게시율을 공정하게 비교할 수 없다.

### 11.5 연도별 source coverage 등급과 지원 범위

Phase 1에서 연도별로 다음을 먼저 낸다.

- 기대 GDELT slot/partition 존재율.
- 일별 detail 행·candidate·cluster 수의 분포와 장기 0건 구간.
- contemporaneous `MUST_KEEP`의 GDELT 존재율.
- 원문 확보율과 검증 가능한 게시시각 비율.
- English/Translingual·한국 매체 비중 변화.

초기 등급 임계값은 Phase 1 전에 freeze한다.

| 등급 | GDELT slot coverage | MUST_KEEP GDELT 존재율 | 원문 확보율 | 제품 처리 |
| --- | ---: | ---: | ---: | --- |
| `FULL` | ≥99% | ≥90% | ≥60% | 일반 뉴스 설명 지원 |
| `LIMITED` | ≥95% | ≥75% | ≥30% | coverage 경고와 함께 제한 지원 |
| `UNSUPPORTED` | 위 기준 미달 | 위 기준 미달 | 위 기준 미달 | 금융 백테스트는 가능해도 뉴스 설명 범위에서 제외 |

세 열 중 하나라도 하위 등급이면 전체 등급도 하위 등급을 따른다. 표본 수가 너무 작으면 `INSUFFICIENT_EVIDENCE`로 두고 FULL로 승격하지 않는다. 이 임계값은 초기 운영 기준이며 실제 분포 검토 후 바꾸려면 새 계획 version과 새 holdout이 필요하다.

따라서 최종 결과는 반드시 11년일 필요가 없다. 예를 들어 초기 연도가 `UNSUPPORTED`이면 금융 백테스트 지원 기간과 뉴스 설명 지원 기간을 분리하거나, 뉴스 지원 범위를 8년 등으로 줄일 수 있다. 비용뿐 아니라 coverage 부족도 공식 범위 축소 사유다.

## 12. 하지 않는 것

- 2024-12 또는 계엄 사례만으로 장기 정책 승인.
- 연도·분기별 사건명을 코드 조건으로 직접 추가.
- 가격 변동을 본 뒤 그 원인을 goldset에 넣는 사후 선택.
- 다연도 recall 검증 전 연 9/12/18 또는 월 3 상한을 운영값으로 확정.
- 잔존 후보 수가 적다는 이유만으로 reducer 성공 판정.
- 연 단위 실행이 family 중복을 자동 해결한다고 주장.
- Back이 가격 기반 ranker를 사용한다고 주장.
- 1년 메모리 실측 전 외부 정렬을 선행 구현.
- 단계별 승인 없이 11년 전체 GMS 실행 또는 운영 `ACTIVE` 변경.
- tuning에 사용한 사례를 holdout 성과로 재사용.
- holdout 실패 후 같은 holdout에 맞춰 어휘·임계값 수정.
- 서로 다른 registry snapshot의 연도별 결과를 하나의 release 품질로 직접 비교.
- `UNSUPPORTED` 연도를 coverage 경고 없이 뉴스 지원 범위에 포함.

## 13. 완료 판단

이 계획의 1차 완료는 뉴스 11년치를 모두 만드는 것이 아니다. 다음 네 가지가 증거로 남는 시점이다.

1. sealed holdout `MUST_KEEP` 보존과 §5.1 비용 제약이 동시에 통과한다.
2. 후보 20~30개로 실제 GMS 단가·계약 건강도가 측정되고, 품질은 category당 8~10개에서 별도 판정된다.
3. reducer가 과병합 0·pair recall 50%·호출 감소 10%를 만족하거나, 미달로 도입하지 않는 결정이 기록된다.
4. 현재 baseline 대비 구간 설명 점수가 사전 기준만큼 개선된다.
5. 1년 E2E가 BigQuery 비용·Spark 시간·GMS 비용·화면 결과와 coverage 등급을 한 release로 재현한다.

그 뒤에만 연간 목표와 뉴스 지원 범위를 확정한다. recall이 기준을 충족하지 못하면 기간을 먼저 줄이지 않고 정책 결함을 고친다. 정책은 맞지만 비용이 한도를 넘거나 source coverage가 등급 기준에 미달하면 연간 family 수 또는 뉴스 지원 연도를 줄인다.

## 부록. 근거 위치

| 사실 | 근거 |
| --- | --- |
| Back은 날짜 겹침 기반, `IssueRanker` 없음 | `Back/.../IssueMatcher.java`, `ResultIssueService.java`, `find Back -name "*Ranker*"` |
| Back family dedup 없음 | `grep familyKey Back/src Back/backtest-engine/src` |
| family 병합의 엄격한 구조 조건 | `AI/news-pipeline/classet_news/issue_family.py` |
| Spark 경제 어휘·채널 | `AI/spark-pipeline/classet_spark/candidate_policy.py` |
| AI의 `CORPORATE_GOVERNANCE` 정의 | `AI/news-pipeline/prompts/relevance-v2.9.md` |
| intake 전량 list·정렬 | `AI/data-pipeline/classet_data/candidate_intake.py` |
| 2024-12-03 BigQuery/Spark E2E | [하루치 재검증](BIGQUERY_DAY_REVALIDATION_2026-09-16.md) |
| 엔진 기본 지원 상한 | `Back/backtest-engine/.../EngineConfig.java` |
| GMS 비용 실측·짝비교 계획 | [짝비교 계획](PAIRED_VALIDATION_PLAN_S15P21A607-167_2026-09-16.md) |
