# v7 「주요 변동 구간 경제 이슈 Top 3 구축 계획」 검토와 v7.1 수정

검토 2026-09-09. 기준: `SPARK_MVP_REVIEW.md`(같은 날 실측), `GDELT_SPARK_FINAL_PLAN_v5/v6`, `API 명세서 v6`, `Back/backtest-engine IssueMatcher`, `AI/data-pipeline/classet_data/news.py`.

> **대체됨:** 최종 실행 기준은 `BACKTEST_INTERVAL_NEWS_TOP3_FINAL_PLAN.md`다. 이 문서는 설계 변천 기록으로만 보관한다.

---

## 1. 총평

**방향은 옳다.** 목표를 "기사 많이 처리"에서 "구간별 납득 가능한 3건"으로 바꾼 것, 세 점수 분리, `UNEXPLAINED` 허용, KST 시각·다음 세션 규칙, 실제 엔진 구간을 골드셋으로 쓰는 것, 음성 구간 테스트 — 전부 맞고 이전 문서들보다 제품에 가깝다.

그러나 **그대로 실행하면 안 되는 이유가 셋** 있다.

첫째, **진단이 틀렸다.** v7 §2.2는 "일반 구간에 연예·과거사·해외 지역 뉴스가 상위에 남았다"를 설계 문제(점수 미분리, 한국 관련성 정의)로 보고 랭커 신설로 풀려 한다. 같은 날 원본 파일로 확인한 실제 원인은 규칙 상수 버그 두 개다 — `TAX_`를 세금으로 오해해 GDELT taxonomy 접두사(기사의 75%)가 경제 관문을 통과하고 있고, HTML 엔티티를 풀지 않아 비영어 제목 매칭이 0건이다. 이 둘을 고치지 않고 그 위에 `attributionScore`를 얹으면 **깨진 필터 위에 랭커를 세우는 것**이다. 랭커가 필요한지는 버그를 고친 뒤 판단해야 한다.

둘째, **날짜가 하나도 없다.** v5·v6는 9/19 동결 때문에 `period_attribution`을 발표 이후로 명시했다. v7은 "구현 목표로 올린다"면서 Phase 0~5(10년 구축, LLM 검증, 시장 근거, Spring 연결)를 일정 없이 나열한다. 발표 전에 무엇이 바뀌는지 적지 않으면 팀은 v5의 구체 일정을 잃고 v7의 무기한 목록만 갖게 된다.

셋째, **`attributionScore`를 누가 어디서 계산하는지 정하지 않았다.** `portfolioAssetAlignment`는 사용자 포트폴리오의 자산 기여도를 읽으므로 **조회 시점에 사용자마다 다르게** 계산된다. 그런데 팀 원칙은 "서비스는 AI 서버를 호출하지 않는다"다. 그러면 계산 주체는 Spring(Java)이어야 하는데, v7은 AI가 소유한다고 쓴다. 이 모순을 풀지 않으면 구현할 수 없다.

아래 3절에 그 외 문제 일곱 개, 4절에 v7.1 수정안이다. v7 본문은 유지하고 수정안만 덧씌운다.

---

## 2. 그대로 채택하는 것

- §1 한 문장 목표와 표현 규칙("설명할 가능성이 높은 경제 이슈").
- §2.2 "Spark 후보 추출기 기술 검증 완료 ≠ 뉴스 파이프라인 제품 검증 완료"라는 상태 정의.
- §8.1 세 점수 분리, §8.2 Top 3 필수 조건(특히 시간 선후·다음 거래 가능일·중복 금지), §8.4 장기 구간 처리, §8.5 `UNEXPLAINED`.
- §6 Job4의 KST 변환·다음 세션 규칙, "사건 발표보다 앞선 가격 움직임을 근거로 쓰지 않는다".
- §10 단계 A~D(회귀·1년·10년·음성), §11.4 Top 3 품질표, §13 중단 기준과 제거 불가 목록.
- §7 저장 정책(원본 순환, 카탈로그·manifest 장기).

---

## 3. 문제점

### Q1. 원인 오진 — 버그 두 개가 먼저다

`SPARK_MVP_REVIEW.md` B1·B2. 실측: 2024-11-11 영어 파일 841행 중 `TAX_` 포함 630행(75%), `ECON_` 100행(12%). 현재 `theme_economy`가 3/4의 기사에 참이라 한국 신호만 있으면 경제 관문을 통과한다. 제목 엔티티 미해제로 `intervals`의 기대 용어 `"계엄"`은 구조적으로 매칭 불가. v7 §3 표의 "경제 후보와 시장 주요 뉴스 혼동", "한국 관련성 오탐" 증상 중 절반 이상이 이 두 버그의 결과다.

