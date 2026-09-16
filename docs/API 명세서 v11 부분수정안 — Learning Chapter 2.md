# API 명세서 v11 부분수정안 — Learning Chapter 2

> 대상: `docs/API 명세서 v11.md`(v12에도 그대로 적용) · 작성: 백엔드 2 (S15P21A607-140) · 2026-09-15, 2026-09-16 갱신
>
> v11·v12 모두 `Learning Chapter 2` API를 "상세 계약 확정 후 추가"(1장 안내, 10장 추후 확정 대상)로 비워 두었다. 이 문서는 백엔드가 구현·테스트를 마친 계약을 v11 본문 형식으로 옮긴 것이다. 명세 담당이 §A~§D를 v11(또는 v12)에 반영한다. 구현 위치와 배경은 `Back/docs/api-contract-chapter2.md`, 학습 내용 구성은 `docs/Chapter2-개념구성.md`.

---

## A. 2장 Endpoint Summary에 추가할 행

`| Learning | PUT | /api/learning/progress |` 행 뒤에 넣는다.

```markdown
| Learning | `GET` | `/api/learning/chapters/2/situations` | O | Chapter 2 실습 상황 목록(단계 순서·확인된 조건·영향 경로) 조회 |
| Learning | `POST` | `/api/learning/chapters/2/allocation` | O | Chapter 2 자산 배분 실습 계산(내 배분 + 투자성향 비교 4유형, 저장 없음) |
```

---

## B. 5장 Learning에 추가할 절

### 5.10 Chapter 2 실습 상황 목록 조회

#### 기본 정보

| 항목 | 값 |
| --- | --- |
| Method | `GET` |
| Endpoint | `/api/learning/chapters/2/situations` |
| 인증 | 필요 |
| 설명 | Chapter 2 자산 배분 실습에서 제시하는 개념적 시장 상황 목록을 단계 순서로 조회한다. 배분 화면의 "확인된 현재 조건" 카드와 "조건 → 가능한 영향 경로" 표를 이 응답으로 그린다. |

#### Request Example

```
GET /api/learning/chapters/2/situations
Authorization: Bearer {accessToken}
```

#### 처리

1. JWT Access Token을 기준으로 사용자를 인증한다.
2. 서버의 Chapter 2 개념 반응표 JSON에서 상황 목록을 읽는다.
3. 반응표에 정의된 순서대로 `stage`를 1부터 부여해 반환한다.
4. 자산군 반응 수치(수익률·낙폭·해설)는 이 API에서 반환하지 않는다. 배분 전에 결과를 노출하지 않기 위해서다.

#### Response `200 OK`

