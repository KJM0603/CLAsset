# Classet 데이터 파이프라인 개요

작성일: 2026-09-18 KST
대상: 이 파이프라인을 처음 보는 사람 (비전공자 포함)
범위: GDELT/BigQuery 원본부터 서비스 화면 응답까지, **각 단계가 무엇을 어떤 규칙으로 하고, 그 결과 데이터가 어떤 모양이 되는지**

관련 문서: [반입 계약](HANDOFF_CONTRACT.md) · [API·ERD 검토](API_ERD_REVIEW.md) · [Spark 처리시간 분석](SPARK_PERFORMANCE_AUDIT_2026-09-18.md) · [Spark 실행 안내](../spark-pipeline/README.md)

---

## 1. 한 줄 요약

**전 세계 뉴스 하루치(수십만 건)를 기계로 걸러 수십 건으로 줄이고, 그 수십 건만 AI에게 읽혀 한국어 요약을 만든 뒤, 서비스 DB에 검증 가능한 형태로 넘기는 공장이다.**

핵심 원칙은 *AI를 최대한 적게 쓰는 것*이다. AI 호출은 건당 비용이 발생하므로, 앞단에서 얼마나 정확하게 줄이느냐가 품질과 비용을 동시에 결정한다.

---

## 2. 전체 구조

```mermaid
flowchart TD
    subgraph OFF["오프라인 배치 (미리, 사람 없을 때)"]
        A["GDELT ZIP / BigQuery JSONL<br/>하루 192개 아카이브"] --> B["Job0: 다운로드 + 무결성 검사<br/>→ HDFS 적재"]
        B --> C["Spark: 파싱 · 중복제거<br/>· 일별 집계 · 급증 탐지"]
        C --> D["Spark: 세 그물 후보 선별<br/>· 사건 단위 군집 · 날짜별 순위"]
        D --> E["intake export<br/>JSONL + 체크섬"]
        E --> F["Python intake<br/>전수 검증 · 필터 · 개수 제한"]
        F --> G["GMS (LLM)<br/>추출 → 수리 → 검수<br/>→ 번역 → 제목검수"]
        G --> H["delivery 번들<br/>issues.json + SHA-256"]
    end

    H --> I["Back (Spring)<br/>구조 검증 후 트랜잭션 반입"]
    I --> J[("PostgreSQL<br/>economic_issue")]

    subgraph ON["온라인 요청 (사용자가 누를 때)"]
        K["화면: 백테스트 기간 설정"] --> L["수익률 계산<br/>급등락 구간 도출"]
        L --> M["구간 날짜로 이슈 조회<br/>(AI 호출 없음)"]
    end

    J --> M
    M --> N["화면 표시"]

    subgraph FIN["금융 라인 (별도)"]
        P["KRX · ECOS"] --> Q["가격 품질 검사"] --> L
    end
```