**v7.1:** Phase 0 앞에 "Phase −1: 규칙 버그 수정과 재측정"을 둔다. `TAX_`·`FINANCIAL` 제거 + 접두사 매칭, 제목 unescape UDF, `canonicalUrl` Python 일치, diff 도구. 이 넷을 고치고 **같은 8개 아카이브로 재실행**해 후보 수·상위 20 정밀도 변화를 기록한다. 그 결과를 보고 `attributionScore`의 필요 범위를 정한다. 재측정 없이 랭커 설계로 넘어가지 않는다.

### Q2. 발표 전/후 경계가 없다

v5 §12·v6 델타의 9/9~18 일정이 유일한 일정이었다. v7은 이를 대체하지도 유지하지도 않는다.

**v7.1:** 두 열로 나눈다.

| | 발표 전 (9/19 동결까지) | 발표 후 |
| --- | --- | --- |
| 탐지 | Phase −1 버그 수정, 그물 1·2·3 재측정, 12일 표본으로 그물 2 발화 확인, 33일 조건부 | 1개월 → 2025년 → 10년 |
| 구간 연결 | `period_issue_match`(엔진 날짜 겹침) 그대로. 화면에 "날짜 겹침 기준" 표기 | `period_attribution` 구현 |
| 랭커 | **Python 참조 구현 + fixture 결과만**(§4.3 참조). 서비스에 넣지 않음 | Java 이식 + diff |
| 시장 근거 | 없음 | 백엔드 시장 맥락 파일 계약 후 |
| 골드셋 | 계엄·대선 16건(v5 §11) | 12 구간 × 3 포트폴리오 |
| Spring | 9/12 게이트 결과대로(데모 A/B) | importer·API 7.5 설명 필드 추가 |

발표 전 랭커는 "설계 검증용 Python 스크립트와 fixture 출력"까지다. 이건 v5 "제거 불가" 목록을 건드리지 않으면서 v7의 방향을 발표 슬라이드 한 장("다음 단계: 설명 순위")으로 넣을 수 있게 한다.

### Q3. `attributionScore` 계산 주체 — 오프라인/온라인 분리

`attributionScore_v1`의 다섯 항 중 넷(`eventImportance`, `marketTimeAlignment`, `koreaTransmissionStrength`, `sourceReliability`)은 **사건 고유값**이라 오프라인에서 카탈로그에 넣을 수 있다. 사용자 의존적인 것은 `portfolioAssetAlignment`와 두 감점(`duplicatePenalty`는 구간 내 상위 후보 간, `ambiguityPenalty`는 구간 내 경쟁)뿐이다.

**v7.1:** 
- 오프라인(AI, Job3~4): 사건별 `evidence` 객체를 카탈로그에 저장 — `importance`, `marketAlignment{d1,d3,d5}`, `transmissionStrength`, `sourceReliability`, `kstEventTime`, `firstTradableDate`. 전달 파일 `issues.json`의 공개 필드로 추가.
- 온라인(Spring, Java): `IssueRanker`가 `IssueMatcher`처럼 순수 함수로 구간·자산 기여·evidence를 받아 `attributionScore`를 계산하고 정렬·중복 제거·`attributionMode` 판정. 가중치는 `rankingPolicyVersion`으로 상수화.
- 검증: AI가 같은 공식을 Python `classet_news.ranker`로 구현하고, 같은 fixture에 대해 Java와 diff 0건. 팀이 이미 쓰는 "엔진 vs Python 교차검증" 패턴이다.

이렇게 하면 "서비스는 AI를 호출하지 않는다"와 "순위는 포트폴리오에 따라 다르다"가 동시에 성립하고, `IssueMatcher` → `IssueRanker`가 자연스러운 확장이 된다.

### Q4. Job4 시장 근거의 데이터가 팀 계약에 없다

v7 §6 Job4는 "KOSPI·KOSDAQ, 관련 산업·대표 종목, 원/달러·금리"를 쓴다. 백엔드 백필에는 KODEX 200·KTB 지수·금·CD91(→콜금리)만 있다. KOSDAQ·산업지수·환율은 **없다**. 그리고 v3에서 "AI는 백엔드 산출물 경로를 직접 읽지 않는다"로 합의했다.