```json
[
  {
    "stage": 1,
    "code": "RATE_UP",
    "title": "금리가 오른 시장",
    "conditions": [
      "시장금리가 이전보다 높은 수준에 있습니다",
      "주식시장의 가격 변동이 커진 상태입니다"
    ],
    "influencePaths": [
      { "condition": "높은 시장금리", "path": "채권 금리가 매력적인 수준에 있어 예적금 및 채권 수요 자금 증가" },
      { "condition": "높은 차입비용", "path": "기업의 이자 비용 증가로 순이익 감소 우려 및 신규 투자 위축" },
      { "condition": "물가 불확실성", "path": "원자재 가격 자극 우려 및 실질 구매력의 하락 가능성 상존" }
    ]
  },
  {
    "stage": 2,
    "code": "SLOWDOWN",
    "title": "경기가 식는 시장",
    "conditions": [
      "기업 이익 전망이 나빠지고 있습니다",
      "기준금리 인하 기대가 커진 상태입니다"
    ],
    "influencePaths": [
      { "condition": "이익 전망 악화", "path": "기업 매출·이익 감소로 투자와 고용이 줄고 주식 평가에 부담" },
      { "condition": "금리 인하 기대", "path": "시장금리 하락 기대로 기존 채권 가격에 우호적, 예금 이자는 감소 방향" },
      { "condition": "불확실성 확대", "path": "안전자산·현금 선호 증가, 신용이 약한 발행자의 상환 위험 부각" }
    ]
  },
  {
    "stage": 3,
    "code": "INFLATION",
    "title": "물가가 뛰는 시장",
    "conditions": [
      "물가상승률이 목표치를 크게 웃돌고 있습니다",
      "기준금리 인상 기대가 커진 상태입니다"
    ],
    "influencePaths": [
      { "condition": "높은 물가상승률", "path": "현금과 고정 이자의 실질 구매력 감소, 실물·가격형 자산 수요 증가 가능" },
      { "condition": "금리 인상 기대", "path": "시장금리 상승으로 기존 채권 가격 부담, 기업 차입비용 증가 전망" },
      { "condition": "비용 상승", "path": "원자재·임금 비용 증가로 가격 전가 능력에 따라 기업 이익 차이" }
    ]
  },
  {
    "stage": 4,
    "code": "WEAK_KRW",
    "title": "원화가 약해진 시장",
    "conditions": [
      "원·달러 환율이 크게 오른 상태입니다",
      "수입 물가 상승 압력이 커지고 있습니다"
    ],
    "influencePaths": [
      { "condition": "높은 환율", "path": "국제 금가격이 같아도 원화 금가격 상승, 원화 현금의 해외 구매력 감소" },
      { "condition": "수입 물가 압력", "path": "국내 물가 상승 압력과 금리 인상 기대로 채권 가격 부담 가능" },
      { "condition": "외국인 자금 흐름", "path": "원화 약세 시 외국인 매도 유인과 수출기업 이익 기대가 엇갈려 주식 변동 확대" }
    ]
  }
]
```

#### 반환 정보

| 이름 | Type | 설명 |
| --- | --- | --- |
| `stage` | Number | 단계 번호. 1부터 순서대로, 상황은 이 순서로 하나씩 진행한다 |
| `code` | String | 상황 코드. 5.11 요청의 `situation`에 그대로 넣는다 |
| `title` | String | 상황 제목 |
| `conditions` | Array\<String\> | "확인된 현재 조건" 카드 문장. 1~3개 |
| `influencePaths` | Array | "조건 → 가능한 영향 경로" 표의 행. 1~4개 |
| `influencePaths[].condition` | String | 조건 열. 짧은 명사구 |
| `influencePaths[].path` | String | 영향 경로 열. 인과를 단정하지 않는 서술 |

#### 프론트 연동 규칙

- 배분 화면의 조건 카드와 영향 경로 표는 고정 문구 대신 이 응답으로 그린다.
- 단계는 `stage` 순서로 하나씩 진행한다. 한 단계의 완료 조건은 비중 합계 100% + 선택 이유 1개 이상 + 결과 확인이며, 판단은 프론트가 한다.
- 마지막 위치 저장이 필요하면 5.3 `PUT /api/learning/progress`의 `bundleId`에 `C2-01`~`C2-04`를 단계에 대응시켜 남긴다. 어느 단계까지 마쳤는지는 서버에 저장하지 않는다.
- 4단계를 모두 마친 뒤 5.7 `POST /api/learning/chapters/2/complete`를 호출한다.

#### Error

| Status | Code | 조건 |
| --- | --- | --- |
| `401` | `UNAUTHORIZED` | JWT 인증 실패 |

#### 비고

- Chapter 2는 실제 시장 데이터·날짜·기관·수치를 쓰지 않는다. 상황은 Chapter 1 요인 지도(금리·경기·물가·환율)에서 하나씩 뽑은 개념적 시장 상황이다.
- MVP 상황은 4개다. 상황 추가·삭제·문구 변경은 서버의 반응표 JSON만 바꾸며 API 계약은 변하지 않는다.
- 금융 데이터 반입 여부와 무관하게 동작한다. DB를 읽지 않는다.