가장 중요한 구조적 사실은 **오프라인 배치와 온라인 요청이 완전히 분리되어 있다**는 점이다. 사용자가 화면에서 기간을 설정해도 AI는 호출되지 않는다. 자세한 내용은 [7장](#7-화면에서-기간을-설정하면-ai가-도는가)에서 다룬다.

---

## 3. 데이터가 줄어드는 과정 한눈에 보기

| # | 단계 | 이 단계가 하는 일 | 저장 형식 | 한 행의 의미 | 건수 (실측·8 ZIP) |
|---|---|---|---|---|---:|
| ① | 원본 | 받아서 무결성 확인 | TSV / JSONL | 기사 1건 | 11,526 |
| ② | 정규화 | 컬럼 분해 + 정책 신호 계산 | Parquet | 기사 1건 (+신호) | 11,522 |
| ③ | 집계 | 주제별 하루 통계 | Parquet | 날짜 × 주제 | — |
| ④ | 급증 탐지 | 평소 대비 튀는 주제 판정 | Parquet | 날짜 × 주제 (+판정) | — |
| ⑤ | 후보 선별 | 세 그물 통과분만 남김 | Parquet | 기사 1건 | **75** |
| ⑥ | 군집 + 순위 | 같은 사건끼리 묶고 날짜별 줄 세움 | Parquet | **사건 1개** | **70** |
| ⑦ | 인수인계 | 지문 봉인해 파일로 내보냄 | JSONL | 사건 1개 | 〃 |
| ⑧ | 최종 선정 | 검증 + 필터 + 개수 제한 | JSON | 사건 1개 | ~20 |
| ⑨ | AI 처리 | 추출·수리·검수·번역 | JSON | 사건 1개 (+해석) | 〃 |
| ⑩ | 납품 | 체크섬 붙여 전달 | JSON + SHA-256 | 이슈 1개 (한국어) | 〃 |
| ⑪ | DB 반입 | 관계형 테이블로 적재 | PostgreSQL | 이슈 1행 | 〃 |
| ⑫ | 조회 | 구간 날짜로 매칭 | JSON | 구간별 목록 | 구간당 ≤5 |

> 건수는 [SPARK_PERFORMANCE_AUDIT_2026-09-18.md](SPARK_PERFORMANCE_AUDIT_2026-09-18.md)의 `random-2022-02` 실측(2022-02-21~28, 8 ZIP, `local[2]`)이다. 하루 전체(192 ZIP, 약 43만 행)에서는 클러스터가 대략 1,500~2,000건 규모가 된다.

**형식이 바뀌는 지점은 세 곳뿐이다.**

```
①→②   텍스트  →  컬럼         (파싱)
⑥→⑦   Parquet →  JSONL        (Spark 세계를 떠남)
⑩→⑪   JSON    →  관계형 테이블  (서비스로 들어감)
```

**행의 의미가 바뀌는 지점은 한 곳뿐이다.**

```
⑤→⑥   기사 1건  →  사건 1개     (군집화)
```

---

## 4. 처리 과정과 산출물

### ① 원본 수집 — 무결성 확인

**무엇을 하는가.** GDELT는 15분마다 전 세계 뉴스 메타데이터를 공개한다. 기사 본문이 아니라 제목·URL·언론사·주제 태그·등장 인물/지역/기업·논조 점수만 들어 있다.

- 하루 = 15분 × 96슬롯 × 2스트림(영어판·번역판) = **192개 ZIP**
- 하루의 기준은 **KST**다. "12월 3일치"는 UTC 12/2 15:00부터 12/3 15:00 직전까지다.
- HTTPS 다운로드 → ZIP CRC → SHA-256 manifest → master file list의 MD5 대조까지 확인한다.

**슬롯 하나는 다섯 상태 중 하나로 기록된다.**

| 상태 | 의미 | 기본 동작 | `--allow-missing-slots` |
|---|---|---|---|
| `DOWNLOADED` | 받아서 CRC 통과 | 정상 | 정상 |
| `CACHED` | 검증된 캐시 재사용 | 정상 | 정상 |
| `SOURCE_MISSING` | GDELT가 404/410 | 하루 중단 | 기록 후 건너뜀 |
| `LISTED_MISSING` | 목록에 없는 슬롯 | 하루 중단 | 기록 후 건너뜀 |
| `FETCH_FAILED` | 네트워크 오류·5xx·403/429 반복 | 하루 중단 | **하루 중단** |

**왜 이렇게 하는가.** `FETCH_FAILED`는 옵션을 줘도 절대 통과시키지 않는다. **네트워크 장애를 "원본에 원래 없었음"으로 잘못 기록하면 나중에 복구할 방법이 없기 때문**이다. 원본 결손과 우리 쪽 실패는 전혀 다른 사실이다.

**결과 데이터.** 한 줄이 기사 하나다. BigQuery 상세 export는 컬럼 13개다.

```json
{"GKGRECORDID":"20241202150000-1234",
 "DATE":"20241202151500",
 "SourceCollectionIdentifier":"1",
 "SourceCommonName":"reuters.com",
 "DocumentIdentifier":"https://www.reuters.com/markets/asia/korea-...",
 "Themes":"ECON_STOCKMARKET;ECON_INTEREST_RATE",
 "V2Themes":"ECON_STOCKMARKET,120;ECON_INTEREST_RATE,455",
 "V2Locations":"1#South Korea#KS#...",
 "V2Persons":"...",
 "V2Organizations":"Bank of Korea,310",
 "V2Tone":"-3.42,1.8,5.2,7.0,22.1,3.4",
 "TranslationInfo":"",
 "Extras":"<PAGE_TITLE>Korea shares slide as ...</PAGE_TITLE>"}
```

ZIP 경로도 결국 **동일한 27필드 탭 구분 한 줄**로 되돌려서 이후 코드를 공유한다. 어댑터(`classet_spark/bigquery_input.py`)가 13컬럼을 GKG 2.1 위치에 재배치할 뿐이며, `normalize_gkg` 이후는 완전히 같은 코드가 돈다.

> ⚠️ BigQuery 상세 export는 취득 사전 필터를 통과한 **약 3%의 행만** 담는다. 모집단이 아니므로 급증 기준선으로 쓸 수 없고, `population=DETAIL_EXPORT_ROWS`로 표기되어 로더가 자동 거부한다.

---

### ② 정규화 — 텍스트를 판정 가능한 신호로 바꾸기

**무엇을 하는가.** 탭으로 나뉜 한 줄을 컬럼으로 쪼개고, 각 기사에 대해 **"한국 투자자에게 의미 있는가"를 판정하는 신호들을 계산**한다. 여기가 파이프라인 전체에서 가장 규칙이 많은 곳이다.

#### 2-1. 파싱과 표준화

```
제목    Extras의 <PAGE_TITLE> 추출 → HTML 엔티티 복원 → 태그 제거 → 공백 정리
        비어 있으면 URL 슬러그에서 제목 생성 (parser-v4-title-fallback)
URL     canonicalUrl로 표준화 (추적 파라미터 fbclid/gclid/utm_* 등 제거)
날짜    DATE(UTC) → observedAt 보존, KST 변환 → eventDate
주제    V2Themes(없으면 Themes)를 ";"로 쪼개고 각 항목의 ","앞만 취해 배열화
```

깨진 행은 여기서 `quarantine`으로 빠진다.

```
parseError = "FIELD_COUNT:19" | "INVALID_DATE" | "INVALID_URL" | ZIP 오류
```

**`observedAt`(UTC)과 `eventDate`(KST)를 둘 다 남기는 이유:** 원본 사실은 보존하되, 서비스가 쓰는 "하루"는 한국 달력일이어야 한다. `2024-12-02T15:00:00Z` ~ `2024-12-03T14:59:59Z`가 `eventDate=2024-12-03`이 된다.

#### 2-2. 신호 계산 — 어떤 어휘를 보는가

판정 대상 텍스트는 `semantic_text = (제목 또는 URL).casefold()`다.

| 신호 | 판정 방법 | 어휘 예시 |
|---|---|---|
| `titleKoreaSignal` | `KOREA_TERMS` 포함 | korea, seoul, kospi, kosdaq, bank of korea, krw, 한국, 코스피, 한국은행, 원화 |
| `koreanSourceSignal` | `TranslationInfo`가 `SRCLC:KOR` **또는** 도메인이 한국 언론사 | yna.co.kr, kbs.co.kr, chosun.com, hankyung.com, koreaherald.com … (22개) |
| `explicitEconomySignal` | `ECONOMY_TERMS` 포함 **AND** hard negative 아님 | inflation, tariff, semiconductor, interest rate, 금리, 환율, 반도체, 물가 … (약 80개) |
| `hardNegativeSignal` | `NON_EVENT_TITLE_TERMS` 포함 | award, hiring, acquires, 수상, 시상식, 채용 |
| `currentEventSignal` | `RETROSPECTIVE_TERMS` **미**포함 | years ago, anniversary, historical, 주년, 년 전, 역사 속 |
| `globalImpactSignal` | `GLOBAL_IMPACT_TERMS` 포함 | united states, fed, china, opec, tariff, war, 미국, 연준, 중국, 제재 … |
| `transmissionChannels` | `TRANSMISSION_TERMS` 8종 중 매칭 | 아래 표 |
| `themeEconomySignal` | GDELT 테마가 `ECON_*` 접두 또는 지정 목록 | ECON_STOCKMARKET, WB_1240_INTEREST_RATES … |
| `koreaScope` | `V2Locations`에 한국 → `DIRECT_GEO`, 한국 출처 → `KOREAN_SOURCE`, 나머지 → `GLOBAL` | |

**파급 채널 8종** (`TRANSMISSION_TERMS`):

| 채널 | 어휘 예시 |
|---|---|
| `RATES_LIQUIDITY` | federal reserve, interest rate, 기준금리, 통화정책 |
| `TRADE_EXPORT` | tariff, export, sanctions on, 관세, 수출 규제 |
| `SUPPLY_CHAIN` | semiconductor, supply chain, rare earth, 반도체, 공급망 |
| `ENERGY_COMMODITY` | crude oil, opec, 유가, 원자재 |
| `HEALTH_ACTIVITY` ⚠️ | pandemic, covid, lockdown, 팬데믹, 봉쇄 |
| `GEOPOLITICAL_RISK` ⚠️ | war, invasion, martial law, 전쟁, 계엄, 쿠데타 |
| `FINANCIAL_RISK` | financial crisis, default, 금융위기, 부도 |
| `POLICY_REGIME` | election, tax reform, 대선, 세제 개편 |

⚠️ 표시 두 개가 `WATCH_CHANNELS`다. 이 둘은 그 자체로 경제 뉴스는 아니지만 시장에 큰 영향을 주므로 "지켜볼 것"으로 별도 취급한다.

**단어 매칭은 경계를 지킨다.**

```python
rf"(?<![0-9a-z]){escaped}(?![0-9a-z])"
```

`korea`가 `koreans` 안에서 걸리지 않는다. 공백은 `\s+`로 유연하게 매칭해 `interest  rate`(공백 2개)도 잡는다.

**도메인 매칭도 경계를 지킨다.**

```python
lowered_domain == item or lowered_domain.endswith("." + item)
```

`kbs.co.kr`은 매칭되지만 `notkbs.co.kr`은 매칭되지 않는다. 단순 `endswith`였다면 가짜 도메인이 한국 언론사로 통과했을 것이다.

#### 2-3. 세 그물 판정

세 조건은 **배타적이지 않다.** 한 기사가 두세 개에 동시에 걸릴 수 있다.

```
DIRECT_KOREA        = 현재사건 AND ( (제목한국 AND (경제어 OR 관찰채널))
                                    OR (한국출처 AND 경제어) )

GLOBAL_TRANSMISSION = 현재사건 AND 채널있음 AND 경제어 AND 글로벌영향어

CONTEXT_WATCH       = 관찰채널 AND (경제어 OR 제목한국 OR 한국출처)
```

| 그물 | 뜻 | 예시 |
|---|---|---|
| `DIRECT_KOREA` | 한국을 직접 다룸 | 한국은행 금리 결정 |
| `GLOBAL_TRANSMISSION` | 한국으로 파급되는 해외 사건 | 미 연준 금리, 반도체 수출 규제 |
| `CONTEXT_WATCH` | 지금은 아니지만 지켜볼 것 | 팬데믹 확산, 지정학 리스크 |

**`currentEventSignal`이 `DIRECT_KOREA`·`GLOBAL_TRANSMISSION`에만 붙는 이유:** "IMF 외환위기 25주년" 같은 회고 기사는 사건이 아니라 회고다. 백테스트에서 과거 사건으로 오인되면 안 된다.

#### 2-4. 점수 계산 (scoring)

```
score = 0

DIRECT_KOREA 이면:
    제목한국 AND 경제어    → +20
    한국출처 AND 경제어    → +16
    그 외                  → +10

GLOBAL_TRANSMISSION 이면  → +12
CONTEXT_WATCH 이면        → +6
채널 개수 × 3 (최대 12)   → +0 ~ +12
신뢰 도메인이면           → +4        (reuters, ap, bloomberg, 연합, ft, wsj …)

최대 48점
```

**같은 값이 두 컬럼에 저장된다.**

| 컬럼 | 용도 | 변경 정책 |
|---|---|---|
| `representativeScore` | 중복 제거 시 살아남을 행 선택, 군집 대표 기사 선택 | **동결** |
| `candidateScore` | 순위 매기기 | 실험·sweep 대상 |

**왜 같은 값을 두 벌 두는가.** 점수 가중치 실험이 **AI에게 보낼 기사 본문 자체**를 바꾸지 않게 하기 위해서다. 가중치를 바꾸면 순위는 달라져야 하지만, "같은 사건의 어느 기사를 대표로 쓸 것인가"는 흔들리면 안 된다. 그래야 실험 전후 비교가 성립한다.

> ⚠️ **현재 점수 설계의 한계.** 점수의 입력이 전부 *제목 문자열 키워드 매칭*이다. `publisherCount`(몇 개 언론사가 보도했나), `articleCount`, `burstEvidence` 같은 **사건 크기 신호가 점수에 전혀 들어가지 않는다.** 이 값들은 군집화 이후에야 계산되는데 점수는 군집화 이전 기사 단위에서 매겨지기 때문이다.
>
> 또한 가능한 점수 값이 사실상 20~30가지뿐이라 동점이 대량 발생하고, 동점은 `observedAt`(먼저 관측된 것)으로 갈린다. 뉴스 중요도와 무관한 기준이다.
>
> 그리고 `min(12, 채널×3)`의 상한 12가 `DIRECT_KOREA` 최저점 10보다 크다. 채널 4개가 걸린 `CONTEXT_WATCH`(6+12+4=22)가 약한 한국 직접 뉴스(10)를 이긴다. 채널 판정은 단순 키워드 매칭이라 오탐이 쉬운데 가중치가 과하다.
>
> 개선 방향은 [9장](#9-현재-상태와-남은-일)에 정리했다.

#### 2-5. 중복 제거

```
같은 articleKey(= canonicalUrl의 SHA-256)끼리 묶고
  representativeScore 내림차순 → observedAt → sourceArchive → rowNumber
순으로 1등만 남긴다
```

같은 기사가 여러 슬롯·여러 경로로 중복 수집되므로 URL 기준으로 한 건만 남긴다.

#### ② 결과 데이터 — `feature_snapshot` (Parquet)

| 컬럼 | 예시 | 설명 |
|---|---|---|
| `observedAt` | `2024-12-02 15:15:00` | UTC 원본 시각 |
| `eventDate` | `2024-12-03` | KST 달력일 |
| `stream` | `ENGLISH` | 영어판 / 번역판 |
| `domain` | `reuters.com` | |
| `url` / `canonicalUrl` | `https://www.reuters.com/markets/...` | 표준형 |
| `articleKey` | `a3f9b2…` | canonicalUrl의 SHA-256 |
| `title` | `Korea shares slide as ...` | |
| `themes` | `["ECON_STOCKMARKET","ECON_INTEREST_RATE"]` | |
| `tone` | `-3.42` | |
| `koreaScope` | `DIRECT_GEO` | |
| `candidateReasons` | `["DIRECT_KOREA"]` | 세 그물 결과 |
| `transmissionChannels` | `["TRADE_EXPORT","FX"]` | |
| `candidateScore` / `representativeScore` | `24` / `24` | |
| `titleKoreaSignal` 외 6개 | `true` / `false` | 판정 근거 낱개 |
| `parserVersion` 외 3개 | `gkg-v2.1-parser-v4-title-fallback` … | 생성 규칙 버전 |

**판정 근거를 낱개로 저장하는 이유:** 나중에 "이 기사가 왜 뽑혔나 / 왜 안 뽑혔나"를 한 건씩 역추적할 수 있어야 한다. 점수만 저장하면 불가능하다.

---

### ③ 집계 — "집계"가 정확히 무엇을 세는가

**무엇을 하는가.** 기사 단위 데이터를 **날짜별·주제별로 세어서 통계표 세 개**를 만든다. 이건 결과물이 아니라 **다음 단계(급증 탐지)의 재료**다.

| 산출물 | 묶는 기준 | 세는 것 |
|---|---|---|
| `daily_totals` | eventDate × stream × sourceLanguage | 기사 수, 고유 URL 수, 언론사 수 |
| **`daily_theme_counts`** | eventDate × stream × **theme** × koreaScope | 고유 URL 수, 언론사 수, 평균 논조 |
| `daily_geo_counts` | eventDate × stream × 국가코드 | 고유 URL 수, 언론사 수, 평균 논조 |

가운데 것이 급증 탐지에 쓰인다.

**만드는 방법.**

```python
# 기사 1건이 테마 3개를 가지면 3행으로 펼친다
article_themes = article_index.select(..., F.explode("themes").alias("theme"))

article_themes.groupBy("eventDate", "stream", "theme", "koreaScope").agg(
    F.countDistinct("canonicalUrl").alias("uniqueUrlCount"),   # 서로 다른 기사 수
    F.countDistinct("domain").alias("publisherCount"),         # 서로 다른 언론사 수
    F.avg("tone").alias("avgTone"),
)
```

**왜 `countDistinct(canonicalUrl)`인가.** 단순 `count(*)`가 아니라 고유 URL 수를 센다. 같은 기사가 어떤 경로로든 여러 행으로 들어와도 1로 센다. 그래야 "**몇 개의 서로 다른 기사가** 이 주제를 다뤘나"라는 의미가 성립한다. 단순 건수는 수집 중복에 오염된다.

**왜 `publisherCount`를 따로 세는가.** 한 언론사가 같은 주제로 30건을 쏟아낸 것과, 30개 언론사가 한 건씩 쓴 것은 전혀 다른 사건이다. 뒤쪽이 진짜 큰 뉴스다.

**왜 `koreaScope`를 묶는 기준에 넣는가.** "금리"라는 주제도 한국 직접 뉴스에서의 평소 건수와 글로벌 뉴스에서의 평소 건수가 다르다. 섞으면 기준선이 흐려진다.

**⚠️ 가장 중요한 제약 — 모집단.**

이 집계는 **필터 전 중복제거 기사 전체**에서 만들어야 한다. 후보만 남긴 입력으로 만들면 모집단이 달라져 급증 판정이 왜곡된다. 이를 막기 위해 모든 행에 출처 표기가 함께 저장된다.

```
aggregationVersion = "daily-theme-counts-v1"
parserVersion      = "gkg-v2.1-parser-v4-title-fallback"
scopeRuleVersion   = "korea-scope-v5.3-domain-boundary"
population         = "DEDUP_ARTICLES_BEFORE_FILTER"
```

`population`이 다른 집계를 기준선으로 넘기면 `BASELINE_THEME_COUNTS_INCOMPATIBLE`로 거부한다.

#### ③ 결과 데이터 — `daily_theme_counts` (Parquet)

| eventDate | stream | theme | koreaScope | uniqueUrlCount | publisherCount | avgTone |
|---|---|---|---|---:|---:|---:|
| 2024-12-03 | ENGLISH | ECON_STOCKMARKET | GLOBAL | 412 | 88 | -2.1 |
| 2024-12-03 | ENGLISH | ECON_INTEREST_RATE | DIRECT_GEO | 37 | 12 | -1.4 |

---

### ④ 급증 탐지 — "오늘 유난히 시끄러운 주제"

**무엇을 하는가.** 주제별로 최근 28일 기준선을 만들고, 오늘이 그 기준에서 얼마나 벗어났는지 계산한다.

```mermaid
flowchart LR
    A["오늘 건수<br/>412"] --> C
    B["최근 28일 기준선<br/>중앙값 95 / MAD 18"] --> C
    G{"기준선 일수<br/>≥ 7일?"} -->|"아니오"| H["baselineAdequacy<br/>= INSUFFICIENT<br/>판정 자체를 안 함"]
    G -->|"예"| C
    C{"robustZ ≥ 3.0<br/>또는<br/>MAD=0 & 오늘 ≥ 중앙값+3"} -->|"예"| D{"오늘 언론사 ≥ 2<br/>AND 고유기사 ≥ 3"}
    C -->|"아니오"| E["isBurst = false"]
    D -->|"예"| F["isBurst = true"]
    D -->|"아니오"| E
```

**계산식.**

```
baselineDays   = 최근 28일 중 그 주제 데이터가 있는 날 수
baselineMedian = 그 날들의 uniqueUrlCount 중앙값
baselineMad    = median( |각 날 건수 − baselineMedian| )      ← 중앙값 절대편차

robustZ = 0.6745 × (오늘 건수 − baselineMedian) / baselineMad     (MAD > 0일 때)

isBurst = baselineDays ≥ 7
      AND 오늘 publisherCount ≥ 2
      AND 오늘 uniqueUrlCount ≥ 3
      AND ( robustZ ≥ 3.0
            OR (baselineMad = 0 AND 오늘 건수 ≥ baselineMedian + 3) )
```

**왜 평균이 아니라 중앙값(median)인가.** 평균은 이상치에 오염된다. 12월 3일에 대형 사건으로 건수가 10배 뛰면, 그 값이 평균에 섞여 **그 뒤 28일 동안 기준선이 부풀고 후속 사건을 못 잡는다.** 중앙값은 극단값 하나에 거의 움직이지 않는다.

**`0.6745`는 무엇인가.** 정규분포에서 MAD를 표준편차로 환산하는 상수다. 이 보정을 넣어야 `robustZ ≥ 3.0`이 일반적인 "3 시그마"와 같은 의미가 된다.

**`MAD = 0` 예외가 필요한 이유.** 과거 28일이 전부 같은 값(예: 매일 0건)이면 MAD가 0이 되어 나눗셈이 불가능하다. 이때는 z 대신 **"중앙값보다 3건 이상 많으면 급증"**이라는 절대 기준으로 대체한다. 평소 0건이던 주제가 갑자기 5건 나오는 게 진짜 신호이기 때문이다.

**`publisherCount ≥ 2`, `uniqueUrlCount ≥ 3` 하한이 필요한 이유.** 통계적으로는 튀어도 한 언론사가 혼자 3건 쓴 것은 사건이 아니다. 최소 2개 언론사가 다뤄야 한다.

**⚠️ `isBurst = false`와 `baselineAdequacy = INSUFFICIENT`를 별도 컬럼으로 두는 이유.** "급증이 아니었다"와 "판단할 과거 데이터가 없었다"는 전혀 다른 사실이다. 후자를 전자로 기록하면 나중에 복구할 수 없다.

**기준선 이어 쓰기.** 한 실행은 보통 하루~며칠만 읽으므로 28일 기준선이 없다. 이전 실행이 남긴 `daily_theme_counts`를 `--baseline-theme-counts`로 넘기면 역사로 합쳐 쓴다. 이때:

- 이번 실행에 있는 날짜의 저장 행은 버린다 (같은 날 재실행 시 이중 계산 방지)
- 완전히 같은 행은 하나로 합친다 (중앙값·MAD 중복 가중 방지)
- 같은 키에 값이 다르면 `BASELINE_THEME_COUNTS_CONFLICT`로 거부
- 저장 집계에 없는 날은 0건이 아니라 **결손**으로 남아 `baselineDays`가 줄어든다

#### ④ 결과 데이터 — `theme_burst_observations` (Parquet)

| 컬럼 | 예시 |
|---|---|
| `eventDate`, `stream`, `theme`, `koreaScope` | 2024-12-03 / ENGLISH / ECON_STOCKMARKET / GLOBAL |
| `currentUniqueUrlCount` | `412` |
| `baselineMedian` | `95` |
| `baselineMad` | `18` |
| `baselineDays` | `28` |
| `robustZ` | `11.9` |
| `zeroVarianceBaseline` | `false` |
| `baselineAdequacy` | `ADEQUATE` / `INSUFFICIENT` |
| `isBurst` | `true` |
| `burstMethod` | `PILOT_ROBUST_BASELINE` |
| `thresholdVersion` | `pilot-v1` |

---

### ⑤ 후보 선별 — 세 그물 통과분에 급증 근거 붙이기

**무엇을 하는가.** ②에서 계산해 둔 신호로 걸러내고, ④의 급증 판정을 기사에 연결한다.

```
후보 자격 = 현재사건 AND NOT 하드네거티브 AND 경제어
        AND (테마경제 OR 제목한국 OR 한국출처 OR 글로벌영향)
```

그다음 기사의 테마 배열을 펼쳐 급증 관측 테이블과 연결한다. 그 기사의 테마 중 하나라도 그날 급증이면:

```
candidateReasons 에 "BURST_THEME" 추가
candidateScore   에 +10
burstEvidence    = CONFIRMED
```

**`burstEvidence`가 4단계인 이유.**

| 값 | 의미 |
|---|---|
| `CONFIRMED` | 급증이 확인됨 |
| `NOT_CONFIRMED` | 충분한 기준선이 있었고, 급증이 아니었음 |
| `INSUFFICIENT_BASELINE` | 기준선이 7일 미만이라 판단하지 않음 |
| `NOT_EVALUATED` | 급증 판정 자체를 돌리지 않음 |

"급증 아님"과 "판단 못 함"과 "안 봄"을 구분해서 남긴다.

#### ⑤ 결과 데이터 — `candidates` (Parquet)

②의 컬럼 + 다음:

| 컬럼 | 예시 |
|---|---|
| `burstThemes` | `["ECON_STOCKMARKET"]` |
| `burstEvidence` | `CONFIRMED` |
| `baselineDaysMax` | `28` |
| `candidateReasons` | `["DIRECT_KOREA","BURST_THEME"]` |
| `candidateScore` | `34` |

**11,522 → 75건 (99.3% 감소).** 이 단계가 비용 구조 전체를 결정한다.

---

### ⑥ 군집 + 순위 — 기사를 사건으로, 사건에 등수를

**무엇을 하는가.** 같은 사건을 다룬 기사들을 하나로 묶고, 날짜별로 줄을 세운다.

```mermaid
flowchart TD
    A1["로이터: Korea shares slide..."] --> C
    A2["블룸버그: Korean stocks tumble..."] --> C
    A3["연합: 코스피 급락..."] --> C
    C{"같은 eventDate +<br/>정규화 제목 동일?"}
    C -->|"예"| D["storyKey = story-a3f9b2…"]
    D --> E["대표 기사 1건<br/>representativeScore 최고"]
    D --> F["articleCount = 213<br/>publisherCount = 47"]
    D --> G["sourceOptions<br/>URL별 1건, 최대 50개"]
    D --> H["candidateReasonsUnion<br/>소속 전원의 합집합"]
    E & F & G & H --> I["publishable 만<br/>날짜별 sparkRank 부여"]
```

#### 6-1. 묶는 규칙

```python
title_key = 소문자화 후 [^0-9a-z가-힣]+ → 공백
basis     = len(title_key) >= 12 ? title_key : canonicalUrl
storyKey  = "story-" + sha256(eventDate|basis)[:20]
```

**제목이 12자 미만이면 제목으로 묶지 않고 URL로 묶는다(= 혼자 남는다).** 짧은 제목("Market update" 등)이 우연히 겹쳐 전혀 다른 사건이 합쳐지는 것을 막기 위해서다.

**왜 이렇게 보수적인가.** 서로 다른 사건을 잘못 합치면 하나가 통째로 사라진다. 같은 사건이 조금 중복되면 비용만 약간 더 든다. 손실이 비대칭이므로 보수적인 쪽을 택한다.

#### 6-2. 대표 기사와 대체 주소

```
대표 기사    representativeScore ↓ → observedAt ↑ → canonicalUrl ↑   중 1등
sourceOptions  canonicalUrl별 1건씩
               isTrustedDomain ↓ → representativeScore ↓ → observedAt ↑
               최대 50개 보관
clusterTitles  제목 기준 최대 10개
```

**`sourceOptions`가 필요한 이유.** 대표 기사의 본문 다운로드가 막히면(403/429, 유료 장벽 등) 같은 사건의 다른 언론사 주소로 넘어간다. 대표 하나만 저장하면 그 사건을 통째로 잃는다.

#### 6-3. 집계 컬럼 — 여기서 새로 생기는 값

```python
articleCount              = count(*)                      # 묶인 기사 수
publisherCount            = countDistinct(domain)         # 서로 다른 언론사 수
maxCandidateScore         = max(candidateScore)
candidateReasonsUnion     = 소속 전원의 candidateReasons 합집합
transmissionChannelsUnion = 〃
burstThemesUnion          = 〃
```

**"대표의 값"과 "전원의 합집합"을 구분하는 이유.** 대표 기사는 `DIRECT_KOREA`만 가졌어도, 같은 사건의 다른 기사가 `GLOBAL_TRANSMISSION`을 가졌을 수 있다. 사건 단위 판단은 합집합으로 해야 한다. 반면 AI에 보낼 본문은 대표 기사 하나다.

#### 6-4. 순위 부여

```python
publishable = candidateReasonsUnion 에 DIRECT_KOREA 또는 GLOBAL_TRANSMISSION 포함

sparkRank = row_number() over (
    partition by eventDate
    order by candidateScore desc, observedAt asc, canonicalUrl asc, storyKey asc
)
```

- **날짜별**로 1, 2, 3… 을 매긴다
- `CONTEXT_WATCH` 전용 군집은 `sparkRank = null`로 남긴다 — **삭제하지 않고 감사용으로 보존**한다
- 규칙에 `rankingPolicyVersion` 딱지를 붙여 저장한다

**왜 Spark에서 순위를 정하는가.** 예전에는 Spark와 Python 양쪽에 순위 로직이 있었다. 둘이 같은 답을 내야 하는데 조용히 어긋날 구멍이 있다. 예를 들어 동점 시 URL 정렬에서 Spark는 UTF-8 바이트 순, Python은 유니코드 코드포인트 순을 쓴다. 영문 URL은 같지만 비ASCII가 섞이면 달라질 수 있다. **로직을 한 곳에만 두면 이 버그 종류가 통째로 사라진다.**

#### ⑥-5. 품질 리포트의 두 목록

품질 리포트에는 목적이 다른 두 목록이 함께 기록된다.

| 목록 | 의미 | 용도 |
|---|---|---|
| `topCandidates` | 구간 전체에서 점수가 높은 후보 Top-K | 군집·점수 품질을 눈으로 비교하는 진단용 |
| `gmsCandidates` | `sparkRank <= gmsPerDayCap`인 후보 | 실제 Python intake와 GMS가 처리할 대상 |

따라서 `topCandidates`에 보이지 않는 기사가 GMS 대상이 될 수 있다. 날짜별 순위와 하루 cap을 반영한 `gmsCandidates`가 실제 운영 경로의 기준이고, 기대 사건 검증도 이 목록을 기준으로 `gmsStatus`를 판정한다. 두 목록을 섞지 않아야 “진단용 Top 20”과 “비용이 발생하는 실제 대상”을 정확히 비교할 수 있다.

#### ⑥ 결과 데이터 — `ranked_shortlist` (Parquet)

| 컬럼 | 예시 | 비고 |
|---|---|---|
| `storyKey` | `story-a3f9b2c71d04e8…` | |
| `title`, `url`, `domain` | (대표 기사 1건) | |
| `articleCount` | `213` | **군집화로 새로 생김** |
| `publisherCount` | `47` | **군집화로 새로 생김** |
| `candidateReasonsUnion` | `["BURST_THEME","DIRECT_KOREA","GLOBAL_TRANSMISSION"]` | |
| `transmissionChannelsUnion` / `burstThemesUnion` | 〃 | |
| `clusterTitles` | `["Korea shares slide…","코스피 급락…", …]` | 최대 10개 |
| `sourceOptions` | `[{url, domain, title, isTrustedDomain, …}, …]` | 최대 50개 |
| `maxCandidateScore` | `34` | |
| `sparkRank` | `1` | 비대상은 `null` |
| `clusterVersion`, `rankingPolicyVersion` | `conservative-title-day-v1`, `date-candidate-score-v1` | |

---

### ⑦ 인수인계 — 지문 봉인해서 파일로

**무엇을 하는가.** Spark와 Python은 **서로 호출하지 않는다.** 파일로만 주고받는다.

```mermaid
sequenceDiagram
    participant S as Spark (JVM)
    participant F as 파일 (export 폴더)
    participant P as Python intake
    participant G as GMS (LLM)

    S->>F: 사건별 JSONL 작성 (정규형)
    S->>F: 줄 지문 → 파티션 지문 → 전체 지문
    S->>F: completion-manifest.json ("complete": true)
    Note over S: Spark 종료

    Note over P: 나중에 시작 (다른 서버여도 됨)
    P->>F: 읽기
    P->>P: ① complete 도장 확인
    P->>P: ② 줄 재직렬화 → 원본 바이트 대조
    P->>P: ③ eventDate = 폴더명 대조
    P->>P: ④ rankingPolicyVersion 대조
    P->>P: ⑤ 파티션 지문 → 전체 지문 재계산
    P->>P: 필터 → sparkRank 정렬 → cap
    P->>P: candidates.json 작성 (+지문)
    P->>P: 호출 직전 지문 재검증
    P->>G: 선정분만 호출
```

**왜 파일로 주고받는가.**

1. **시간·환경 분리** — Spark는 리눅스 서버에서 밤새, Python은 다음 날 다른 환경에서 돌려도 된다. 어제 만든 export로 오늘 다시 돌려도 결과가 같다.
2. **조용한 실패 차단** — Spark가 파일 쓰는 도중 죽으면 반쯤 쓰인 폴더가 남는다. 겉보기엔 정상이라 그대로 쓰면 "그날 뉴스가 적었네"로 착각한다. `complete` 도장이 없으면 무조건 거부한다.
3. **비용 보호** — 여기서 실수하면 잘못된 기사에 AI 크레딧이 나가고, 되돌릴 수 없으며, 결과가 쓰레기인 줄도 모른다.

**지문을 만드는 방법.** 줄을 **정규형**(키 정렬, 공백 없음, 소수점 금지)으로 직렬화해 SHA-256을 찍고, 파티션별로 모아 다시 찍고, 전체를 다시 찍는다. 읽는 쪽이 같은 규칙으로 재계산해 대조한다.

#### ⑦ 결과 데이터 — intake export (JSONL)

```
📁 export/
   📄 completion-manifest.json
   📁 eventDate=2024-12-03/
      📄 part-00000.jsonl
```

```json
{"burstThresholdVersion":"pilot-v1","candidateRuleVersion":"candidate-score-v1",
 "cluster":{"articleCount":213,"baselineDaysMax":28,"burstEvidence":"CONFIRMED",
            "burstThemes":["ECON_STOCKMARKET"],
            "candidateReasons":["BURST_THEME","DIRECT_KOREA","GLOBAL_TRANSMISSION"],
            "maxCandidateScore":34,"publisherCount":47,
            "transmissionChannels":["FX","TRADE_EXPORT"]},
 "clusterVersion":"conservative-title-day-v1","eventDate":"2024-12-03",
 "filterRuleVersion":"three-net-v5.3-domain-boundary",
 "koreaScopes":["DIRECT_GEO","GLOBAL"],
 "rankingPolicyVersion":"date-candidate-score-v1","runId":"kst-20241203",
 "schemaVersion":"spark-intake-export.v3",
 "scopeRuleVersion":"korea-scope-v5.3-domain-boundary",
 "sourceOptionCount":47,"sourceOptionsTruncated":false,
 "sourceOptions":[{"canonicalUrl":"...","domain":"reuters.com","isTrustedDomain":true,
                   "observedAt":"2024-12-02T15:15:00","title":"Korea shares slide...",
                   "sourceArchive":"20241202151500.gkg.csv.zip","sourceChecksum":"...",
                   "sourceLanguage":"eng","url":"..."}],
 "sparkRank":1,"storyKey":"story-a3f9b2c71d04e8...","streams":["ENGLISH"]}
```

> `cluster.candidateReasons`에는 **합집합**(`candidateReasonsUnion`)이 들어간다. 사건 단위 판단이기 때문이다.

현재 `spark-intake-export.v3`를 기본 계약으로 사용한다. 과거 `spark-intake-export.v2`는 순위 메타데이터가 없으므로 호환 독자로 읽을 수 있지만, 새 v3 산출물은 `rankingPolicyVersion`, `sparkRank`, `scopeRuleVersion`을 반드시 검증한다. 순위 정책이 맞지 않으면 Python intake가 조용히 섞지 않고 중단한다. 기본 export는 날짜별 GMS shortlist 상위 100건만 내보내며, 전체 ranked cluster Parquet는 별도로 보존한다. 이 범위는 `exportPopulation`에 기록된다.

```json
// completion-manifest.json
{"schemaVersion":"spark-intake-export.v3","complete":true,"runId":"kst-20241203",
 "recordCount":1247,"artifactHash":"f0af193e...",
 "canonicalizationVersion":"canonical-json.v1",
 "rankingPolicyVersion":"date-candidate-score-v1","writerMode":"DRIVER_LOCAL",
 "exportPopulation":"TOP_100_PER_DAY","canonicalByteCount":987654,
 "partitions":[{"eventDate":"2024-12-03","count":100,"partitionHash":"..."}],
 "archives":[{"sourceArchive":"...","sourceChecksum":"..."}]}
```

---

### ⑧ 최종 선정 — Python이 AI에 보낼 목록을 정하는 법

**무엇을 하는가.** 검증된 export에서 조건에 맞는 것만 남기고, Spark가 정한 순위대로 정렬한 뒤, 개수 상한을 적용한다. 따라서 Python intake는 주 순위 계산기가 아니라 **안전 게이트이자 최종 비용 상한**이다. Spark가 후보를 넓게 보존하고 Python이 기간·출처·기사량·도메인 조건을 마지막으로 확인한다.

```mermaid
flowchart TD
    A["export 레코드<br/>기본 날짜별 Top 100"] --> B{"요청 기간<br/>안에 있나?"}
    B -->|"아니오"| B1["조용히 제외"]
    B -->|"예"| C{"DIRECT_KOREA 또는<br/>GLOBAL_TRANSMISSION?"}
    C -->|"아니오"| C1["skip: CANDIDATE_REASON_INELIGIBLE"]
    C -->|"예"| D{"언론사 ≥ 3<br/>AND 기사 ≥ 5?"}
    D -->|"아니오"| D1["skip: MAJOR_NEWS_TOO_FEW_*"]
    D -->|"예"| E{"사용 가능한<br/>출처 URL 있나?"}
    E -->|"아니오"| E1["skip: 도메인 차단"]
    E -->|"예"| F["eligible"]
    F --> G["sparkRank 순 정렬"]
    G --> H{"per_day_cap<br/>초과?"}
    H -->|"예"| H1["제외"]
    H -->|"아니오"| I{"limit<br/>도달?"}
    I -->|"예"| I1["중단"]
    I -->|"아니오"| J["selected → candidates.json"]
    J --> K["select_major_news<br/>최종 cap 재적용"]
    K --> L["GMS 호출"]
```

#### 8-1. 걸러내기

| 조건 | 탈락 코드 |
|---|---|
| 요청 기간 밖 | (조용히 제외) |
| `DIRECT_KOREA`·`GLOBAL_TRANSMISSION` 둘 다 없음 | `CANDIDATE_REASON_INELIGIBLE` |
| `publisherCount < 3` | `MAJOR_NEWS_TOO_FEW_PUBLISHERS` |
| `articleCount < 5` | `MAJOR_NEWS_TOO_FEW_ARTICLES` |
| 건수 값이 이상 (`articles < publishers` 등) | `MAJOR_NEWS_VOLUME_UNAVAILABLE` |
| 모든 출처가 차단 도메인 | (도메인 코드) |

**탈락한 것도 `skipped` 목록에 코드와 함께 남긴다.** 왜 빠졌는지 나중에 확인할 수 있어야 한다.

**`CONTEXT_WATCH` 전용이 여기서 탈락하는 이유.** 배경 참고용은 AI 비용을 쓸 만큼의 사건이 아니다. 다만 Spark 출력에는 남아 있어 감사할 수 있다.

#### 8-2. 줄 세우기

```python
if sparkRank 있음:   (0, sparkRank, eventDate, storyKey)      # Spark 순위 그대로
else:                (1, -publisherCount,
                         burstEvidence=='CONFIRMED' ? 0 : 1,
                         -articleCount, -maxCandidateScore,
                         eventDate, storyKey)                  # 옛 Python 방식
```

`rankSource` 필드에 `SPARK_DATE_RANK` / `PYTHON_FALLBACK` 중 무엇을 썼는지 기록한다. **Spark 순위가 있으면 Python은 자기 판단을 하지 않는다.**

**안전장치 두 개.**

```
일부만 sparkRank 있음         →  RANKING_METADATA_INCOMPLETE 로 중단
manifest의 순위 규칙 버전 불일치 →  RANKING_POLICY_UNSUPPORTED 로 중단
```

> ⚠️ `sparkRank`는 **날짜별** 순위이므로, 정렬 결과는 "모든 날의 1위 → 모든 날의 2위 → …" 라운드로빈이 된다. 14일 구간에 `limit=20`이면 각 날 1위 14건 + 앞선 6일의 2위 6건이 뽑힌다. 옛 방식(구간 전역 best-first)과 분포가 다르다.

#### 8-3. 개수 자르기

```python
per_day_cap   # 하루 최대 N건
limit         # 전체 최대 N건
story_cap     # AI 호출 직전 최종 상한
```

#### 8-4. AI 호출 직전 최종 게이트

`candidates.json`을 읽을 때 엔트리 지문을 **재계산해서** 매니페스트와 대조하고, 그다음 `select_major_news`가 **intake가 정한 순서를 그대로 유지한 채** 최종 cap을 건다.

```python
"""Keep verified intake order. Failed fetches do not refill the attempt cap."""
```

**본문 다운로드가 실패해도 그 자리를 다음 후보로 채우지 않는다.** 채우면 "실패할 때마다 AI 호출이 늘어나는" 구조가 되어 비용이 통제되지 않는다.

**검증을 두 번(⑦의 ②단계와 여기) 하는 이유.** 그 사이에 Python이 만든 `candidates.json`이 끼어 있다. 돈이 나가기 직전에 마지막으로 한 번 더 본다.

#### ⑧ 결과 데이터 — `candidates.json` (JSON)

```json
{"schemaVersion":"news-candidates.v1","analysisMode":"CATALOG",
 "requestedRange":{"start":"2024-12-03","end":"2024-12-03"},
 "intakePolicyVersion":"intake-policy.v4-ranked-cap",
 "marketContextSha256":null,
 "candidates":[
   {"storyKey":"story-a3f9b2...","eventDate":"2024-12-03",
    "selection":{"rank":1,"scoreRank":1,"rankSource":"SPARK_DATE_RANK",
                 "intakePolicyVersion":"intake-policy.v4-ranked-cap",
                 "features":{"publisherCount":47,"articleCount":213,
                             "burstEvidence":"CONFIRMED","maxCandidateScore":34}},
    "sourceOptions":[{"...최대 5개..."}],
    "candidateEntrySha256":"9b2c71..."}]}
```

`rank`(최종 선정 순번)와 `scoreRank`(Spark 원본 순위)를 따로 기록해 필터에서 몇 건이 빠졌는지 역추적할 수 있게 한다.

운영 경로에서 `gmsCandidates`와 Python이 만든 `candidates.json`은 같은 날짜별 순위·cap을 사용해야 한다. 검증 리포트에서 두 목록의 storyKey를 대조해 누락·순서 변경을 확인하고, 불일치하면 GMS 호출을 시작하지 않는다.

---

### ⑨ AI 처리 — 5단계와 그 안전장치

**무엇을 하는가.**

```mermaid
flowchart LR
    A["추출<br/>EXTRACT"] --> B{"형식<br/>정상?"}
    B -->|"아니오"| C["수리<br/>REPAIR"]
    B -->|"예"| D["검수<br/>REVIEW"]
    C --> D
    D --> E["제목 번역<br/>TITLE_TRANSLATE"]
    E --> F["번역 제목 검수<br/>TITLE_REVIEW"]
    F --> G["발행 후보"]
```

| 단계 | 하는 일 |
|---|---|
| **추출** | 기사에서 "무슨 사건, 언제, 한국 경제에 어떤 영향"을 구조화된 필드로 뽑음 |
| **수리** | 출력이 스키마에 안 맞으면 오류를 알려주고 한 번 더 시도 |
| **검수** | 뽑아낸 사실이 **실제 원문 문장에 있는지** 재확인 (환각 차단) |
| **번역** | 제목을 한국어로 |
| **제목 검수** | 번역된 제목을 다시 검수 |

**입력 형식** (`relevance-input-v2.8`) — 기사 본문을 **문장에 번호를 매겨서** 넣는다(v2.9 증거 계약).

```json
{"clusterId":"story-a3f9b2...","marketTimezone":"Asia/Seoul","analysisMode":"CATALOG",
 "sources":[{"sourceId":"SRC-...","url":"...","publisher":"reuters.com",
             "publishedAt":"2024-12-03T09:12:00Z",
             "sentences":[{"id":1,"text":"Korean stocks fell sharply..."},
                          {"id":2,"text":"The won weakened past 1,440..."}]}]}
```

**문장에 번호를 매기는 이유.** 모델이 사실을 뽑을 때 **근거 문장 번호를 같이 내게** 한다. 그러면 검수 단계에서 "그 번호의 문장에 진짜 그 내용이 있나"를 기계적으로 확인할 수 있다. 번호가 없으면 검수가 다시 주관적 판단이 된다.

**안전장치.**

| 장치 | 내용 |
|---|---|
| 호출 횟수 상한 | `max-gms-calls` — 초과 시 중단 |
| 크레딧 상한 | `campaign_max_credits` — 최악의 경우를 먼저 예약하고 실제 사용량으로 정산 |
| 출력 길이 상한 | `completion-cap` |
| 캐시 | 같은 입력이면 재호출하지 않음 (실험 반복이 무료) |
| 모델 핀 | 설정 모델 ≠ 실제 모델이면 원문·금융 수집 **전에** 중단 |
| 가계부(ledger) | 호출마다 목적·토큰·추정 크레딧·소요 시간 기록 |

#### ⑨ 결과 데이터 — GMS 출력 (`relevance-output-v2.8`)

필수 필드 24개. 주요 항목:

| 필드 | 가능한 값 |
|---|---|
| `decision` | `PUBLISH_CANDIDATE` / `NEEDS_REVIEW` / `REJECT` |
| `marketSelection` | `PERIOD_CORE_CANDIDATE` / `CONTEXT_ONLY` / `NEEDS_REVIEW` / `EXCLUDE` |
| `eventType` | `MONETARY_POLICY` / `TRADE_POLICY` / `MARKET_STRESS` 외 (11종) |
| `eventStatus` | `REALIZED` / `OFFICIALLY_ANNOUNCED` / `EXPECTED` / `UNKNOWN` |
| `connectionType` | `DIRECT` / `TRANSMISSION` / `NONE` |
| `primaryChannel` | `INTEREST_RATE` / `FX` / `TRADE` 외 (13종) |
| `economicRelevance` | `HIGH` / `MEDIUM` / `LOW` / `NONE` |
| `causalEvidence` | `STRONG` / `MODERATE` / `WEAK` / `NONE` |
| `dateBasis` | `EXPLICIT_SOURCE_DATE` / `EXACT_TIME_CONVERTED_TO_KST` / `PUBLISHED_AT_KST_FALLBACK` / `UNKNOWN` |
| `confidence` | `0.94` |
| `reportedFactDrafts` | 사실 문장 + **근거 문장 번호** |
| `possibleImpactPaths`, `uncertainties`, `relatedAssets` | 배열 |

**거의 전부 열거형(enum)인 이유.** 자유 서술을 최소화해 모델이 지어낼 여지를 줄이고, 그대로 DB 컬럼·필터로 쓸 수 있게 한다. `dateBasis`처럼 "이 날짜를 어떻게 알아냈는가"까지 남긴다.

---

### ⑩ 납품 — 체크섬 붙여 전달

**무엇을 하는가.** AI 서버는 서비스 DB를 직접 건드리지 않는다. 파일 묶음을 만들고 Back이 검증 후 반입한다.

```
📁 bundle/
   📄 issues.json      ← 실제 데이터
   📄 manifest.json    ← 파일별 SHA-256 + 커버리지
   📄 manifest.sha256  ← manifest 자체의 지문
```

동일 파일을 재전송하면 `ALREADY_RECEIVED`, 같은 버전에 다른 내용이면 충돌 오류를 반환한다.

#### ⑩ 결과 데이터

`issues.json` (합성 픽스처 `fixture-handoff.v2` 발췌):

```json
{"schemaVersion":"classet-issue-payload.v2",
 "issueDataVersion":"fixture-handoff.v2",
 "generatedAt":"2025-09-04T00:00:00Z",
 "issues":[
  {"issueId":1,
   "title":"가상 테스트용 금리 결정 1",
   "eventType":"MONETARY_POLICY",
   "eventStartDate":"2025-09-01","eventEndDate":"2025-09-01","eventScope":"DAILY",
   "score":0.94,
   "confirmedFacts":[{"text":"테스트 기관이 금리 정책 변경 계획을 1일 발표했다.",
                      "sourceIds":["FIXTURE-SOURCE-1"]}],
   "sources":[{"sourceId":"FIXTURE-SOURCE-1","publisher":"가상 테스트 기관",
               "sourceType":"OFFICIAL","url":"https://example.org/fixtures/event-1",
               "publishedAt":"2025-09-01T00:00:00Z","title":"합성 예시 1"}],
   "macroVariables":["INTEREST_RATE","RISK_OFF"],
   "affectedIndustries":["항공","금융"],
   "relatedAssets":["EQUITY","BOND","GOLD","CASH"],
   "possibleImpactPaths":[{"text":"경제활동 둔화로 …영향을 줄 가능성이 있습니다.",
                           "relatedAssets":["EQUITY"]}],
   "uncertainties":["실제 데이터가 아닌 합성 자료입니다."],
   "verification":{"method":"AUTOMATED_EVIDENCE_CHECK","semanticReviewPassed":true,
                   "publicationStatus":"PUBLISHED","extractorVersion":"fixture-v2.8"}}]}
```

```json
// manifest.json
{"schemaVersion":"classet-handoff.v2","datasetKind":"ECONOMIC_ISSUES",
 "datasetVersion":"fixture-handoff.v2","rowCount":3,
 "files":[{"name":"issues.json","bytes":4929,"sha256":"f0af193e9a58..."}],
 "coverage":{"startDate":"2025-09-01","endDate":"2025-09-03","complete":false,
             "discoveryMethod":"SYNTHETIC_FIXTURE"},
 "producer":{"name":"classet-data-pipeline",
             "policyVersion":"evidence-checked-handoff.v2",
             "inputSha256":"aa3fd7ed..."},
 "synthetic":true,
 "validationStatus":"STRUCTURE_AND_EVIDENCE_VALIDATED"}
```

`coverage.complete: false`가 **"이 기간 전부는 아님"을 파일 자체에 명시**한다. 이 값은 그대로 화면 안내 문구까지 흘러간다.

---

### ⑪ DB 반입

**무엇을 하는가.** Back이 구조를 검증한 뒤 트랜잭션으로 적재한다. JSON이 관계형 컬럼이 되고, 배열은 JSON 문자열로 저장된다.

| 컬럼 | 타입 | 예시 |
|---|---|---|
| `issue_id` + `issue_data_version` | 복합 PK | `1` + `fixture-handoff.v2` |
| `title` | varchar(500) | |
| `event_type` | varchar(40) | `MONETARY_POLICY` |
| `event_start_date` / `event_end_date` | date | **날짜 매칭에 쓰이는 컬럼** |
| `event_scope` | varchar(20) | `DAILY` |
| `score` | numeric | `0.94` |
| `publication_status` | varchar(20) | `PUBLISHED` |
| `extractor_version` | varchar(100) | `fixture-v2.8` |
| `semantic_review_passed` | boolean | `true` |
| `verification_method` | varchar(40) | `AUTOMATED_EVIDENCE_CHECK` |
| `confirmed_facts`, `sources`, `macro_variables`, `affected_industries`, `related_assets`, `possible_impact_paths`, `uncertainties` | text (JSON) | |

**PK에 `issue_data_version`이 들어가는 이유.** 버전별 데이터셋을 나란히 공존시키고, 검증이 끝난 뒤 전환할 수 있게 한다.

> **`sparkRank`는 DB에 오지 않는다.** "AI에게 무엇을 먼저 보낼까"를 정하는 내부 작업 순번이므로 완성품과 함께 갈 이유가 없다. Parquet과 JSONL까지만 존재한다.

---

### ⑫ 조회 — 날짜 겹침으로만 매칭

**무엇을 하는가.** 백테스트 수익률 계산으로 나온 급등락 구간(`ResultInterval`)의 시작~종료 날짜와, DB 이슈의 `event_start_date`~`event_end_date`가 겹치는지 본다. **AI는 개입하지 않는다.**

```json
{"portfolioId":12,"resultId":345,
 "issueDataVersion":"fixture-handoff.v2",
 "dataStatus":"AVAILABLE",
 "matchMode":"DATE_OVERLAP",
 "matchingPolicyVersion":"...","maxIssuesPerInterval":5,
 "coverage":{"startDate":"2025-09-01","endDate":"2025-09-03","complete":false,
             "note":"이 데이터셋은 기간 내 모든 경제 이슈를 보장하지 않습니다."},
 "intervals":[
   {"intervalId":9,"types":["DRAWDOWN"],
    "startDate":"2024-12-03","endDate":"2024-12-06",
    "coverageStatus":"PARTIAL",
    "issues":[
      {"rank":1,"overlapDays":2,"issueId":1,"title":"...",
       "eventType":"MONETARY_POLICY",
       "eventStartDate":"2024-12-03","eventEndDate":"2024-12-04",
       "eventScope":"DAILY",
       "confirmedFacts":["..."],"factSourceLinks":[],
       "macroVariables":["INTEREST_RATE"],"affectedIndustries":["금융"],
       "relatedAssets":["EQUITY"],"possibleImpactPaths":[],"uncertainties":[],
       "verification":{"semanticReviewPassed":true,
                       "method":"AUTOMATED_EVIDENCE_CHECK"}}]}]}
```

`matchMode: "DATE_OVERLAP"`과 `overlapDays`가 **날짜 겹침으로만 매칭한다**는 사실을 응답에 드러낸다.

---

## 5. 순위·점수가 등장하는 곳 정리

같은 단어가 여러 곳에 나오므로 구분해 둔다.

| 이름 | 계산 위치 | 범위 | 용도 |
|---|---|---|---|
| `representativeScore` | 기사 단위 (②) | 0~48 | 중복 제거 생존자, 군집 대표 기사 선택. **동결** |
| `candidateScore` | 기사 단위 (②), 군집에서 `max`로 덮어씀 (⑥) | 0~48 | 순위의 정렬 키. 실험 대상 |
| `maxCandidateScore` | 군집 단위 (⑥) | | 군집 내 최고 점수 |
| **`sparkRank`** | 군집 단위 (⑥) | 날짜별 1,2,3… | **AI에 보낼 순서.** `CONTEXT_WATCH` 전용은 `null` |
| `selection.rank` | Python (⑧) | 선정분 1,2,3… | 최종 선정 순번 |
| `selection.scoreRank` | Python (⑧) | | `sparkRank` 원본 보존 |
| `MatchedIssueResponse.rank` | Back (⑫) | 구간 내 1,2,3… | 화면 표시 순서 |

---

## 6. 금융 라인

KRX(주가)·ECOS(한국은행 금리 등)에서 실제 가격을 받아 백테스트 참고 계산을 한다.

> ⚠️ **미완성이며, 그 사실이 명시되어 있다.** 배당·액면분할·상장폐지·지수 편입 시점이 반영되지 않아 명세상의 "총수익(total return)" 백테스트 결과로 사용할 수 없다. 검증이 부족하면 금융 준비 상태를 통과시키지 않는다. 자세한 내용은 [TOTAL_RETURN_CONTRACT.md](../data-pipeline/TOTAL_RETURN_CONTRACT.md) 참조.

---

## 7. 화면에서 기간을 설정하면 AI가 도는가

**돌지 않는다.** 미리 만들어 둔 데이터셋을 날짜로 조회할 뿐이다.

```mermaid
flowchart LR
    subgraph A["방식 A — 실시간 (채택 안 함)"]
        A1["버튼 클릭"] --> A2["AI가 5년치 뉴스 읽기 시작"] --> A3["수십 초 대기"]
    end
    subgraph B["방식 B — 사전 구축 (채택)"]
        B1["밤에 미리 AI 처리 → DB 적재"] -.-> B3
        B2["버튼 클릭"] --> B3["날짜로 조회"] --> B4["즉시 응답"]
    end
```

| | 실시간 (A) | 사전 구축 (B) |
|---|---|---|
| 응답 속도 | 수십 초 ~ 수 분 | 즉시 |
| 비용 | 누를 때마다 발생 | 미리 한 번 |
| 같은 기간을 두 번 조회하면 | **답이 다를 수 있음** | 항상 동일 |
| 동시 사용자 100명 | 비용 100배 | 변화 없음 |

세 번째 항목이 결정적이다. 투자 서비스에서 같은 조건에 다른 답이 나오면 신뢰가 성립하지 않는다.

`ResultIssueService`의 클래스 주석이 이를 그대로 적고 있다.

> 백테스트 계산 후 `ResultInterval`과 경제 이슈를 **날짜로만 매칭**한다.

그리고 같은 클래스에 다음 상수가 있다.

```java
AVAILABLE_NOTE   = "이 데이터셋은 기간 내 모든 경제 이슈를 보장하지 않습니다.";
UNAVAILABLE_NOTE = "경제 이슈 데이터가 아직 준비되지 않았습니다.";
```

**미리 만들어 둔 것만 보여준다는 사실을 화면에 그대로 노출한다.**

### 백테스트 전용 모드 (오프라인)

"점수 높은 순으로 AI가 처리"하는 부분은 **오프라인 배치 안에** 있다. 과거 구간을 분석할 때는 `RETROSPECTIVE_BACKTEST` 모드가 추가로 켜진다.

**미래 정보 차단 (look-ahead bias 방지).** 과거 구간을 분석하면서 그 이후에 쓰인 기사를 읽으면 당연히 잘 맞히지만 아무 의미가 없다. `_historical_period_context`가 이를 막는다.

```
analysisAsOfAt = "이 시점까지만 아는 것으로 한다" (market_context에 고정 기록)

기사 발행시각 > analysisAsOfAt  →  SOURCE_AFTER_ANALYSIS_AS_OF → 해당 기사 건너뜀
발행시각에 타임존 없음           →  PUBLICATION_TIMESTAMP_UNVERIFIED → 거부
```

GDELT가 수집한 시각(`observedAt`)이 아니라 **기사가 실제 발행된 시각**을 쓴다. 수집 지연이 실제 발행 시점을 왜곡하면 안 되기 때문이다.

**시장 맥락 고정.** `market_context`(해당 기간 실제 주가 움직임, 날짜별 `eventDayRank`)를 SHA-256으로 봉인해 candidates 번들에 지문을 박는다. AI 호출 시점에 지문이 다르면 `MARKET_CONTEXT_HASH_MISMATCH`로 중단한다. *"이 분석은 정확히 이 시장 데이터를 보고 만들어졌다"*가 증명 가능해진다.

---

## 8. 관통하는 설계 원칙

**"모르는 것을 아는 것처럼 기록하지 않는다."**

| 상황 | 하지 않는 것 | 하는 것 |
|---|---|---|
| 데이터가 없는 날 | 0건으로 기록 | **결손**으로 기록 |
| 과거가 부족해 판단 못 함 | 급증 아님 | **판단 불가**(`INSUFFICIENT`) |
| 급증 판정을 아예 안 돌림 | 급증 아님 | `NOT_EVALUATED` |
| 금융 계산이 불완전 | 대략의 총수익 발행 | **준비 상태 통과 거부** |
| 생성 규칙이 바뀜 | 조용히 섞임 | **버전 불일치로 중단** |
| 데이터셋이 기간 일부만 커버 | 전부인 척 | `complete: false`를 화면까지 노출 |
| 네트워크 실패로 슬롯 결손 | 원본 결손으로 기록 | **하루 전체 중단** |
| 기사 본문 다운로드 실패 | 다음 후보로 채움 | **채우지 않음** (비용 통제) |

속도나 기능 범위보다 **재현 가능성과 사후 추적**에 무게를 둔 설계다. ②부터 ⑪까지 모든 단계에 "어떤 규칙 버전으로 만들었는가"가 따라다니는 것이 그 핵심이다.

---

## 9. 현재 상태와 남은 일

**구현 완료**

- GDELT 수집기(Job0, 기간 적재), Spark 파싱·집계·급증·후보·군집·날짜별 순위
- intake export 계약과 전수 검증, GMS 5단계 호출과 비용 상한·가계부
- 뉴스 전달 파일 규약, Spring 반입기와 구간 매칭 API
- 로컬 미리보기 서버, 재개 가능한 수집 실행기

**남은 일**

- 실데이터 묶음의 운영 환경 반입
- 검증된 금융 총수익 버전 발행 (배당·분할·상폐·편입 검증 필요)
- 스케줄러 연결 (예약만으로 인증·네트워크 오류가 해결되지 않음)

**2026-09-18 현재 검증 상태**

- `rank_clusters_for_gms`는 publishable 군집만 날짜별로 순위화하고, `RANKING_POLICY_VERSION`은 `CANDIDATE_RULE_VERSION`에서 파생된다.
- 품질 리포트는 `topCandidates`와 실제 GMS 경로인 `gmsCandidates`를 분리하며, 기대 사건 판정도 GMS 목록을 기준으로 한다.
- 2022년 2월 검증 구간에서는 Spark GMS 후보 14건과 Python intake 최종 후보 14건이 14/14로 일치했다.
- Python 테스트 179건, Spark 테스트 158건이 통과한 기준선 위에서 문서와 계약을 갱신했다.

**다음 검증·개선 순서**

1. 현재 전체 export를 읽은 뒤 Python에서 자르는 경로와, 날짜별 rank shortlist만 읽는 경로의 Spark·Python 처리 시간을 분리 측정한다.
2. 2017·2019·2022·2024의 고정 구간과 seed 고정 랜덤 월을 같은 정책으로 재실행해 후보 수·군집 수·GMS 대상 수·비용을 비교한다.
3. 날짜 파티션 기반 shortlist 또는 rank 테이블을 도입해 10년치 전체 export를 Python 메모리에 올리지 않도록 한다. 이때 `exportPopulation`과 artifact hash를 함께 기록한다.
4. GMS는 대표 기사부터 순차 처리하되, 기사당 소요 시간·실제 크레딧·cache hit·실패 예약값을 분리 계측하고, 그 결과로 cap을 조정한다.

자세한 내용은 [SPARK_PERFORMANCE_AUDIT_2026-09-18.md](SPARK_PERFORMANCE_AUDIT_2026-09-18.md)를 참조한다.