**v7.1:** Job4의 근거 소스를 **백엔드가 이미 가진 것**으로 제한하고, 전달 방식을 계약으로 정한다.
- 백엔드가 `market_context/<financialDataVersion>/daily_returns.csv`(date, equityReturn(KODEX200), bondReturn(KTB), goldReturn, callRate)를 **버전 파일**로 제공. AI는 이 파일만 읽는다(내부 경로 아님, 계약 산출물).
- `marketAlignment`는 KODEX 200 일수익률의 사건 후 1·3·5거래일 누적으로 계산. KOSDAQ·산업·환율은 `OPTIONAL_FUTURE`.
- 거래일 달력도 같은 파일에서 유도(행이 있는 날 = 거래일). v3의 "AI가 거래일을 임의 계산하지 않는다"와 일치.

### Q5. `issueId` 연도별 임시 발급 → 통합은 API v6와 충돌

v7 §12 Phase 4 "매년 임시 카탈로그를 만들고 마지막에 안정적 `issueId`로 통합". API v6 1.7·9.5는 "`issueId`는 데이터 서버 발급값을 보존, 버전 간 동일 사건 동일 ID, Result가 버전을 고정"이다. 임시 ID를 나중에 바꾸면 그 버전을 고정한 Result의 이슈 참조가 깨진다.

**v7.1:** `issueId`는 처음부터 **결정적 해시**로 발급한다. 현재 `news.py to_draft()`가 이미 `story_key = sha256(eventStartDate|eventType|normalizedTitle)`, `issueId = int(story_key[:13],16)+1`로 하고 있다. 연도별 처리든 10년 일괄이든 같은 사건이면 같은 ID가 나오므로 통합 단계가 필요 없다. 다국어 병합으로 대표 제목이 바뀌는 경우만 `aliasIssueIds[]`로 이전 ID를 보존한다.

### Q6. 용어가 갈라졋다 — `issue` vs `event`

v7은 `economic_event_catalog`, `eventImportanceScore`, `economic event`를 쓰고, API v6·ERD 권고·`IssueMatcher`는 `issue`, `issueId`, `economic_issue`를 쓴다. 같은 것을 두 이름으로 부르면 ERD·API·코드 리뷰에서 매번 번역이 필요하다.

**v7.1:** 외부 계약(API·DB·전달 파일)은 **`issue`**로 고정. `event`는 GDELT Events 테이블과 `eventType`·`eventStartDate` 필드에만 쓴다. v7의 `economic_event_catalog` → `issue_catalog`, `eventImportanceScore` → `issueImportance`.

### Q7. 대상 기간 2016-01-01이 백엔드 지원 시작일과 다르다

v7 대상 기간 2016~2025. `Back/data-backfill/README`는 지원 시작일 2015-03-02(수집은 2015-01-02부터). GDELT 2.0은 2015-02-19부터. 사용자가 2015년부터 백테스트를 실행하면 2015년 구간에 이슈가 없다.

**v7.1:** 카탈로그 대상 기간을 **2015-02-19(GDELT 2.0 시작) ~ 2025-12-31**로 맞추거나, 백엔드 지원 시작일을 2016-01-01로 옮기는 것 중 하나를 팀 결정으로 명시한다. 어느 쪽이든 API 7.5는 카탈로그 범위 밖 구간에 `issues: []` + `coverage.note`를 반환하면 되지만, 범위 불일치를 문서에 숨기면 안 된다.

### Q8. `issueImportance`의 영어 매체 편향

v7 §6 Job2의 `publisherCount`·`burstStrength`는 GDELT 전체 보도량이다. 한은 금리 결정은 전 세계 매체 20곳이 쓰고, 미 연준은 2,000곳이 쓴다. 절대 보도량으로 중요도를 매기면 국내 사건이 항상 밀린다.

**v7.1:** 중요도는 **`koreaScope`별 기준선 대비 상대값**으로 계산한다. `DIRECT_GEO`·`KOREAN_SOURCE` 사건은 한국 관련 기사 집합 안에서의 백분위, `GLOBAL`은 전체 집합 백분위. 두 집합의 백분위를 같은 축에 놓는다. 이건 `daily_theme_counts`가 이미 `koreaScope` 키를 갖고 있어 추가 집계가 없다.

### Q9. 골드셋 구간의 포트폴리오가 정해지지 않았다