---

### 5.11 Chapter 2 자산 배분 실습 계산

#### 기본 정보

| 항목 | 값 |
| --- | --- |
| Method | `POST` |
| Endpoint | `/api/learning/chapters/2/allocation` |
| 인증 | 필요 |
| 설명 | 사용자가 정한 네 자산군 비중을 제시된 상황의 개념 반응표로 계산하고, 같은 표로 계산한 고정 비교 유형 넷(안정추구형·위험중립형·적극투자형·공격투자형)을 함께 반환한다. 교육용 계산이며 저장하지 않는다. |

#### Request Body

```json
{
  "situation": "RATE_UP",
  "allocation": {
    "stock": 40,
    "bond": 30,
    "gold": 10,
    "cash": 20
  }
}
```

#### 입력 항목

| 이름 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `situation` | `string` | O | 5.10 목록의 `code` |
| `allocation.stock` | `integer` | O | 주식(ETF·단일종목 합산) 비중 % |
| `allocation.bond` | `integer` | O | 채권 비중 % |
| `allocation.gold` | `integer` | O | 금 비중 % |
| `allocation.cash` | `integer` | O | 현금 비중 % |

#### Validation

- `situation`은 공백이 아닌 문자열이며 5.10 목록에 있는 코드여야 한다.
- 네 비중은 각각 `0` 이상 `100` 이하의 정수다. 소수·문자열·누락은 거부한다.
- 네 비중의 합계는 정확히 `100`이어야 한다.
- Chapter 2는 금액을 쓰지 않는다. 종목 코드·투자금·기간 필드는 없다.

#### 처리

1. JWT Access Token을 기준으로 사용자를 인증한다.
2. 요청 형식과 비중 범위, 합계 100을 검증한다.
3. `situation`에 해당하는 상황의 개념 반응표(자산군 4종의 수익률·낙폭·해설)를 읽는다.
4. 내 배분(`MINE`)과 서버 고정 비교 유형 넷을 같은 규칙으로 계산한다. 유형의 코드·이름·비중은 5.6 Chapter 3 백테스트의 "고정 비교 전략"과 같다.

   | `comparisonType` | `name` | 주식 | 채권 | 금 | 현금 |
   | --- | --- | ---: | ---: | ---: | ---: |
   | `CONSERVATIVE` | 안정추구형 | 10 | 50 | 10 | 30 |
   | `MODERATE` | 위험중립형 | 30 | 40 | 10 | 20 |
   | `GROWTH` | 적극투자형 | 50 | 30 | 10 | 10 |
   | `AGGRESSIVE` | 공격투자형 | 70 | 20 | 5 | 5 |

   - 배분 수익률 = Σ(비중 × 자산군 수익률), 배분 낙폭 = Σ(비중 × 자산군 낙폭)
   - 자산군 기여 = 비중 × 자산군 수익률, 낙폭 기여 = 비중 × 자산군 낙폭
   - 기간 끝 가치 = 100 × (1 + 배분 수익률)
5. 배분별로 양(+)의 기여 중 최대와 음(−)의 기여 중 최소를 뽑는다.
6. 계산에 쓴 상황, 반응표 버전, 다섯 배분(내 배분 + 유형 넷)의 결과를 반환한다. 저장하지 않는다.

#### Response `200 OK`

저장하지 않는 계산이라 `201`이 아니라 `200`을 반환한다.

