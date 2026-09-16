# Chapter 2 자산 배분 실습 API (Back 계약, 개념형 · 상황 프리셋)

API 명세서 v9(및 Learning 부분수정안 v2)는 `Learning Chapter 2` API를 "상세 계약 확정 후 추가"로 비워 두었다. 이 문서는 백엔드가 구현한 계약이다. v9 본문 반영은 명세 담당이, 프론트 연동은 Chapter 2 화면 담당이 한다. 학습 내용 구성은 `docs/Chapter2-개념구성.md`.

## 1. 한 줄 정의

Chapter 2는 **실제 시장 데이터를 쓰지 않는다.** 개념적인 시장 상황(예: 금리가 오른 시장)마다 확인된 조건 카드, "조건 → 가능한 영향 경로" 표, 네 자산군의 기대 방향을 교육용 숫자로 옮긴 **개념 반응표**를 두고, 사용자 비중을 가중해 결과를 만든다. 내 배분과 고정 비교 유형 넷을 같은 표로 계산해 한 응답에 담고, 저장하지 않는다.

| 고정 조건 | 값 | 위치 |
| --- | --- | --- |
| 상황 프리셋 | `RATE_UP` 금리가 오른 시장 · `SLOWDOWN` 경기가 식는 시장 · `INFLATION` 물가가 뛰는 시장 · `WEAK_KRW` 원화가 약해진 시장 | `src/main/resources/data/learning/chapter2-concept.json` (`classet.learning.chapter2.concept-path`) |
| 상황 구성 | 제목 · 확인된 조건 카드 1~3 · 영향 경로 행 1~4 · 자산군 4종 반응(수익률·낙폭·해설) | 반응표 JSON |
| 표시 기준 금액 | 100원 | 코드 상수 |
| 비교 유형 | `CONSERVATIVE` 안정추구형 10/50/10/30 · `MODERATE` 위험중립형 30/40/10/20 · `GROWTH` 적극투자형 50/30/10/10 · `AGGRESSIVE` 공격투자형 70/20/5/5 (명세 5.6 Chapter 3 고정 비교 전략과 같은 코드·이름·비중) | 코드 상수 `Chapter2ComparisonType` |

반응표의 **문구와 숫자 크기는 기획이 정한다.** 기동 시 표를 읽어 검증하며, 조건·영향 경로 누락, 자산군 누락, 낙폭 양수, 코드 중복은 기동 실패로 드러난다. 상황 4개와 방향(부호)은 테스트가 확인한다.

## 2. 상황 목록 조회

```
GET /api/learning/chapters/2/situations
Authorization: Bearer <accessToken>
```