MDD·DOWN20·UP20은 포트폴리오 구성에 따라 달라진다. "실제 엔진 구간을 쓴다"는 원칙은 맞지만 어떤 포트폴리오인지 없으면 재현이 안 된다.

**v7.1:** 골드셋 포트폴리오 3종을 고정한다 — (A) 주식 100%(KODEX 200), (B) 주식 60·채권 40, (C) 4자산 균등 25%. 기간 4종 — 2020년, 2024-07~12, 2025년, 2016(또는 2015)~2025. 3×4=12 백테스트 → 최대 36 구간, 병합 후 약 24~30 구간. v7 §11.4 "최소 12개 구간"은 이 안에서 사람이 검토하는 부분집합으로 정의한다. fixture 파일명에 포트폴리오·기간·`financialDataVersion`을 넣는다.

### Q10. Job3 LLM 검증이 GMS 키에 막혀 있다

v7 §6 Job3 "모델 실패나 키 부재를 규칙 결과로 위장하지 않는다"는 맞지만, 키가 없으면 Phase 1부터 카탈로그가 0건이다. 현재 환경에 키가 없다(v5 §3).

**v7.1:** Phase 0 게이트에 "GMS 키 확보 여부"를 넣고, 없을 때의 경로를 정한다: Job3-lite = 규칙만으로 `eventType`·`eventStartDate`(첫 보도 KST 날짜)·`relatedAssets`(채널→자산 표)를 채우고 `verification.semanticReviewPassed=false`, `verification.mode=RULE_ONLY`로 표기해 카탈로그를 만든다. 이 카탈로그는 랭커 설계 검증에는 쓸 수 있지만 **게시하지 않는다**. 키가 오면 같은 후보에 대해 Job3를 돌려 `MODEL_REVIEWED`로 승격.

---

## 4. v7.1 수정안 (v7 위에 덧씌움)

### 4.1 §0에 추가

"이 문서는 발표(9/22) 이후의 구현 기준이다. 발표 전 범위는 v5 §12·v6 델타를 따르며, 발표 전 유일한 추가 항목은 Phase −1(규칙 버그 수정·재측정)과 랭커의 Python 참조 구현·fixture 출력이다."

### 4.2 Phase −1 (신설, 9/10~11)

1. `ECONOMY_THEME_MARKERS`에서 `TAX_`·`FINANCIAL` 제거, 테마 원소 접두사 매칭으로 전환.
2. 제목 `html.unescape` UDF(제목 한 컬럼 한정 예외).
3. Spark `canonicalUrl`을 Python `canonicalize_url`과 일치(추적 파라미터 제거·쿼리 정렬·경로 대소문자 보존).
4. `verify/diff_python_spark.py`: feature_snapshot 표본 → `classify_candidate` → 필드 비교.
5. 같은 8개 아카이브 재실행. `FILTER_RULE_VERSION=three-net-v5`. v4 대비 후보 수·상위 20 정밀도·`"계엄"` 매칭 수 기록.
6. 결과에 따라 P1~P3(`KOREAN_SOURCE` 제목 경제 단어 필수, `DIRECT_GEO` 첫 위치, `GLOBAL` 주요 지역·기관 조건, `CONTEXT_WATCH` 점수 분리) 적용 여부 결정.

게이트: 상위 20에 연예·관광·과거사가 없어야 Phase 0으로 간다.

### 4.3 §5·§9 아키텍처 수정 — 랭커 이원화

```text
[오프라인 · AI]
issue_catalog 행마다 evidence{ importance, marketAlignment{d1,d3,d5},
                               transmissionStrength, sourceReliability,
                               kstEventTime, firstTradableDate }
  ← Job4가 백엔드 market_context/<financialDataVersion>/daily_returns.csv 로 계산

[온라인 · Spring/Java]
IssueRanker.rank(interval, assets[], issues[], policy)
  = 필수 조건 필터(§8.2) → attributionScore(§8.3) → 중복 제거 → Top 3 → attributionMode
  IssueMatcher(날짜 겹침)는 후보 사전 선별로 유지

[검증 · AI]
classet_news.ranker (Python 참조) ↔ IssueRanker (Java) 같은 fixture diff 0건
```

`rankingPolicyVersion`은 Java 상수와 Python 상수를 같은 JSON에서 읽는다(가중치 파일 하나).

### 4.4 §6 Job4 입력 계약

