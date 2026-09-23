# S15P21A607-226 · 종목별 성과 기여

## 배경

전략 실험실에서 ETF·단일종목을 여러 개 담아도 결과는 STOCK 한 덩어리로만 나왔다.
엔진이 종목별 정규화 경로를 합친 뒤 버렸기 때문이다. 이제 주식 자산군 기여를 담은 종목별로 나눠
전체 기간과 주요 변동 구간(MDD·DOWN20·UP20)마다 돌려준다.

## 계산 (backtest-engine `HoldingContributionCalc`)

주식 자산군 안은 늘 매수 후 보유이고, 자산군 리밸런싱은 주식 전체를 한 배율로 늘리거나 줄인다.
그래서 종목 i의 주식 내 몫만 알면 종목 가치와 순유입을 정확히 나눌 수 있다.

| 항목 | 식 |
| --- | --- |
| 주식 내 몫 | `s_i[t] = w_i × u_i[t] / U[t]` (w_i = 투자금 ÷ 주식 총액, u_i = 종목 정규화 가격, U = 주식 정규화 경로) |
| 종목 가치 | `V_i[t] = V_STOCK[t] × s_i[t]` |
| 리밸런싱 순유입 | `flow_i[r] = flow_STOCK[r] × s_i[r]` |
| 기여 | `(V_i[end] − V_i[start] − Σ_(start,end] flow_i) / T[start]` — 자산군 기여(계산 정책 v1.3 §5)와 같은 식 |
| 수익률 | `u_i[end] / u_i[start] − 1` (가격 수익률, 늘 정의됨) |

- 구간마다 **Σ종목 기여 = STOCK 기여**, **Σ종목 시작 비중 = STOCK 시작 비중**이 항등식으로 성립한다 (T16).
- 같은 종목이 두 번 담기면 비중을 더해 하나로 합친다.
- 기존 결과값은 비트 단위로 같아 계산 정책 버전은 올리지 않았다.

## 저장 (V16)

| 테이블 | 엔진 타입 | PK | 비고 |
| --- | --- | --- | --- |
| `result_holding` | `BacktestResult.holdings` | `(result_id, stock_asset_id)` | 전체 기간 |
| `result_interval_holding` | `IntervalReport.holdings` | `(interval_id, stock_asset_id)` | 구간별 |

- 두 표 모두 `stock_asset(id)`를 참조한다. 표시명·코드·유형은 거기서 읽는다.
- **사용자 실행 결과만 저장한다.** 비교 결과는 종목 구성이 같고 자산군 금액만 달라 저장하지 않는다.
- 같은 종목이 두 번 담긴 경우 먼저 담긴 `stock_asset` 행을 가리킨다.
- 이 기능 이전 결과에는 행이 없다. 다시 계산해서 채우지(backfill) 않는다.

## API

기존 필드는 그대로 두고 `holdings` 배열만 더했다.

| 응답 | 위치 | 비고 |
| --- | --- | --- |
| `POST /api/rehearsal/backtest`, `GET /api/result/load` | 최상위 `holdings`, `intervals[].holdings` | |
| `GET /api/archive/detail` | 최상위 `holdings`, `intervals[].holdings` | |
| `GET /api/result/comparison` | `comparisons[].intervals[].holdings` | 늘 `[]` |

```json
"holdings": [
  { "type": "ETF",   "code": "069500", "name": "KODEX 200", "ratio": 0.2, "returnRate": 0.45,  "contribution": 0.09 },
  { "type": "STOCK", "code": "005930", "name": "삼성전자",  "ratio": 0.2, "returnRate": 0.35,  "contribution": 0.07 }
]
```

- `type`: `ETF` 또는 `STOCK`.
- `ratio`: 기간 시작 시점의 포트폴리오 전체 대비 비중. 전체 기간이면 투자금 ÷ 초기 투자금이다.
- `returnRate`: 종목 가격 수익률. null이 아니다.
- `contribution`: 포트폴리오 기간 수익률에 대한 기여.
- 정렬: 담은 순서(ETF → 단일종목, `stock_asset.id` 오름차순).
- 주식에 투자하지 않았거나 이 기능 이전에 저장된 결과이면 `[]`.