```json
{
  "situation": {
    "stage": 1,
    "code": "RATE_UP",
    "title": "금리가 오른 시장",
    "conditions": [
      "시장금리가 이전보다 높은 수준에 있습니다",
      "주식시장의 가격 변동이 커진 상태입니다"
    ],
    "influencePaths": [
      { "condition": "높은 시장금리", "path": "채권 금리가 매력적인 수준에 있어 예적금 및 채권 수요 자금 증가" },
      { "condition": "높은 차입비용", "path": "기업의 이자 비용 증가로 순이익 감소 우려 및 신규 투자 위축" },
      { "condition": "물가 불확실성", "path": "원자재 가격 자극 우려 및 실질 구매력의 하락 가능성 상존" }
    ]
  },
  "modelVersion": "chapter2-concept.v3",
  "baseValue": 100,
  "plans": [
    {
      "comparisonType": "MINE",
      "name": "내 배분",
      "allocation": { "stock": 40, "bond": 30, "gold": 10, "cash": 20 },
      "endValue": 96.70,
      "returnRate": -0.03300000,
      "maxDrawdown": -0.07800000,
      "assets": [
        {
          "type": "STOCK",
          "ratio": 0.40000000,
          "returnRate": -0.08000000,
          "contribution": -0.03200000,
          "maxDrawdown": -0.15000000,
          "drawdownContribution": -0.06000000,
          "chainId": 4,
          "chain": "높은 차입비용과 미래이익 평가 하락으로 주식 평가에 부담, 가격 변동 확대"
        },
        {
          "type": "BOND",
          "ratio": 0.30000000,
          "returnRate": -0.02000000,
          "contribution": -0.00600000,
          "maxDrawdown": -0.04000000,
          "drawdownContribution": -0.01200000,
          "chainId": 3,
          "chain": "새 채권의 이자가 높아져 기존 고정금리 채권 가격은 하락, 받는 이자가 일부 상쇄"
        },
        {
          "type": "GOLD",
          "ratio": 0.10000000,
          "returnRate": -0.01000000,
          "contribution": -0.00100000,
          "maxDrawdown": -0.06000000,
          "drawdownContribution": -0.00600000,
          "chainId": 5,
          "chain": "이자 없는 금의 보유 기회비용이 커져 수요 압력 감소 가능"
        },
        {
          "type": "CASH",
          "ratio": 0.20000000,
          "returnRate": 0.03000000,
          "contribution": 0.00600000,
          "maxDrawdown": 0.00000000,
          "drawdownContribution": 0.00000000,
          "chainId": 1,
          "chain": "예적금·현금성 자산의 이자 수익 증가"
        }
      ],
      "topContribution": { "type": "CASH", "contribution": 0.00600000, "chainId": 1 },
      "worstContribution": { "type": "STOCK", "contribution": -0.03200000, "chainId": 4 }
    },
    {
      "comparisonType": "CONSERVATIVE",
      "name": "안정추구형",
      "allocation": { "stock": 10, "bond": 50, "gold": 10, "cash": 30 },
      "endValue": 99.00,
      "returnRate": -0.01000000,
      "maxDrawdown": -0.04100000,
      "assets": [ "MINE과 같은 구조" ],
      "topContribution": { "type": "CASH", "contribution": 0.00900000, "chainId": 1 },
      "worstContribution": { "type": "BOND", "contribution": -0.01000000, "chainId": 3 }
    },
    {
      "comparisonType": "MODERATE",
      "name": "위험중립형",
      "allocation": { "stock": 30, "bond": 40, "gold": 10, "cash": 20 },
      "endValue": 97.30,
      "returnRate": -0.02700000,
      "maxDrawdown": -0.06700000,
      "assets": [ "MINE과 같은 구조" ],
      "topContribution": { "type": "CASH", "contribution": 0.00600000, "chainId": 1 },
      "worstContribution": { "type": "STOCK", "contribution": -0.02400000, "chainId": 4 }
    },
    {
      "comparisonType": "GROWTH",
      "name": "적극투자형",
      "allocation": { "stock": 50, "bond": 30, "gold": 10, "cash": 10 },
      "endValue": 95.60,
      "returnRate": -0.04400000,
      "maxDrawdown": -0.09300000,
      "assets": [ "MINE과 같은 구조" ],
      "topContribution": { "type": "CASH", "contribution": 0.00300000, "chainId": 1 },
      "worstContribution": { "type": "STOCK", "contribution": -0.04000000, "chainId": 4 }
    },
    {
      "comparisonType": "AGGRESSIVE",
      "name": "공격투자형",
      "allocation": { "stock": 70, "bond": 20, "gold": 5, "cash": 5 },
      "endValue": 94.10,
      "returnRate": -0.05900000,
      "maxDrawdown": -0.11600000,
      "assets": [ "MINE과 같은 구조" ],
      "topContribution": { "type": "CASH", "contribution": 0.00150000, "chainId": 1 },
      "worstContribution": { "type": "STOCK", "contribution": -0.05600000, "chainId": 4 }
    }
  ]
}
```