| 필드 | 소유 | 상태 |
| --- | --- | --- |
| `daily_returns.csv` (date, equityReturn, bondReturn, goldReturn, callRate) | Back | 백필 산출물에서 파생 — **신규 export 1개** |
| 거래일 달력 | Back | 위 파일의 date 열 |
| KOSDAQ·산업지수·USD/KRW | — | `OPTIONAL_FUTURE`, 점수에 사용하지 않음 |

### 4.5 §8.3 점수 — 항목별 계산 주체와 정규화

| 항 | 계산 | 정규화 |
| --- | --- | --- |
| `issueImportance` | 오프라인 | `koreaScope`별 백분위(Q8) |
| `marketTimeAlignment` | 오프라인 | 사건 후 d1·d3·d5 KODEX 200 누적수익률의 부호·크기를 구간 방향(하락/상승 구간)에 맞춰 0~1. **구간 종료 이후 날짜는 제외**(§8.4) |
| `koreaTransmissionStrength` | 오프라인 | `DIRECT_GEO`=1.0, `KOREAN_SOURCE`+경제=0.8, `GLOBAL`+채널+주요지역=0.6, 그 외 0 |
| `portfolioAssetAlignment` | **온라인** | 이슈 `relatedAssets` ∩ 구간 기여도 상위 자산 → 기여도 절대값 합 비율 |
| `sourceReliability` | 오프라인 | 신뢰 매체 비율·독립 매체 수 |
| `duplicatePenalty` | 온라인 | 같은 `storyKey` 계열·제목 유사 상위 후보 |
| `ambiguityPenalty` | 온라인 | 1·2위 점수 차가 작을 때 양쪽 감점 → `MULTIPLE_PLAUSIBLE` |

### 4.6 §9.2 전달 파일 추가 필드

`issues.json` 각 이슈에 `evidence{...}`, `firstTradableDate`, `kstEventTime`(있으면), `aliasIssueIds[]`. `attributionScore`·`attributionMode`·`rank`는 **전달 파일에 없다** — 구간·포트폴리오 의존값이라 온라인 산출. API 7.5 응답에만 등장.

### 4.7 §10~11 골드셋 정의

포트폴리오 A/B/C × 기간 4종(Q9). fixture 경로 `AI/fixtures/intervals/<period>_<portfolio>_<financialDataVersion>.json`. 사람 검토 12 구간은 하락·상승·비사건이 각 최소 3개.

### 4.8 §12 Phase 재배치

| Phase | 시점 | 내용 |
| --- | --- | --- |
| −1 | 9/10~11 | 4.2 |
| 0 | 발표 후 1주 | fixture 12건, `daily_returns.csv` 계약, 용어 통일(issue), 대상 기간 결정(Q7), GMS 키 확인·Job3-lite |
| 1 | +1주 | 2020 코로나·2024 계엄 연속 처리 → 카탈로그(RULE_ONLY 허용) → Python 랭커 → Top 3 보고서 |
| 2 | +1주 | 1개월 연속 처리·그물 2·성능 |
| 3 | +2주 | 2025년, Java `IssueRanker` 이식·diff, Spring 반입·API 7.5 설명 필드 |
| 4 | 이후 | 10년 월별 |
| 5 | Phase 3와 병행 | Front 표시 |

### 4.9 §13 제거 불가 목록에 추가

- Phase −1 재측정 없이 랭커 가중치를 논하지 않는다.
- 온라인 랭커는 Java, 참조는 Python, diff 0건.
- `issueId` 결정적 해시(재발급·통합 금지).

---

## 5. 한 문단

v7은 목표를 제품에 맞게 바로잡았지만, 지금 보이는 오탐의 원인을 설계 문제로 오진했고(실제는 `TAX_`·엔티티 버그), 날짜가 없어 v5의 발표 전 일정을 흐리며, 포트폴리오 의존적인 `attributionScore`를 누가 계산하는지 정하지 않아 "서비스는 AI를 호출하지 않는다"와 충돌한다. v7.1은 버그 수정·재측정을 Phase −1로 앞세우고, 발표 전/후를 두 열로 갈라 v5를 보존하고, 랭커를 오프라인 evidence(AI)와 온라인 `IssueRanker`(Java, Python 참조와 diff)로 이원화하고, 시장 근거를 백엔드가 이미 가진 KODEX 200·KTB·금·콜금리의 버전 파일 계약으로 제한하고, `issueId`를 결정적 해시로 고정하고, 용어를 `issue`로 통일하고, 대상 기간 불일치와 골드셋 포트폴리오를 명시한다.
