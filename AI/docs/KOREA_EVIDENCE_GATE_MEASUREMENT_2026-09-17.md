# 한국시장 근거 게이트 실측 — 사람 판정 73건 대조 (2026-09-17)

대상 커밋: `46e2136` (require grounded Korea market evidence), `bbabc48` (market-wide publication gate)
판정: **게이트를 파이프라인 경로에서 끈다.** 규칙 자체를 지우지는 않는다.
GMS 호출 **0회**. 기존 캐시와 사람 판정만 사용했다.

## 1. 무엇을 쟀나

167 짝비교의 사람 `articleFit` 판정과, 캐시에 저장된 v2.9 모델 출력을
현재 코드(`finalize_and_validate` → `finalize_relevance_output`)로 다시 판정해 대조했다.

- 예측: `AI/output/paired-167/cache-v29-20260916/predictions/` 87건 (v2.9, `gpt-5-nano`, effort low)
- 정답: `review-oldonly/review-sheet-r1.csv` + `todo-random-17.csv`의 `articleFit` 73건
- 교집합: **71건** (적합 16 / 부적합 34 / 조건부 8 / 모름 9 / 보류 4)

`clusterId` ↔ `storyKey`로 결합했다. 새 추출은 하지 않았다.

## 2. 결과

| 사람 판정 | 게시 | NEEDS_REVIEW | REJECT | 계약실패 |
| --- | ---: | ---: | ---: | ---: |
| **게이트 ON — 적합 16** | **1** | 1 | 11 | 3 |
| 게이트 ON — 부적합 34 | 1 | 5 | 24 | 4 |
| **게이트 OFF — 적합 16** | **4** | 7 | 2 | 3 |
| 게이트 OFF — 부적합 34 | **1** | 12 | 17 | 4 |

게이트를 끄면 **적합 게시가 1 → 4로 늘고, 부적합 게시는 1로 그대로**다.
부적합을 하나도 더 통과시키지 않으면서 적합 3건을 되살린다.

### 적합 16건의 탈락 원인 (게이트 ON)

| 원인 | 건수 |
| --- | ---: |
| **한국 게이트 차단** | **11** |
| 계약 실패 | 3 |
| confidence 0.6~0.8 | 1 |
| 게시 | 1 |

차단된 11건에는 다음이 포함된다.

```
P030  한국은행, 경기 둔화 대응해 기준금리 인하          conf 0.65
P051  한국 수출 증가율, 미 수요 약화로 14개월 최저      conf 0.72
P045  환율에 울고 웃는 정유·화학·조선                 conf 0.72
P011  미국, 중국 반도체 기업 대상 수출 통제 강화        conf 0.72
P050  OPEC+, 원유 감산 3월까지 연장                   conf 0.78
```

그리고 게이트를 통과해 게시된 부적합 1건은 계엄 관련 정치 보도(P065)다.

## 3. 원인

게이트는 `reportedFactDrafts`·`reportedMarketReactions`의 **근거 있는 문장**에서만
한국 계열 표현을 찾는다. 그런데 모델이 뽑은 사실 문장은 문맥상 당연한 국가명을 생략한다.

```
"중앙은행이 기준금리를 3.00%로 인하했다"
```

제목과 본문에는 한국은행이 있지만 요약된 사실에는 없다.
반대로 정치 보도는 "한국 대통령", "윤석열"처럼 국가·인물명이 문장에 반드시 들어가므로
**자동으로 통과한다.**

즉 이 게이트는 "한국 시장 전달 경로가 있는가"가 아니라
**"요약문에 한국이라는 글자가 있는가"**를 재고, 그 신호는 정치 기사에서 더 강하다.

## 4. 더 근본적인 문제 — 필드에 정보가 없다

게이트를 고치면 되는 문제인지 보려고 v2.9 출력 필드가 적합/부적합을 가르는지 전수 조사했다.

| 필드 | 값 | 적합 / 부적합 |
| --- | --- | --- |
| `marketScope` | BROAD_MARKET | 14 / 21 |
| `causalEvidence` | MODERATE | 14 / 17 |
| `economicRelevance` | HIGH | 13 / 16 |
| `eventStatus` | REALIZED | 13 / 19 |
| `primaryChannel` | RISK_APPETITE | 5 / 8 |
| `primaryChannel` | TRADE | 5 / 11 |

**어느 값도 가르지 못한다.** 신호가 있는 것은 `NONE` 계열뿐이다.

```
primaryChannel NONE   1 적합 / 10 부적합
eventType NONE        1 / 10
marketScope NONE      1 / 11
causalEvidence NONE   2 / 15
```

즉 현재 출력은 "아무것도 아닌 것"과 "뭔가 있는 것"은 구분하지만,
**"뭔가 있는 것들" 사이에서 적합을 가리지 못한다.**
`periodImportance`는 71건 중 70건이 `UNKNOWN`으로 사실상 죽은 필드다.

따라서 기존 필드를 조합하거나 가중치를 바꾸는 방식으로는 해결되지 않는다.
국가 화이트리스트(`bbabc48` 이전 형태)도, 이 게이트도 같은 이유로 실패했다.

## 5. 결정과 복구 조건

`news_contract.REQUIRE_KOREA_MARKET_EVIDENCE = False`로 **파이프라인 경로에서만** 끈다.

- `finalize_relevance_output`의 기본값은 `True` 그대로 둔다. 단위 테스트(이스라엘 중앙은행 차단 등)가 유지된다.
- 규칙·정규식·테스트를 지우지 않는다. 한 줄 뒤집으면 복구된다.
- `family='v2.8'` 경로는 원래대로 게이트를 쓰지 않는다.

**복구 조건:** `koreaMarketConnection`(`DIRECT_KOREA`/`EXPLICIT_TRANSMISSION`/`NONE`)과
근거 문장 번호를 담는 `connectionEvidence`가 추출 계약에 들어간 뒤,
**같은 73건 라벨로 다시 재서** 적합 보존율이 개선될 때만 켠다.
모델이 전달 경로를 직접 지목하게 하지 않으면 코드가 사후에 추론할 수 없다는 것이 §4의 결론이다.

## 6. 한계

- 표본 71건이 전부 **2024-11-25~12-08 한 구간**이다. 그 14일은 2024년 MDD 구간의 꼬리에 있고,
  하락의 74~78%가 표본 시작 전에 이미 끝나 있었다. 상승 구간과 평시가 없다.
- "필드가 가르지 못한다"는 이 표본에서의 결론이다. 다른 시대에서 다시 재야 한다.
- 적합 16 / 부적합 34는 작은 수다. 비율의 신뢰구간을 계산하지 않았다.
- 이 기록은 게시 정책의 최종 설계가 아니라 **게이트를 켠 채로 대량 실행하면 안 된다**는 근거다.

## 7. 재현

```bash
# 게이트 ON/OFF 각각에서
python - <<'PY'
from classet_data.news_contract import finalize_and_validate
# cache-v29-20260916/predictions/*.json 의 input, rawOutput 을 넣고
# review-sheet-r1.csv + todo-random-17.csv 의 articleFit 과 대조
PY
```

오프라인 대조 도구는 [recheck_korea_market_evidence.py](../data-pipeline/tools/recheck_korea_market_evidence.py)다.