`200 OK` — 단계 순서(`stage` 1부터)대로. 상황은 한 단계씩 클리어하며, 배분 화면의 "확인된 현재 조건" 카드와 "조건 → 가능한 영향 경로" 표를 이 응답으로 그린다.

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
  { "stage": 2, "code": "SLOWDOWN", "title": "경기가 식는 시장", "conditions": ["…"], "influencePaths": [ "…" ] },
  { "stage": 3, "code": "INFLATION", "title": "물가가 뛰는 시장", "...": "…" },
  { "stage": 4, "code": "WEAK_KRW", "title": "원화가 약해진 시장", "...": "…" }
]
```

## 3. 배분 계산

```
POST /api/learning/chapters/2/allocation
Authorization: Bearer <accessToken>
Content-Type: application/json
```

```json
{ "situation": "RATE_UP", "allocation": { "stock": 40, "bond": 30, "gold": 10, "cash": 20 } }
```

| 필드 | 타입 | 규칙 |
| --- | --- | --- |
| `situation` | 문자열 | 상황 목록의 `code`. 없으면 400 |
| `allocation.stock` `bond` `gold` `cash` | 정수 | 각각 0~100, 합계 100. 소수·문자열·누락은 400 |

### 응답 `200 OK`

저장하지 않는 계산이라 201이 아니라 200이다.

```json
{
  "situation": {
    "stage": 1,
    "code": "RATE_UP",
    "title": "금리가 오른 시장",
    "conditions": ["시장금리가 이전보다 높은 수준에 있습니다", "주식시장의 가격 변동이 커진 상태입니다"],
    "influencePaths": [ { "condition": "높은 시장금리", "path": "…" }, { "condition": "높은 차입비용", "path": "…" }, { "condition": "물가 불확실성", "path": "…" } ]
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
        { "type": "STOCK", "ratio": 0.40000000, "returnRate": -0.08000000, "contribution": -0.03200000,
          "maxDrawdown": -0.15000000, "drawdownContribution": -0.06000000, "chainId": 4,
          "chain": "높은 차입비용과 미래이익 평가 하락으로 주식 평가에 부담, 가격 변동 확대" },
        { "type": "BOND",  "ratio": 0.30000000, "returnRate": -0.02000000, "contribution": -0.00600000,
          "maxDrawdown": -0.04000000, "drawdownContribution": -0.01200000, "chainId": 3, "chain": "…" },
        { "type": "GOLD",  "ratio": 0.10000000, "returnRate": -0.01000000, "contribution": -0.00100000,
          "maxDrawdown": -0.06000000, "drawdownContribution": -0.00600000, "chainId": 5, "chain": "…" },
        { "type": "CASH",  "ratio": 0.20000000, "returnRate":  0.03000000, "contribution":  0.00600000,
          "maxDrawdown":  0.00000000, "drawdownContribution":  0.00000000, "chainId": 1, "chain": "…" }
      ],
      "topContribution":   { "type": "CASH",  "contribution":  0.00600000, "chainId": 1 },
      "worstContribution": { "type": "STOCK", "contribution": -0.03200000, "chainId": 4 }
    },
    { "comparisonType": "CONSERVATIVE", "name": "안정추구형", "allocation": { "stock": 10, "bond": 50, "gold": 10, "cash": 30 }, "endValue": 99.00, "returnRate": -0.01000000, "maxDrawdown": -0.04100000, "...": "MINE 과 같은 구조" },
    { "comparisonType": "MODERATE",     "name": "위험중립형", "allocation": { "stock": 30, "bond": 40, "gold": 10, "cash": 20 }, "endValue": 97.30, "returnRate": -0.02700000, "maxDrawdown": -0.06700000, "...": "MINE 과 같은 구조" },
    { "comparisonType": "GROWTH",       "name": "적극투자형", "allocation": { "stock": 50, "bond": 30, "gold": 10, "cash": 10 }, "endValue": 95.60, "returnRate": -0.04400000, "maxDrawdown": -0.09300000, "...": "MINE 과 같은 구조" },
    { "comparisonType": "AGGRESSIVE",   "name": "공격투자형", "allocation": { "stock": 70, "bond": 20, "gold": 5,  "cash": 5  }, "endValue": 94.10, "returnRate": -0.05900000, "maxDrawdown": -0.11600000, "...": "MINE 과 같은 구조" }
  ]
}
```

| 필드 | 정의 |
| --- | --- |
| `situation` | 계산에 쓴 상황(단계 번호 포함). 결과 화면 상단에 제목과 조건 카드를 그대로 다시 보여준다 |
| `modelVersion` | 반응표 버전. 문구·숫자·상황이 바뀌면 올린다 |
| `plans[]` | `MINE` → `CONSERVATIVE` → `MODERATE` → `GROWTH` → `AGGRESSIVE` 순서 고정. 항상 5건 |
| `comparisonType` | 비교 유형 코드. 넷의 코드·이름·비중은 명세 5.6 Chapter 3 "고정 비교 전략"과 같게 맞춘다. `MINE` 만 요청의 비중을 쓴다 |
| `name` | 유형 이름(`내 배분`·`안정추구형`·`위험중립형`·`적극투자형`·`공격투자형`). 화면이 그대로 라벨로 쓴다 |
| `endValue` | `100 × (1 + returnRate)`, 소수 2자리. 화면 "100원 → 96.7원" |
| `returnRate` | `Σ(ratio × 자산군 returnRate)`. 소수 8자리 |
| `maxDrawdown` | `Σ(ratio × 자산군 maxDrawdown)`. 0 이하. 단순 가중이며 교육용 |
| `assets[]` | `STOCK · BOND · GOLD · CASH` 순서 고정, 비중 0이어도 포함. `returnRate`·`maxDrawdown`·`chain`은 반응표 값을 비중과 무관하게 그대로 실어 결과 해설에 쓴다. `contribution` = `ratio × returnRate` |
| `chainId` | 자산 해설 번호 고정: 1 현금 · 3 채권 · 4 주식 · 5 금 |
| `topContribution` | 양(+)의 기여 중 최대와 해설 번호. 없으면 `null`. 화면 "가장 큰 성과 기여 현금 +0.6%p" |
| `worstContribution` | 음(−)의 기여 중 최소. 없으면 `null`. 화면 "가장 큰 하락 기여" |

설명 문구("기대"·"트레이드오프")는 응답에 없다. 프론트가 `topContribution` · `worstContribution` · `chain`으로 만든다. 인과를 단정하는 표현("금리가 올라서 떨어졌다")은 쓰지 않는다.

## 4. 오류

| Status | code | 조건 |
| --- | --- | --- |
| 400 | `INVALID_REQUEST` | 상황 코드 누락·미지원("지원하지 않는 학습 상황입니다."), 비중 누락·0~100 밖·소수, 합계 ≠ 100("네 자산 비중의 합계는 100이어야 합니다.") |
| 401 | `UNAUTHORIZED` | JWT 없음·만료 (v9 공통 코드) |

금융 데이터 반입 여부와 무관하게 동작한다(DB를 읽지 않는다).

## 5. 저장하지 않는 이유와 후속

- 수료는 v9 Learning 부분수정안 v2의 `POST /api/learning/chapters/{chapterId}/complete`(프론트가 4단계 완료를 판단해 호출, 백엔드는 이력만 저장)와 `GET /api/learning/status`를 따른다. Chapter 2 배분 초안의 서버 저장은 수정안이 범위에서 제외했다. 이 API는 계산만 한다.
- 프론트 흐름: 상황 목록 → 단계 1부터 하나씩 → 조건 카드·영향 경로 표 → 배분 입력 → 계산 → 결과 비교 → 다음 단계 → 4단계 후 `POST /complete`. 단계 위치는 프론트 상태 또는 `PUT /api/learning/progress`의 `bundleId`(C2-01~C2-04)로 남긴다. 배분 화면의 고정 문구와 비교 화면의 고정값(`mineResult` · `comparisonPlans`)을 두 API로 대체한다. 비교 카드는 유형 넷이라 내 배분까지 다섯 장이다.
- 상황을 추가·삭제하거나 문구·숫자를 바꾸려면 반응표 JSON만 고치고 `modelVersion`을 올린다.

## 6. 구현 위치

`com.classet.learning.chapter2` — `model/Chapter2ConceptModel` · `Chapter2ConceptStore`(JSON 로드·검증), `controller/Chapter2PracticeController`, `service/Chapter2PracticeService`, `dto/*`(비교 유형은 `dto/Chapter2ComparisonType`), `exception/Chapter2ErrorCode`. 테스트: 서비스 9 · 컨트롤러 5 · 반응표 로더 3.