#### 반환 정보

| 이름 | Type | 설명 |
| --- | --- | --- |
| `situation` | Object | 계산에 쓴 상황. 5.10 항목과 같은 구조. 결과 화면 상단에 제목과 조건 카드를 다시 보여준다 |
| `modelVersion` | String | 개념 반응표 버전. 문구·숫자·상황이 바뀌면 올라간다 |
| `baseValue` | Number | 기간 끝 가치의 기준 금액. 항상 `100`(원) |
| `plans` | Array | `MINE` → `CONSERVATIVE` → `MODERATE` → `GROWTH` → `AGGRESSIVE` 순서 고정. 항상 5건 |
| `plans[].comparisonType` | String | 비교 유형 코드. 넷의 코드·이름·비중은 5.6 Chapter 3 "고정 비교 전략"과 같다. `MINE`만 요청의 비중을 쓴다 |
| `plans[].name` | String | 유형 이름. `내 배분` · `안정추구형` · `위험중립형` · `적극투자형` · `공격투자형`. 화면이 그대로 라벨로 쓴다 |
| `plans[].allocation` | Object | 비중 %. 비교 유형 넷은 서버 고정값 |
| `plans[].endValue` | Number | `100 × (1 + returnRate)`. 소수 2자리. 화면 "100원 → 96.7원" |
| `plans[].returnRate` | Number | 배분 수익률. 소수 8자리 |
| `plans[].maxDrawdown` | Number | 배분 낙폭. 0 이하. 단순 가중 합이며 교육용 |
| `plans[].assets` | Array | `STOCK` · `BOND` · `GOLD` · `CASH` 순서 고정. 비중 0이어도 포함 |
| `plans[].assets[].type` | String | 자산군. `STOCK`은 ETF·단일종목 합산 |
| `plans[].assets[].ratio` | Number | 비중(소수). 배분 % ÷ 100 |
| `plans[].assets[].returnRate` | Number | 반응표의 자산군 수익률. 비중과 무관하게 항상 채운다(해설용) |
| `plans[].assets[].contribution` | Number | `ratio × returnRate` |
| `plans[].assets[].maxDrawdown` | Number | 반응표의 자산군 낙폭. 0 이하 |
| `plans[].assets[].drawdownContribution` | Number | `ratio × maxDrawdown` |
| `plans[].assets[].chainId` | Number | 자산 해설 번호 고정. `1` 현금 · `3` 채권 · `4` 주식 · `5` 금 |
| `plans[].assets[].chain` | String | 결과 해설 한 줄. 인과를 단정하지 않는 서술 |
| `plans[].topContribution` | Object \| null | 그 배분에서 양(+)의 기여가 가장 큰 자산과 해설 번호. 없으면 `null`. 자산군 수익률이 양수여도 그 배분의 비중이 0이면 기여가 0이라 제외된다(예: 주식 100%면 `null`). 화면 "가장 큰 성과 기여 현금 +0.6%p" |
| `plans[].worstContribution` | Object \| null | 그 배분에서 음(−)의 기여가 가장 큰 자산. 없으면 `null`. 화면 "가장 큰 하락 기여" |

#### 프론트 연동 규칙

- 비교 화면의 고정값(`mineResult` · `comparisonPlans`)을 이 응답으로 대체한다.
- "기대할 수 있었던 점 / 감수해야 했던 점" 문구는 응답에 없다. 프론트가 `topContribution` · `worstContribution`과 해당 자산의 `chain`으로 만든다. "금리가 올라서 떨어졌다"처럼 인과를 단정하는 표현은 쓰지 않는다.
- 다섯 배분을 정답·오답이나 우열로 표시하지 않는다. 수익률이 가장 높은 배분에 승자 표시를 두지 않는다. 비교 유형 이름은 응답의 `name`을 그대로 쓰고 화면에서 다시 짓지 않는다.
- 화면에 "교육용으로 단순화한 값이며 실제 과거 투자 결과나 미래 예측이 아니다"를 항상 표시한다.

#### Error

| Status | Code | 조건 |
| --- | --- | --- |
| `400` | `INVALID_REQUEST` | `situation` 누락 또는 목록에 없는 코드 — message `지원하지 않는 학습 상황입니다.` |
| `400` | `INVALID_REQUEST` | 비중 누락·`0`~`100` 밖·정수 아님 |
| `400` | `INVALID_REQUEST` | 비중 합계가 `100`이 아님 — message `네 자산 비중의 합계는 100이어야 합니다.` |
| `401` | `UNAUTHORIZED` | JWT 인증 실패 |

```json
{
  "status": 400,
  "code": "INVALID_REQUEST",
  "message": "네 자산 비중의 합계는 100이어야 합니다."
}
```

#### 비고

- 실제 시장 데이터·계산 엔진·DB를 쓰지 않는다. 결과는 상황별 개념 반응표(자산군 4종의 수익률·낙폭)를 비중으로 가중한 값이다. 반응표의 방향(부호)은 Chapter 1 요인 지도와 일치하며, 크기는 학습용 임의값이다.
- 계산 결과와 배분 초안은 서버에 저장하지 않는다. Chapter 2 수료는 5.7 `POST /api/learning/chapters/2/complete`로 프론트가 4단계 완료를 판단해 호출한다.
- 소수 8자리는 리허설 결과(7장)와 같은 정밀도다. 화면 표시 자리수는 프론트가 정한다.
- `modelVersion`은 재현성 표시용이다. 반응표가 바뀌면 같은 입력의 결과가 달라질 수 있으므로 화면에 함께 남기는 것을 권장한다.

---

## C. 10장 추후 확정 대상에서 제외

10.1 "명세 추가 예정 API"의 Learning 항목 중 **`Chapter 2 실행 연결`**을 제외한다(본 수정안 5.10·5.11로 확정). `학습 완료·수료 처리`는 v11 5.7로 이미 확정되어 있다. 1장의 안내 문구 "`Learning Chapter 2` … API는 상세 계약 확정 후 추가한다"에서 `Learning Chapter 2`를 삭제한다.

---

## D. 11장 변경 이력에 추가

```markdown
### 11-x v11 부분수정 — Learning Chapter 2 (2026-09-15, 2026-09-16 갱신)

- 5.10 Chapter 2 실습 상황 목록 조회, 5.11 Chapter 2 자산 배분 실습 계산 추가. 개념 반응표 기반 계산이며 실제 시장 데이터·DB를 쓰지 않고 저장하지 않는다.
- (2026-09-16) 5.11 비교 배분을 `mine`/`a`/`b` 셋에서 `MINE` + 투자성향 비교 4유형으로 교체했다. 식별자는 `plans[].key` → `plans[].comparisonType` + `plans[].name`이며, 유형의 코드·이름·비중은 5.6 Chapter 3 고정 비교 전략과 같다.
- 2장 Endpoint Summary에 두 행 추가, 10.1 추후 확정 대상에서 Chapter 2 실행 연결 제외.
- 오류 코드는 v8 공통 규칙대로 `INVALID_REQUEST` 하나로 통일하고 message로 원인을 구분한다.
```
