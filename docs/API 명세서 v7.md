# Classet API 명세서 v7

> 기준: API 명세서 v6의 요청·응답 구조를 유지하면서 **AI 데이터 전달 계약 v2**, **경제 채널 코드 확장**, **ERD 저장·projection 규칙**, **백테스트 엔진과 이슈 카탈로그의 결합 경계**를 확정했다.
>
> 범위: **Auth / Test / Learning Chapter 1 / Rehearsal / Result / Archive / Issue**
>
> Base URL: `/api`
>
> 개정일: 2026-09-10
>
> 상위 계획 문서: `AI/docs/GDELT_SPARK_FINAL_PLAN_v5.md` + `v6_delta.md`(실행·저장·데모), `AI/docs/HANDOFF_CONTRACT.md`(반입 파일 계약), `AI/docs/NEWS_DETECTION_PLAN.md`(탐지 의미). 이 문서는 그 결정을 **Frontend ↔ Spring 계약**으로 옮긴 것이다.
>
> `Learning Chapter 2`, `Learning Chapter 3`, 구간 설명 순위(`period_attribution`) API는 상세 계약 확정 후 추가한다.
>
> 이 문서의 요청·응답 구조를 Frontend ↔ Backend 연동 기준으로 사용한다. 계산 및 데이터 정책 중 미정 항목은 추후 확정 대상에서 구분한다.

---

## 1. 공통 규칙

### 1.1 인증

인증이 필요한 API는 HTTP Header에 JWT Access Token을 전달한다.

```
Authorization: Bearer {accessToken}
```

- 로그인 사용자의 `userId`는 JWT 검증 후 백엔드에서 식별한다.
- 인증이 필요한 API의 Request Body / Query Parameter에 `userId`를 직접 전달하지 않는다.
- 다른 사용자의 리소스에 접근하는 경우 `403 Forbidden`을 반환한다.

### 1.2 공통 오류 응답 형식

```json
{
  "status": 404,
  "code": "PORTFOLIO_NOT_FOUND",
  "message": "포트폴리오를 찾을 수 없습니다."
}
```

### 1.3 공통 HTTP Status

| Status | 의미 | 적용 기준 |
| --- | --- | --- |
| `400 Bad Request` | 잘못된 요청 | 요청 형식 오류, 입력값 검증 실패 |
| `401 Unauthorized` | 인증 실패 | 로그인 실패, JWT 누락/만료/위조 |
| `403 Forbidden` | 접근 권한 없음 | 다른 사용자의 리소스 접근 |
| `404 Not Found` | 리소스 없음 | Portfolio, Result, Issue 등 대상이 존재하지 않음 |
| `409 Conflict` | 상태 충돌 | 이미 저장됨, 이미 보관함에서 제외됨 등 |
| `500 Internal Server Error` | 서버 내부 오류 | 예상하지 못한 서버 예외 |
| `502 Bad Gateway` | 외부 연동 오류 | 외부 데이터 처리 서버의 비정상 응답 |
| `503 Service Unavailable` | 서비스 이용 불가 | 외부/의존 서비스 일시 사용 불가 |
| `504 Gateway Timeout` | 연동 시간 초과 | 외부 데이터 처리 서버 응답 시간 초과 |

> `500`은 각 API에 반복 기재하지 않고 공통 오류로 처리한다.
>
> `502 / 503 / 504`는 Python/FastAPI/Spark 연동 구조 확정 후 실제 적용 범위를 최종 결정한다. 프론트는 세 코드를 "일시적 서버 오류"로 동일하게 처리하고, 본문이 1.2의 JSON 형식이 아닐 수 있으므로 status 코드로 분기한다. `POST /api/rehearsal/backtest`의 504는 서버에 결과가 생성됐을 수 있으므로 자동 재시도하지 않는다.
>
> `429 Too Many Requests`는 MVP 범위에서 제외한다.

### 1.4 자산 입력과 종목 식별

| 대상 | 백테스트 입력 | 결과·설정 조회의 자산 항목 |
| --- | --- | --- |
| ETF | `etf[].code`, `etf[].amount` | `type: ETF`, `code`, `name`, `amount` |
| 단일종목 | `stocks[].code`, `stocks[].amount` | `type: STOCK`, `code`, `name`, `amount` |
| 채권 | `bondAmount` | `type: BOND`, `amount` |
| 금 | `goldAmount` | `type: GOLD`, `amount` |
| 현금 | `cashAmount` | `type: CASH`, `amount` |

- ETF·단일종목은 데이터에서 제공하는 종목 코드 `code`로 식별한다. 조회·실행·결과·비교·보관함에 같은 규칙을 적용한다.
- `code`는 JSON 문자열이다. `"069500"`의 앞자리 0을 보존하며 숫자로 변환하지 않는다. 예시만으로 모든 종목 코드의 길이를 고정하지 않는다.
- `name`은 표시용 종목명이다. 실행 요청에는 종목 코드와 투자금액을 전달하고, 서버가 종목 유형·지원 여부를 검증한다.
- 채권·금·현금은 기존 금액 필드로 구분한다. 사용자 선택용 종목 코드나 자산 ID를 요구하지 않는다.
- 종목 코드와 DB의 포트폴리오 주식 항목 행 ID는 구분한다. DB 컬럼명이 `symbol`이라면 API의 `code`에 매핑할 수 있다.
- 종목을 나타내는 `code`와 공통 오류 응답의 `code`는 서로 다른 문맥의 필드이다.
- 초기 네 자산 비중은 투자금액으로 계산한다. 주식 비중에는 ETF와 단일종목 투자금액을 합산한다. `endAssetRatios`는 종료 시점의 비중이다.
- **자산군 표기(v6 확정):** 이 API의 자산군 값은 `STOCK / BOND / GOLD / CASH`로 통일한다. 경제 이슈 전달 파일은 `EQUITY / BOND / GOLD / CASH`를 사용하므로 반입 시 `EQUITY → STOCK`으로 변환한다. 프론트는 `EQUITY`를 받지 않는다.

### 1.5 날짜·금액·비율과 예시

- 날짜는 `YYYY-MM-DD` 문자열이다. 시각이 필요한 필드(`publishedAt`, `savedAt`, `generatedAt`)는 시간대를 포함한 ISO 8601 문자열이다.
- Portfolio의 `startDate`, `endDate`는 요청한 분석 기간이다. Result와 그래프의 `actualStartDate`, `actualEndDate`는 실제 계산에 사용한 기간이다.
- 투자금액과 평가금액은 원화 기준의 JSON number이다. 소수점 처리·반올림·비용 반영은 10.2의 계산 정책을 따른다.
- 비율과 수익률은 소수로 전달한다. `0.32`는 32%, `-0.186`은 -18.6%이다.
- `maxDrawdown`은 0 또는 음수로 전달한다. 비교 유형 `MIN_MDD`는 낙폭의 크기가 가장 작은 전략을 뜻한다. 예를 들어 -30%보다 -10%의 낙폭이 작다.
- 종목명·코드와 날짜·금액·성과가 함께 등장하는 예시는 응답 형식 설명용이다. 실제 종목을 계산한 투자 결과가 아니며, 예시만으로 계산 정책을 확정하지 않는다.
- **경제 이슈 문구 규칙(v6):** 이슈 API의 문장과 프론트 표시 문구는 "원인"이 아니라 **"주요 변동 구간과 겹치는 경제 이슈"**, **"당시 영향 가능 경로"**로 표현한다. 날짜 겹침 매칭은 인과 판정이 아니다(9.1).

### 1.6 결과 재조회와 공통 오류 적용

- 백테스트 실행 응답과 `GET /api/result/load`는 최상위 `portfolioId`, `resultId`, `portfolio`, `result`, `intervals` 구조를 함께 사용한다.
- 결과와 그래프·이슈 조회는 보관함 저장 여부와 관계없이 본인 Portfolio에 허용한다. 보관함 불러오기·상세 조회·삭제는 기존처럼 저장 상태를 검사한다.
- 결과 조회는 실행 당시 설정·종목 표시 정보와 해당 실행의 계산 결과를 재현한다. 현재 종목 선택 목록에서 해당 종목이 빠졌다고 기존 결과의 표시 정보를 잃어서는 안 된다.
- 인증 실패는 `401`, 다른 사용자의 Portfolio 접근은 `403 PORTFOLIO_ACCESS_DENIED`, 존재하지 않는 Portfolio는 `404 PORTFOLIO_NOT_FOUND`이다.
- Result가 필요한 조회에서 Portfolio는 존재하지만 연결된 Result가 없으면 `404 RESULT_NOT_FOUND`를 반환한다.
- 요청 파라미터 누락·형식 오류 등은 `400 INVALID_REQUEST`를 사용한다. API별로 정의된 구체적인 입력 오류 코드가 있으면 그 코드를 적용한다.
- `INVALID_REQUEST`의 메시지는 실제 오류 항목에 맞게 작성한다. 본문 구조는 1.2를 유지한다.

```json
{
  "status": 404,
  "code": "RESULT_NOT_FOUND",
  "message": "계산 결과를 찾을 수 없습니다."
}
```

### 1.7 데이터 버전 (v6 신설)

Result는 계산과 구간 이슈 매칭에 사용한 데이터·정책 버전을 보존한다. 같은 설정을 나중에 다시 실행하면 새 버전으로 다른 결과가 나올 수 있으므로, 과거 결과를 재조회할 때는 **그 결과가 사용한 버전**을 함께 반환한다.

| 필드 | 의미 | 부여 시점 |
| --- | --- | --- |
| `versions.financialDataVersion` | 가격·거래일·현금 금리 데이터셋 버전 | Result 생성 시 활성 금융 버전 |
| `versions.calculationPolicyVersion` | 계산 정책 문서 버전 | Result 생성 시 |
| `versions.issueDataVersion` | 경제 이슈 데이터셋 버전 | Result 생성 시 활성 이슈 버전. 활성 버전이 없으면 `null`이며, 이후 최초 이슈 조회 시 그때의 활성 버전으로 **한 번만** 고정한다 |
| `versions.matchingPolicyVersion` | 구간 이슈 매칭 정책 버전 | Result 생성 시. 현재 `DATE_OVERLAP_V1`, 후속 귀인 정책은 `ATTRIBUTION_V1`처럼 새 값 사용 |

- 버전 값은 문자열이며 형식을 API에서 고정하지 않는다(예: `"fin-2026.09.15-1"`, `"issues-2026.09.18-1"`).
- 고정된 버전은 이후 새 버전이 활성화되어도 바뀌지 않는다. 결과 화면의 이슈가 재조회마다 달라지지 않게 하기 위한 규칙이다.
- `versions`는 6.2, 7.1, 7.2, 8.3의 `result` 객체에 공통으로 포함한다. 7.2·8.3 예시는 지면상 생략한다.

---

## 2. Endpoint Summary

### [Frontend ↔︎ Spring]

| 도메인 | 의미 |
| --- | --- |
| `auth` | 로그인 / 회원가입 / 인증 |
| `test` | 성향·지식 테스트 |
| `learning` | 학습 콘텐츠 및 학습 진행 |
| `rehearsal` | 리허설 설정 및 백테스트 실행 |
| `result` | 백테스트 결과 및 파생 분석 |
| `archive` | 저장한 전략 보관 및 관리 |
| `issue` | 경제 이슈 조회 (v6 신설) |

| Domain | Method | Endpoint | 인증 | 설명 |
| --- | --- | --- | --- | --- |
| Auth | `POST` | `/api/auth/login` | X | 로그인 |
| Auth | `POST` | `/api/auth/signup` | X | 회원가입 |
| Test | `GET` | `/api/test/content` | X | 성향/지식 테스트 문항 |
| Test | `POST` | `/api/test/result` | X | 성향/지식 테스트 결과 |
| Learning | `GET` | `/api/learning/progress` | O | 최종 학습 위치 조회 |
| Learning | `PUT` | `/api/learning/progress` | O | 최종 학습 위치 저장 |
| Learning | `GET` | `/api/learning/chapter1/content` | O | Chapter1 커리큘럼 전체 조회 |
| Learning | `POST` | `/api/learning/chapter1/answer` | O | Chapter1 확인 문제 정답 체크 |
| Rehearsal | `GET` | `/api/rehearsal/asset?type={type}&startDate={startDate}` | O | 분석 시작일 기준 선택 가능한 ETF / 단일종목 조회 |
| Rehearsal | `POST` | `/api/rehearsal/backtest` | O | 리허설 백테스트 실행 |
| Result | `GET` | `/api/result/load?portfolioId={portfolioId}` | O | 실행 당시 Portfolio 설정 + Result + ResultInterval 조회 |
| Result | `GET` | `/api/result/comparison?portfolioId={portfolioId}` | O | 같은 조건 비교 결과 조회 |
| Result | `PUT` | `/api/result/save` | O | 전략 보관함 저장 |
| Result | `GET` | `/api/result/graph?portfolioId={portfolioId}` | O | 일별 Portfolio 전체 평가금액 조회 |
| Result | `GET` | `/api/result/issues?portfolioId={portfolioId}` | O | **(v6)** 주요 변동 구간별 겹치는 경제 이슈 조회 |
| Issue | `GET` | `/api/issues/{issueId}?issueDataVersion={version}` | O | **(v6)** 경제 이슈 상세 조회 |
| Archive | `GET` | `/api/archive/list` | O | 저장 전략 목록 조회 |
| Archive | `GET` | `/api/archive/load?portfolioId={portfolioId}` | O | 저장 전략을 리허설 설정으로 불러오기 |
| Archive | `GET` | `/api/archive/detail?portfolioId={portfolioId}` | O | 저장 전략 상세 조회 |
| Archive | `PUT` | `/api/archive/delete?portfolioId={portfolioId}` | O | 보관함에서 전략 제외 |

### [데이터 서버 → Spring] (HTTP API 아님)

경제 이슈 데이터는 HTTP가 아니라 **버전 파일 묶음**으로 전달되고 Spring 반입기가 DB에 적재한다. 계약은 9.5와 `AI/docs/HANDOFF_CONTRACT.md`를 따른다.

---

## 3. Auth

### 3.1 로그인

#### 기본 정보

| 항목 | 값 |
| --- | --- |
| Method | `POST` |
| Endpoint | `/api/auth/login` |
| 인증 | 불필요 |
| 설명 | 이메일과 비밀번호로 로그인하고 JWT Access Token을 발급한다. |

#### Request Body

```json
{
  "email": "user@example.com",
  "password": "password"
}
```

#### Response `200 OK`

```json
{
  "userId": 1,
  "nickname": "사용자 닉네임",
  "accessToken": "..."
}
```

#### Error

#### `401 Unauthorized` — 이메일 또는 비밀번호 불일치

```json
{
  "status": 401,
  "code": "AUTH_INVALID_CREDENTIALS",
  "message": "이메일 또는 비밀번호가 올바르지 않습니다."
}
```

#### 비고

- 존재하지 않는 이메일과 비밀번호 불일치는 동일한 오류로 처리한다.
- 로그아웃 API는 두지 않는다.
- 로그아웃은 프론트엔드에서 JWT Access Token을 삭제하여 처리한다.

---

### 3.2 회원가입

#### 기본 정보

| 항목 | 값 |
| --- | --- |
| Method | `POST` |
| Endpoint | `/api/auth/signup` |
| 인증 | 불필요 |
| 설명 | 신규 사용자를 생성하고 JWT Access Token을 발급한다. |

#### Request Body

```json
{
  "email": "user@example.com",
  "nickname": "사용자 닉네임",
  "password": "password"
}
```

#### Response `200 OK`

```json
{
  "userId": 1,
  "nickname": "사용자 닉네임",
  "accessToken": "..."
}
```

#### Error

#### `409 Conflict` — 이미 가입된 이메일

```json
{
  "status": 409,
  "code": "AUTH_EMAIL_ALREADY_EXISTS",
  "message": "이미 사용 중인 이메일입니다."
}
```

---

## 4. Test

### 4.1 성향·지식 테스트 콘텐츠 조회

#### 기본 정보

| 항목 | 값 |
| --- | --- |
| Method | `GET` |
| Endpoint | `/api/test/content` |
| 인증 | 불필요 |
| 설명 | 성향·지식 테스트에 사용하는 전체 문항과 선택지를 조회한다. |

#### Request

없음

#### 처리

1. 성향·지식 테스트 문항 JSON을 조회한다.
2. 테스트에 사용하는 전체 8개 문항을 반환한다.
3. 문항은 JSON에 정의된 순서대로 반환한다.
4. 정답이나 성향·지식 판별 기준 등 서버 내부 판별에 사용하는 정보는 반환하지 않는다.

#### Response `200 OK`

아래 예시는 응답 구조를 보여주기 위해 일부 문항과 선택지만 축약하였다. 실제 응답에는 `TQ-01 ~ TQ-08` 전체 문항을 반환한다.

```json
{
  "questions": [
    {
      "id": "TQ-01",
      "type": "TENDENCY",
      "situation": null,
      "question": "100만 원, 어떻게 나눌래요?",
      "responses": [
        { "id": "TQ-01-R01", "text": "현금은 베개 밑이 최고" },
        { "id": "TQ-01-R02", "text": "골고루, 한식 뷔페처럼" }
      ]
    },
    {
      "id": "TQ-03",
      "type": "KNOWLEDGE",
      "situation": "내가 ETF를 샀다고 해 볼게요.",
      "question": "그 회사 주가가 반토막 났어요. 내 ETF는?",
      "responses": [
        { "id": "TQ-03-R01", "text": "세트니까 무사해요. 세트는 방탄이에요" },
        { "id": "TQ-03-R02", "text": "그 회사 몫 안에서만 영향을 받아요." }
      ]
    }
  ]
}
```

#### 반환 정보

| 이름 | Type | 설명 |
| --- | --- | --- |
| `questions` | Array | 테스트 전체 문항 |
| `questions[].id` | String | 문항 식별자 |
| `questions[].type` | String | `TENDENCY` 또는 `KNOWLEDGE` |
| `questions[].situation` | String / null | 문항에 앞서 제시하는 상황 설명 |
| `questions[].question` | String | 질문 |
| `questions[].responses` | Array | 사용자가 선택할 응답 목록 |
| `questions[].responses[].id` | String | 응답 식별자 |
| `questions[].responses[].text` | String | 화면에 표시할 응답 문구 |

#### 프론트 연동 규칙

- 테스트 시작 시 한 번 호출하여 전체 문항을 조회한다.
- 사용자가 선택한 응답은 테스트 진행 중 Frontend 상태로 관리한다.
- 문항 선택 시마다 서버에 응답을 전송하지 않는다.
- 전체 문항 응답 완료 후 `POST /api/test/result`를 한 번 호출한다.
- Frontend는 선택한 `questionId`, `responseId`를 최종 제출 전까지 보관한다.

---

### 4.2 성향·지식 테스트 결과 판별

#### 기본 정보

| 항목 | 값 |
| --- | --- |
| Method | `POST` |
| Endpoint | `/api/test/result` |
| 인증 | 불필요 |
| 설명 | 사용자가 선택한 전체 테스트 응답을 바탕으로 현재 성향과 지식 상태를 판별한다. |

#### Request Body

Frontend는 테스트 진행 중 선택한 응답을 보관하고, 전체 8개 문항 응답이 완료되면 한 번에 전달한다.

```json
{
  "answers": [
    { "questionId": "TQ-01", "responseId": "TQ-01-R02" },
    { "questionId": "TQ-02", "responseId": "TQ-02-R03" },
    { "questionId": "TQ-03", "responseId": "TQ-03-R02" },
    { "questionId": "TQ-04", "responseId": "TQ-04-R02" },
    { "questionId": "TQ-05", "responseId": "TQ-05-R01" },
    { "questionId": "TQ-06", "responseId": "TQ-06-R02" },
    { "questionId": "TQ-07", "responseId": "TQ-07-R02" },
    { "questionId": "TQ-08", "responseId": "TQ-08-R03" }
  ]
}
```

#### 입력 항목

| 이름 | Type | 필수 | 설명 |
| --- | --- | --- | --- |
| `answers` | Array | O | 전체 테스트 응답 |
| `answers[].questionId` | String | O | 문항 식별자 |
| `answers[].responseId` | String | O | 해당 문항에서 사용자가 선택한 응답 식별자 |

#### Validation

- 전체 8개 문항에 대한 응답이 존재해야 한다.
- 동일한 `questionId`를 중복 제출할 수 없다.
- `questionId`는 현재 테스트에 존재하는 문항이어야 한다.
- `responseId`는 해당 `questionId`에 속한 응답이어야 한다.
- 유효하지 않은 요청은 결과를 생성하지 않는다.

#### 처리

1. 전체 8개 문항에 대한 사용자 응답을 전달받는다.
2. `questionId`, `responseId`의 유효성을 검증한다.
3. `TENDENCY` 문항의 응답별 점수를 합산한다.
4. 합산 점수가 포함되는 `tendencyResults`의 점수 구간을 조회한다.
5. `KNOWLEDGE` 문항의 `correctResponseId`와 사용자 응답을 비교해 정답 수를 계산한다.
6. 정답 수가 포함되는 `knowledgeResults`의 구간을 조회한다.
7. 오답인 지식 문항의 `conceptTag`를 아직 낯선 개념으로 구성한다.
8. 성향 결과, 지식 결과, 아직 낯선 개념을 반환한다.
9. 제출한 응답과 판별 결과는 DB에 저장하지 않는다.

#### Response `200 OK`

```json
{
  "tendency": {
    "type": "HAMSTER",
    "name": "햄스터",
    "subtitle": "골고루 나눠 담기",
    "description": "볼주머니 양쪽에 균등하게 채우는 분. 한쪽만 채우면 얼굴이 기울어서요"
  },
  "knowledge": {
    "level": "MIDDLE",
    "text": "절반쯤 익숙해요",
    "description": null,
    "correctCount": 2,
    "totalCount": 4
  },
  "unfamiliarConcepts": [
    { "conceptTag": "수익률과 최대 낙폭은 다른 얘기", "chapter": 1, "bundle": 7 },
    { "conceptTag": "돈의 숫자와 살 수 있는 양은 다르다", "chapter": 1, "bundle": 1 }
  ]
}
```

#### 반환 정보

| 이름 | Type | 설명 |
| --- | --- | --- |
| `tendency` | Object | 현재 성향 판별 결과 |
| `tendency.type` | String | 성향 결과 식별값 |
| `tendency.name` | String | 성향 결과 이름 |
| `tendency.subtitle` | String | 성향 결과 부제 |
| `tendency.description` | String | 성향 결과 설명 |
| `knowledge` | Object | 현재 지식 상태 |
| `knowledge.level` | String | 지식 결과 구간 |
| `knowledge.text` | String | 지식 상태 표시 문구 |
| `knowledge.description` | String / null | 지식 상태 설명 |
| `knowledge.correctCount` | Integer | 지식 문항 정답 수 |
| `knowledge.totalCount` | Integer | 전체 지식 문항 수 |
| `unfamiliarConcepts` | Array | 오답 문항에서 추출한 아직 낯선 개념 목록 |
| `unfamiliarConcepts[].conceptTag` | String | 학습이 필요한 개념 |
| `unfamiliarConcepts[].chapter` | Integer | 해당 개념을 다루는 Chapter |
| `unfamiliarConcepts[].bundle` | Integer | 해당 개념을 다루는 학습 묶음 |

#### 판별 규칙

#### 성향

`TENDENCY` 문항은 선택한 응답에 정의된 점수를 합산한다.

```json
{
  "questionId": "TQ-01",
  "scores": { "TQ-01-R01": 1, "TQ-01-R02": 2, "TQ-01-R03": 3, "TQ-01-R04": 4 }
}
```

합산 결과는 `tendencyResults`의 `minScore ~ maxScore` 구간과 비교한다.

#### 지식

`KNOWLEDGE` 문항은 각 문항의 `correctResponseId`와 사용자가 선택한 `responseId`를 비교한다.

```json
{
  "questionId": "TQ-03",
  "correctResponseId": "TQ-03-R02",
  "conceptTag": "ETF와 한 회사 주식의 차이",
  "chapter": 1,
  "bundle": 5
}
```

- 정답이면 `correctCount`를 1 증가시킨다.
- 오답이면 해당 문항의 `conceptTag`, `chapter`, `bundle`을 `unfamiliarConcepts`에 포함한다.
- 최종 정답 수를 `knowledgeResults`의 `minCorrect ~ maxCorrect` 구간과 비교해 지식 결과를 결정한다.

#### Error

| Status | Code | 조건 |
| --- | --- | --- |
| `400` | `INVALID_REQUEST` | 응답 누락, 중복 문항, 존재하지 않는 문항·응답 |
| `500` | 공통 서버 오류 | 판별 규칙 또는 결과 데이터가 정상적으로 로드되지 않음 |

```json
{
  "status": 400,
  "code": "INVALID_REQUEST",
  "message": "모든 테스트 문항에 응답해 주세요."
}
```

#### 비고

- `tendencyRules`, `knowledgeRules`, `tendencyResults`, `knowledgeResults`는 서버 내부 판별 데이터이며 Frontend에 직접 제공하지 않는다.
- 테스트 결과와 사용자의 제출 응답은 DB에 저장하지 않는다.
- 테스트 결과에 따라 학습 시작 위치를 변경하지 않는다.
- 모든 사용자는 결과와 관계없이 Chapter 1부터 학습한다.
- 성향 결과는 추천 자산·추천 비중·투자 적합성 판단에 사용하지 않는다.
- 지식 결과는 점수나 등급을 사용자에게 강조하기보다 현재 익숙하지 않은 개념을 안내하는 데 사용한다.

---

## 5. Learning

### 5.1 학습 진도 조회

#### 기본 정보

| 항목 | 값 |
| --- | --- |
| Method | `GET` |
| Endpoint | `/api/learning/progress` |
| 인증 | 필요 |
| 설명 | JWT 인증 사용자 기준으로 마지막 학습 위치를 조회한다. |

#### Request

없음

> 사용자 식별은 JWT Access Token을 기준으로 처리하며, `userId`는 직접 전달하지 않는다.

#### Response `200 OK`

```json
{
  "chapter": 1,
  "bundleId": "C1-B03",
  "pageId": "C1-12"
}
```

#### Response 필드

| 필드 | 타입 | 설명 |
| --- | --- | --- |
| `chapter` | `number` | 마지막으로 학습한 Chapter |
| `bundleId` | `string \| null` | 마지막으로 학습한 Bundle ID |
| `pageId` | `string \| null` | 마지막으로 학습한 Page ID |

#### 비고

- 학습을 시작하지 않은 사용자는 `chapter`를 `1`, `bundleId`와 `pageId`를 `null`로 반환한다.
- 사용자 식별은 JWT 인증 정보에서 처리한다.

---

### 5.2 학습 진도 저장

#### 기본 정보

| 항목 | 값 |
| --- | --- |
| Method | `PUT` |
| Endpoint | `/api/learning/progress` |
| 인증 | 필요 |
| 설명 | JWT 인증 사용자 기준으로 마지막 학습 위치를 저장한다. |

#### Request Body

```json
{
  "chapter": 1,
  "bundleId": "C1-B03",
  "pageId": "C1-12"
}
```

#### 입력 항목

| 필드 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `chapter` | `number` | O | 현재 학습 중인 Chapter |
| `bundleId` | `string` | O | 현재 학습 중인 Bundle ID |
| `pageId` | `string` | O | 현재 학습 중인 Page ID |

#### Validation

- `chapter`는 유효한 Chapter 번호여야 한다.
- `bundleId`는 해당 `chapter`에 속한 유효한 Bundle ID여야 한다.
- `pageId`는 해당 `bundleId`에 속한 유효한 Page ID여야 한다.
- 요청한 `chapter`, `bundleId`, `pageId` 조합이 실제 커리큘럼 구조와 일치해야 한다.

#### 처리

1. JWT Access Token을 기준으로 사용자를 식별한다.
2. Request Body로 전달받은 `chapter`, `bundleId`, `pageId`를 검증한다.
3. 해당 사용자의 마지막 학습 위치를 갱신한다.
4. 저장이 완료되면 성공 응답을 반환한다.

#### Response `204 No Content`

본문 없음

#### Error

| Status | Code | 조건 |
| --- | --- | --- |
| `400` | `INVALID_REQUEST` | 유효하지 않은 Chapter, Bundle, Page 조합 |
| `401` | `UNAUTHORIZED` | JWT 인증 실패 |

```json
{
  "status": 400,
  "code": "INVALID_REQUEST",
  "message": "유효하지 않은 학습 위치입니다."
}
```

#### 비고

- 사용자 식별은 JWT 인증 정보에서 처리한다.
- `userId`는 직접 전달하지 않는다.
- 이 API는 마지막 학습 위치 저장만 담당한다.

---

### 5.3 Chapter 1 콘텐츠 조회

#### 기본 정보

| 항목 | 값 |
| --- | --- |
| Method | `GET` |
| Endpoint | `/api/learning/chapter1/content` |
| 인증 | 필요 |
| 설명 | Chapter 1의 전체 학습 콘텐츠를 조회한다. |

#### Request

없음

> 사용자 식별은 JWT Access Token을 기준으로 처리하며, `userId`는 직접 전달하지 않는다.

#### 처리

1. JWT Access Token을 기준으로 사용자를 인증한다.
2. Chapter 1 콘텐츠 JSON을 조회한다.
3. `QUIZ`, `MATCHING`의 정답 판정용 데이터를 제거한다.
4. 7개 Bundle과 31개 Page 전체를 한 번에 반환한다.

#### Response `200 OK`

```json
{
  "chapter": 1,
  "title": "투자 판단에 필요한 기초 언어",
  "bundles": [
    {
      "id": "C1-B01",
      "title": "돈의 가치·물가·금리",
      "question": "같은 돈은 시간이 지나도 같은 가치일까?",
      "pages": [
        {
          "id": "C1-01",
          "title": "돈의 액수와 돈의 가치는 다를 수 있어요",
          "estimatedTime": "35초",
          "elements": [
            { "type": "QUESTION", "text": "통장에 10,000원이 그대로 있으면 그 돈의 가치도 그대로일까요?" },
            { "type": "TEXT", "text": "..." },
            { "type": "KEY_MESSAGE", "text": "돈의 숫자와 그 돈으로 살 수 있는 양은 같지 않을 수 있다." }
          ]
        }
      ]
    }
  ],
  "completion": {
    "message": "...",
    "reviewItems": [
      "기준금리와 시장금리는 같은 값이 아니다.",
      "채권 가격은 금리·신용·만기 등에 따라 변할 수 있다."
    ]
  }
}
```

> 실제 응답에서는 Chapter 1의 7개 Bundle과 31개 Page 전체를 반환한다.

#### 조회 API 제외 필드

`QUIZ`

```
correctResponseId
correctFeedback
wrongFeedback
```

`MATCHING`

```
answers[]
```

정답 판정에 필요한 데이터는 Backend 내부에서만 사용한다.

#### Error

#### `401 Unauthorized` — 인증 실패

```json
{
  "status": 401,
  "code": "UNAUTHORIZED",
  "message": "인증이 필요합니다."
}
```

#### `500 Internal Server Error` — Chapter 1 콘텐츠 조회 실패

```json
{
  "status": 500,
  "code": "INTERNAL_SERVER_ERROR",
  "message": "학습 콘텐츠를 불러오지 못했습니다."
}
```

#### 비고

- Chapter 1 콘텐츠는 최초 진입 시 한 번에 조회한다.
- Frontend는 반환받은 `pages[]`와 `elements[]`를 기준으로 화면을 순차 렌더링한다.
- Page 이동마다 콘텐츠 조회 API를 다시 호출하지 않는다.
- 확인 문제 정답 판정은 `POST /api/learning/chapter1/answer`에서 처리한다.

---

### 5.4 Chapter 1 확인 문제 정답 판정

#### 기본 정보

| 항목 | 값 |
| --- | --- |
| Method | `POST` |
| Endpoint | `/api/learning/chapter1/answer` |
| 인증 | 필요 |
| 설명 | Chapter 1 확인 문제에 대한 사용자 응답을 판정하고 결과를 반환한다. |

#### Request Body

객관식 `QUIZ`

```json
{
  "questionId": "C1-04-Q01",
  "responseId": "C1-04-Q01-R02"
}
```

연결형 `MATCHING`

```json
{
  "matchingId": "C1-14-M01",
  "answers": [
    { "itemId": "C1-14-M01-I01", "optionId": "C1-14-M01-O01" },
    { "itemId": "C1-14-M01-I02", "optionId": "C1-14-M01-O02" },
    { "itemId": "C1-14-M01-I03", "optionId": "C1-14-M01-O03" },
    { "itemId": "C1-14-M01-I04", "optionId": "C1-14-M01-O04" }
  ]
}
```

#### 입력 항목

| 필드 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `questionId` | `string` | 조건부 | 객관식 확인 문제 ID |
| `responseId` | `string` | 조건부 | 객관식에서 선택한 응답 ID |
| `matchingId` | `string` | 조건부 | 연결형 확인 문제 ID |
| `answers` | `array` | 조건부 | 연결형 문제의 사용자 응답 |
| `answers[].itemId` | `string` | 조건부 | 연결 대상 Item ID |
| `answers[].optionId` | `string` | 조건부 | 선택한 Option ID |

#### Validation

- 객관식 요청은 `questionId`, `responseId`를 모두 포함해야 한다.
- `responseId`는 해당 `questionId`에 속한 응답이어야 한다.
- 연결형 요청은 `matchingId`, `answers`를 포함해야 한다.
- `itemId`, `optionId`는 해당 `matchingId`에 속한 값이어야 한다.
- 존재하지 않는 문제 또는 응답 조합은 판정하지 않는다.

#### 처리

1. JWT Access Token을 기준으로 사용자를 인증한다.
2. 전달받은 문제 ID와 응답값을 검증한다.
3. Backend 내부 Chapter 1 JSON의 정답 데이터와 비교한다.
4. 판정 결과를 반환한다.

#### Response `200 OK`

객관식 정답 예시

```json
{
  "correct": true,
  "feedback": "맞아요. 계좌의 숫자가 같아도 같은 돈으로 살 수 있는 양은 줄 수 있습니다."
}
```

객관식 오답 예시

```json
{
  "correct": false,
  "feedback": "계좌에 적힌 액수와 실제로 살 수 있는 양을 나누어 보세요. 물가와 금리도 연결되지만 항상 같은 날 같은 폭으로 움직이지는 않습니다."
}
```

연결형 예시

```json
{
  "correct": true
}
```

#### Error

#### `400 Bad Request` — 유효하지 않은 문제 또는 응답

```json
{
  "status": 400,
  "code": "INVALID_REQUEST",
  "message": "유효하지 않은 확인 문제 응답입니다."
}
```

#### `401 Unauthorized` — 인증 실패

```json
{
  "status": 401,
  "code": "UNAUTHORIZED",
  "message": "인증이 필요합니다."
}
```

#### 비고

- 확인 문제 응답 자체는 DB에 저장하지 않는다.
- 사용자 식별은 JWT 인증 정보에서 처리하며 `userId`는 직접 전달하지 않는다.
- 객관식 여부와 연결형 여부는 전달된 문제 식별자를 기준으로 Backend에서 구분한다.
- 학습 위치 저장은 `PUT /api/learning/progress`에서 처리한다.

---

## 6. Rehearsal

### 6.1 투자 종목 조회

#### 기본 정보

| 항목 | 값 |
| --- | --- |
| Method | `GET` |
| Endpoint | `/api/rehearsal/asset?type={type}&startDate={startDate}` |
| 인증 | 필요 |
| 설명 | 사용자가 선택한 분석 시작일을 기준으로 투자 가능한 ETF 또는 단일종목 목록을 조회한다. |

#### Query Parameter

| 이름 | Type | 필수 | 설명 |
| --- | --- | --- | --- |
| `type` | String | O | `ETF` 또는 `STOCK` |
| `startDate` | Date String | O | 요청 분석 시작일, `YYYY-MM-DD` |

#### Request Example

```
GET /api/rehearsal/asset?type=ETF&startDate=2018-01-01
Authorization: Bearer {accessToken}
```

#### 처리

1. JWT 인증, `type`, 날짜 형식 및 지원 범위를 검증한다.
2. 서비스 지원 종목 중 요청 `startDate`까지 상장된 종목을 대상으로 한다. 이후 상장 종목은 제외한다.
3. 해당 과거 시점에 거래가 종료된 종목 등 시작 시점에 투자할 수 없는 종목은 제외한다. 현재의 상장 상태만으로 과거 거래 가능 여부를 판단하지 않는다.
4. 계산 시작에 필요한 가격을 확보할 수 있는지 공통 데이터 검증 규칙으로 판정한다.
5. 정해진 중립적 순서로 선택 가능한 전체 목록을 반환한다.

#### Response `200 OK`

```json
[
  { "code": "069500", "name": "KODEX 200" },
  { "code": "102110", "name": "TIGER 200" }
]
```

조건에 맞는 종목이 없으면 `200 OK`와 빈 배열을 반환한다.

```json
[]
```

#### Error

| Status | Code | 조건 |
| --- | --- | --- |
| `400` | `INVALID_REQUEST` | `type`·`startDate` 누락, 잘못된 유형·날짜 형식·지원 범위 |
| `401` | 공통 인증 오류 | JWT 누락·만료·위조 |

```json
{
  "status": 400,
  "code": "INVALID_REQUEST",
  "message": "startDate는 YYYY-MM-DD 형식의 필수 값입니다."
}
```

#### 프론트 연동 규칙

- 시작일 선택 후 목록을 조회한다. 시작일 없이 호출하면 오류이며, 서버가 오늘이나 임의의 날짜를 대신 사용하지 않는다.
- 시작일을 변경하면 목록을 다시 조회하고 기존 선택의 `code`가 새 목록에 있는지 확인한다.
- 유효하지 않은 선택은 사용자에게 안내하고 재선택 전 실행을 막는다. 금액을 임의로 다른 종목에 배분하지 않는다.
- 빠른 날짜 변경 시 가장 최근 날짜의 응답만 반영한다. 재조회 중이거나 실패한 경우 기존 선택의 유효성을 확정하지 않는다.

#### 비고

- 시작일 기준 종목 선택을 위한 조회이다. 전체 분석 기간의 계산 가능 여부는 `/api/rehearsal/backtest`에서 별도로 재검증한다.
- 목록에는 페이지네이션을 두지 않는다. 선택 가능 목록과 정렬 기준의 구체적인 데이터 범위는 데이터 준비 과정에서 정한다.
- 상장 여부는 요청 `startDate`를 기준으로 판정한다. 휴장일의 실제 평가 시작일, 거래정지·가격 결측 판정은 10.2의 계산 정책에서 확정한다.
- 목록에 존재하더라도 종료일까지의 데이터가 불완전하면 백테스트 실행은 차단될 수 있다.
- 서버·의존 서비스 오류는 1.3의 공통 정책을 따른다.

---

### 6.2 백테스트 실행

#### 기본 정보

| 항목 | 값 |
| --- | --- |
| Method | `POST` |
| Endpoint | `/api/rehearsal/backtest` |
| 인증 | 필요 |
| 설명 | 리허설 설정을 기반으로 Portfolio를 생성하고 백테스트를 실행한다. |

#### Request Body

```json
{
  "totalAmount": 10000000,
  "startDate": "2020-01-01",
  "endDate": "2025-01-01",
  "etf": [ { "code": "069500", "amount": 2000000 } ],
  "stocks": [ { "code": "005930", "amount": 2000000 } ],
  "bondAmount": 3000000,
  "goldAmount": 2000000,
  "cashAmount": 1000000
}
```

#### 입력 항목

| 이름 | 설명 |
| --- | --- |
| `totalAmount` | 초기 투자금 |
| `startDate` | 요청 분석 시작일 |
| `endDate` | 요청 분석 종료일 |
| `etf` | 선택 ETF 목록. 각 항목은 문자열 `code`와 투자금액 `amount` |
| `stocks` | 선택 단일종목 목록. 각 항목은 문자열 `code`와 투자금액 `amount` |
| `bondAmount` | 채권 투자금액 |
| `goldAmount` | 금 투자금액 |
| `cashAmount` | 현금 투자금액 |

#### Validation

- 초기 투자금 범위 검증
- 분석 시작일과 종료일이 확정 지원 기간 `2015-03-01~2026-07-31` 안인지 검증
- 최소 분석 기간 검증
- ETF / 단일종목 / 채권 / 금 / 현금 투자금액 합계 = 초기 투자금
- 각 투자금액은 `0` 이상
- `etf[].code`·`stocks[].code`가 서비스 지원 종목인지 검증
- 각 종목 코드가 입력된 ETF / 단일종목 유형에 맞는지 검증
- 요청 시작일 기준 상장·거래 가능 여부와 계산 시작에 필요한 가격을 검증
- 종료일까지의 전체 기간에 필요한 데이터가 확보되는지 검증
- 종목 목록을 먼저 조회했더라도 실행 API에서 위 검증을 다시 수행
- 입력·기간 검증에 실패하면 정상 실행 결과를 생성하지 않음

#### 처리

1. JWT에서 로그인 사용자 식별
2. 사용자 입력값으로 Portfolio 생성
3. Portfolio는 기본 `is_saved = false`
4. Spring이 이 실행에 사용할 활성 `financialDataVersion`과 `issueDataVersion`을 각각 한 번만 읽고 `matchingPolicyVersion=DATE_OVERLAP_V1`을 선택한다. 활성 이슈 버전이 없으면 `issueDataVersion` 후보는 `null`이다.
5. 과거 금융 데이터를 기반으로 백테스트 수행. 경제 이슈는 수익률·MDD·구간 산출의 입력이 아니다.
6. Result 생성. 4번에서 정한 `financialDataVersion`, `calculationPolicyVersion`, `issueDataVersion`(없으면 `null`), `matchingPolicyVersion`을 Result에 기록한다(1.7).
7. 주요 변동 구간을 ResultInterval로 생성
8. 필요한 경우 같은 조건 비교용 자식 Portfolio와 각각의 Result 생성. 하나의 실행에서 만든 원본·비교 Result는 4번의 동일한 이슈 버전과 매칭 정책 버전을 사용한다.
9. 해당 실행의 일별 평가금액을 `GET /api/result/graph`에서 조회할 수 있도록 보관하거나 같은 실행 데이터로 재생성 가능한 경로 확보
10. 최초 결과 화면에 필요한 Portfolio + Result + ResultInterval 반환

계산 완료 후 `200 OK`와 결과를 반환하는 동기 실행 계약이다. 그래프·이슈 조회를 별도의 계산 대기 상태로 제공하는 계약은 포함하지 않는다. 실행 응답에 경제 이슈는 포함하지 않으며 `GET /api/result/issues`로 별도 조회한다.

#### Response `200 OK`

```json
{
  "portfolioId": 1,
  "resultId": 1,
  "portfolio": {
    "totalAmount": 10000000,
    "startDate": "2020-01-01",
    "endDate": "2025-01-01",
    "assets": [
      { "type": "ETF", "code": "069500", "name": "KODEX 200", "amount": 2000000 },
      { "type": "STOCK", "code": "005930", "name": "삼성전자", "amount": 2000000 },
      { "type": "BOND", "amount": 3000000 },
      { "type": "GOLD", "amount": 2000000 },
      { "type": "CASH", "amount": 1000000 }
    ]
  },
  "result": {
    "actualStartDate": "2020-01-02",
    "actualEndDate": "2024-12-31",
    "finalValue": 13200000,
    "returnRate": 0.32,
    "maxDrawdown": -0.186,
    "endAssetRatios": [
      { "type": "STOCK", "ratio": 0.46 },
      { "type": "BOND", "ratio": 0.27 },
      { "type": "GOLD", "ratio": 0.18 },
      { "type": "CASH", "ratio": 0.09 }
    ],
    "versions": {
      "financialDataVersion": "fin-2026.09.15-1",
      "calculationPolicyVersion": "calc-policy-v1.1",
      "issueDataVersion": "issues-2026.09.18-1",
      "matchingPolicyVersion": "DATE_OVERLAP_V1"
    }
  },
  "intervals": [
    {
      "intervalId": 1,
      "types": [ "MDD" ],
      "startDate": "2020-02-19",
      "endDate": "2020-03-23",
      "returnRate": -0.186,
      "assets": [
        { "type": "STOCK", "ratio": 0.5, "returnRate": -0.356, "contribution": -0.178 },
        { "type": "BOND", "ratio": 0.3, "returnRate": -0.02, "contribution": -0.006 },
        { "type": "GOLD", "ratio": 0.1, "returnRate": -0.018, "contribution": -0.002 },
        { "type": "CASH", "ratio": 0.1, "returnRate": 0, "contribution": 0 }
      ]
    }
  ]
}
```

#### 비고

- 리허설 실행 결과는 항상 DB에 저장한다.
- `is_saved`는 DB 저장 여부가 아니라 보관함 노출 여부를 의미한다.
- 사용자가 저장을 선택하면 기존 Portfolio의 `is_saved`를 `true`로 변경한다.
- ETF / 단일종목은 `code`로 식별한다. 응답에는 실행 당시 종목명 `name`도 반환한다.
- 채권·금·현금은 각각의 투자금액으로 입력받고, 응답에서는 `type`과 `amount`로 표현한다.
- 요청에는 전략명이 없다. 보관함 저장 시 제목을 받으므로, 실행 단계에서는 제목 없는 Portfolio를 생성할 수 있어야 한다.
- 최초 실행 응답과 `GET /api/result/load` 응답은 같은 구조를 사용한다.
- 일별 전체 평가금액은 7.4의 그래프 API로, 경제 이슈는 7.5의 이슈 API로 조회한다.

#### Error

| Status | Code | 조건 |
| --- | --- | --- |
| `400` | `INVALID_REQUEST` | 금액·기간·합계·종목 코드·유형·데이터 지원 범위 등의 입력 검증 실패 |
| `400` | `UNSUPPORTED_RANGE` | 요청 시작일이 `2015-03-01`보다 이르거나 종료일이 `2026-07-31`보다 늦음 |
| `400` | `ASSET_NOT_AVAILABLE_AT_START_DATE` | 요청 시작일에 투자할 수 없는 ETF / 단일종목 포함 |
| `401` | 공통 인증 오류 | JWT 누락·만료·위조 |

```json
{
  "status": 400,
  "code": "ASSET_NOT_AVAILABLE_AT_START_DATE",
  "message": "분석 시작일에 투자할 수 없는 종목이 포함되어 있습니다."
}
```

```json
{
  "status": 400,
  "code": "UNSUPPORTED_RANGE",
  "message": "지원 기간은 2015-03-01 ~ 2026-07-31입니다."
}
```

데이터가 지원하지 않는 기간을 요청한 경우와 내부 데이터 장애를 구분한다. 내부 계산 오류는 공통 `500`이다.

---

## 7. Result

### 7.1 결과 조회

#### 기본 정보

| 항목 | 값 |
| --- | --- |
| Method | `GET` |
| Endpoint | `/api/result/load?portfolioId={portfolioId}` |
| 인증 | 필요 |
| 설명 | 실행 당시 Portfolio 설정과 연결된 Result / ResultInterval을 함께 조회한다. |

#### Query Parameter

| 이름 | Type | 필수 | 설명 |
| --- | --- | --- | --- |
| `portfolioId` | Long | O | 결과를 조회할 Portfolio ID |

#### 처리

1. JWT에서 로그인 사용자 식별
2. `portfolioId`에 해당하는 Portfolio 조회
3. 사용자 소유 Portfolio인지 확인
4. Portfolio에 연결된 Result 조회
5. Result에 연결된 ResultInterval 조회
6. 실행 당시 Portfolio 설정과 종목 표시 정보, 데이터 버전을 포함해 반환

#### Response `200 OK`

6.2의 응답과 같은 구조다. `result.versions`를 포함한다.

```json
{
  "portfolioId": 1,
  "resultId": 1,
  "portfolio": { "...": "6.2와 동일" },
  "result": {
    "actualStartDate": "2020-01-02",
    "actualEndDate": "2024-12-31",
    "finalValue": 13200000,
    "returnRate": 0.32,
    "maxDrawdown": -0.186,
    "endAssetRatios": [ { "type": "STOCK", "ratio": 0.46 }, { "type": "BOND", "ratio": 0.27 }, { "type": "GOLD", "ratio": 0.18 }, { "type": "CASH", "ratio": 0.09 } ],
    "versions": {
      "financialDataVersion": "fin-2026.09.15-1",
      "calculationPolicyVersion": "calc-policy-v1.1",
      "issueDataVersion": "issues-2026.09.18-1",
      "matchingPolicyVersion": "DATE_OVERLAP_V1"
    }
  },
  "intervals": [ { "...": "6.2와 동일" } ]
}
```

#### Error

#### `404 Not Found`

```json
{ "status": 404, "code": "PORTFOLIO_NOT_FOUND", "message": "포트폴리오를 찾을 수 없습니다." }
```

#### `403 Forbidden`

```json
{ "status": 403, "code": "PORTFOLIO_ACCESS_DENIED", "message": "해당 포트폴리오에 접근할 수 없습니다." }
```

#### `404 Not Found` — 연결된 Result 없음

```json
{ "status": 404, "code": "RESULT_NOT_FOUND", "message": "계산 결과를 찾을 수 없습니다." }
```

#### 주요 구간 유형

| Type | 설명 |
| --- | --- |
| `MDD` | 최대 낙폭 구간 |
| `DOWN20` | 20거래일 최대 하락 구간 |
| `UP20` | 20거래일 최대 상승 구간 |

#### 비고

- MDD 시작일 / 종료일은 Result에 중복 저장하지 않고 ResultInterval에서 관리한다.
- 구간별 자산 성과 기여는 `구간 시작 시점 자산 비중 × 자산별 구간 수익률`로 계산한다.
- 같은 조건 비교는 7.2, 경제 이슈는 7.5의 별도 API를 사용한다.
- `is_saved`가 `false`여도 본인 실행 결과는 조회할 수 있다. 저장 전략만 허용하는 `/api/archive/detail`과 구분한다.
- `portfolio.startDate`·`endDate`는 요청한 기간, `result.actualStartDate`·`actualEndDate`는 실제 계산 기간이다.
- ETF·STOCK 항목의 `code`, `name`, `amount`로 종목과 배분을 복원한다. 초기 비중은 투자금액으로 계산한다.
- 새로고침과 URL 재접근 시 이 응답을 기준으로 설정·결과를 복원한다.
- 그래프는 `GET /api/result/graph?portfolioId={portfolioId}`를 별도 호출한다.
- `400`·`401` 및 공통 서버 오류는 1장의 규칙을 적용한다.

---

### 7.2 같은 조건 비교 조회

#### 기본 정보

| 항목 | 값 |
| --- | --- |
| Method | `GET` |
| Endpoint | `/api/result/comparison?portfolioId={portfolioId}` |
| 인증 | 필요 |
| 설명 | 기준 Portfolio에 연결된 같은 조건 비교용 Portfolio들의 결과를 조회한다. |

#### Query Parameter

| 이름 | Type | 필수 | 설명 |
| --- | --- | --- | --- |
| `portfolioId` | Long | O | 비교 기준이 되는 원본 Portfolio ID |

#### 처리

1. JWT에서 로그인 사용자 식별
2. 기준 Portfolio 조회 및 소유권 확인
3. 기준 Portfolio를 부모로 참조하는 비교용 자식 Portfolio 조회
4. 각 비교 Portfolio의 Result 조회
5. 각 Result의 ResultInterval 조회
6. 비교 전략별 Portfolio + Result + ResultInterval 반환

#### Response `200 OK`

비교 응답 예시는 구조를 보여주기 위해 구간별 자산 상세 배열과 `versions`를 생략한 축약 예시이다. 실제 `intervals`에는 7.1과 같은 `assets` 배열을, `result`에는 `versions`를 포함한다.

```json
{
  "portfolioId": 1,
  "comparisons": [
    {
      "comparisonType": "MAX_RETURN",
      "portfolio": {
        "portfolioId": 2,
        "totalAmount": 10000000,
        "startDate": "2020-01-01",
        "endDate": "2025-01-01",
        "assets": [
          { "type": "ETF", "code": "069500", "name": "KODEX 200", "amount": 3000000 },
          { "type": "STOCK", "code": "005930", "name": "삼성전자", "amount": 3000000 },
          { "type": "BOND", "amount": 2000000 },
          { "type": "GOLD", "amount": 1000000 },
          { "type": "CASH", "amount": 1000000 }
        ]
      },
      "result": {
        "resultId": 2,
        "actualStartDate": "2020-01-02",
        "actualEndDate": "2024-12-31",
        "finalValue": 14100000,
        "returnRate": 0.41,
        "maxDrawdown": -0.15,
        "endAssetRatios": [
          { "type": "STOCK", "ratio": 0.52 }, { "type": "BOND", "ratio": 0.24 }, { "type": "GOLD", "ratio": 0.16 }, { "type": "CASH", "ratio": 0.08 }
        ]
      },
      "intervals": [
        { "intervalId": 4, "types": [ "MDD" ], "startDate": "2020-02-19", "endDate": "2020-03-23", "returnRate": -0.15 }
      ]
    }
  ]
}
```

#### 비교 유형

| Type | 설명 |
| --- | --- |
| `MAX_RETURN` | 누적 수익률이 가장 높은 전략 |
| `MIN_MDD` | MDD가 가장 작은 전략 |
| `MDD_DEFENSE` | 원본 전략의 MDD 구간에서 가장 방어력이 높은 전략 |
| `SAVED` | 동일 기간의 기존 저장 전략 |

#### Error

#### `404 Not Found`

```json
{ "status": 404, "code": "PORTFOLIO_NOT_FOUND", "message": "포트폴리오를 찾을 수 없습니다." }
```

#### `403 Forbidden`

```json
{ "status": 403, "code": "PORTFOLIO_ACCESS_DENIED", "message": "해당 포트폴리오에 접근할 수 없습니다." }
```

#### 비고

- `result_comparison` 테이블은 사용하지 않는다.
- 비교 결과는 별도의 비교용 Portfolio + Result 구조로 관리한다.
- 각 비교 Portfolio는 원본 Portfolio를 부모로 참조한다.
- 다른 사용자의 Portfolio는 비교 대상에 포함하지 않는다.
- 비교 Portfolio의 ETF·STOCK 항목도 `code`, `name`, `amount`로 반환한다.
- 비교 전략의 그래프·이슈는 응답에 포함된 비교 Portfolio ID로 7.4·7.5 API를 호출한다. 동일하게 소유권을 검사한다.
- 연결된 Result가 없으면 1.6의 `404 RESULT_NOT_FOUND`를 적용한다.
- `SAVED` 전략을 비교용 자식 Portfolio로 연결·보관하는 세부 방식은 10.2의 확정 대상이다.

---

### 7.3 전략 저장

#### 기본 정보

| 항목 | 값 |
| --- | --- |
| Method | `PUT` |
| Endpoint | `/api/result/save` |
| 인증 | 필요 |
| 설명 | 리허설 결과의 기존 Portfolio를 보관함에 저장한다. |

#### Request Body

```json
{ "portfolioId": 1, "title": "안정형 전략" }
```

#### 처리

1. JWT에서 로그인 사용자 식별
2. Portfolio 조회
3. 로그인 사용자의 Portfolio인지 확인
4. 전략명 저장
5. `is_saved = false → true`
6. `saved_at` 갱신

#### Response `200 OK`

```json
{ "portfolioId": 1, "title": "안정형 전략", "isSaved": true, "savedAt": "2026-09-04T15:30:00+09:00" }
```

#### Error

#### `404 Not Found`

```json
{ "status": 404, "code": "PORTFOLIO_NOT_FOUND", "message": "포트폴리오를 찾을 수 없습니다." }
```

#### `403 Forbidden`

```json
{ "status": 403, "code": "PORTFOLIO_ACCESS_DENIED", "message": "해당 포트폴리오에 접근할 수 없습니다." }
```

#### `409 Conflict`

```json
{ "status": 409, "code": "PORTFOLIO_ALREADY_SAVED", "message": "이미 저장된 포트폴리오입니다." }
```

#### 비고

- 전략명은 저장 시 필수이다.
- 동일 사용자의 전략명 중복을 허용한다.
- 실제 식별은 `portfolioId`를 사용한다.
- 새로운 Portfolio / Result를 생성하지 않는다.

---

### 7.4 일별 자산곡선 조회

#### 기본 정보

| 항목 | 값 |
| --- | --- |
| Method | `GET` |
| Endpoint | `/api/result/graph?portfolioId={portfolioId}` |
| 인증 | 필요 |
| 설명 | 해당 백테스트 실행의 날짜별 Portfolio 전체 평가금액을 조회한다. PAGE-09 자산곡선 그래프에 사용한다. |

#### Query Parameter

| 이름 | Type | 필수 | 설명 |
| --- | --- | --- | --- |
| `portfolioId` | Long | O | 그래프를 조회할 Portfolio ID |

#### Request Example

```
GET /api/result/graph?portfolioId=1
Authorization: Bearer {accessToken}
```

#### 처리

1. JWT에서 로그인 사용자를 식별한다.
2. Portfolio 존재 여부와 소유권을 확인한다.
3. 연결된 Result와 해당 실행의 일별 평가금액을 조회한다.
4. 실제 계산 기간·통화·날짜 오름차순의 평가금액을 반환한다.

#### Response `200 OK`

아래는 중간 날짜를 생략한 **축약 예시**이다. 실제 응답은 해당 실행의 모든 일별 평가점을 반환한다.

```json
{
  "portfolioId": 1,
  "resultId": 1,
  "currency": "KRW",
  "actualStartDate": "2020-01-02",
  "actualEndDate": "2024-12-31",
  "points": [
    { "date": "2020-01-02", "value": 10000000 },
    { "date": "2020-01-03", "value": 10024000 },
    { "date": "2020-01-06", "value": 9970000 },
    { "date": "2024-12-31", "value": 13200000 }
  ]
}
```

#### 반환 정보

| 이름 | Type | 설명 |
| --- | --- | --- |
| `portfolioId` | Long | 해당 실행의 Portfolio ID |
| `resultId` | Long | 연결된 Result ID |
| `currency` | String | 기준 통화 `KRW` |
| `actualStartDate` | Date String | 실제 계산 시작일 |
| `actualEndDate` | Date String | 실제 계산 종료일 |
| `points` | Array | 날짜별 전체 평가금액 |
| `points[].date` | Date String | 일별 평가 날짜, `YYYY-MM-DD` |
| `points[].value` | Number | ETF·단일종목·채권·금·현금을 합한 Portfolio 전체 평가금액 |

#### 시계열 규칙

- 해당 실행의 전체 기간을 반환한다. 별도 날짜 필터·페이지네이션·주별 또는 월별 집계 옵션을 두지 않는다.
- 날짜는 오름차순이며 중복되지 않는다.
- 계산 엔진이 실제 평가에 사용한 공통 날짜를 반환한다. 거래 휴일과 가격 결측을 구분한다.
- 첫 날짜·마지막 날짜는 실제 계산 시작일·종료일과 일치한다.
- 마지막 `value`는 같은 반올림 규칙을 적용한 해당 Result의 `finalValue`와 일치한다.
- 그래프·수익률·MDD는 같은 실행 데이터와 계산 정책에서 나온다.
- 소수점·반올림, 첫 평가점의 평가 시점, 비용 반영, 비거래일 처리는 계산 정책과 함께 확정한다. 첫 평가금액이 초기 투자금과 항상 같다는 규칙을 두지 않는다.
- 조회 실패나 결측값을 0원으로 대체하지 않는다. 프론트도 없는 날짜에 0을 삽입하지 않는다.

#### Error

| Status | Code | 조건 |
| --- | --- | --- |
| `400` | `INVALID_REQUEST` | `portfolioId` 누락·형식 오류 |
| `401` | 공통 인증 오류 | JWT 누락·만료·위조 |
| `403` | `PORTFOLIO_ACCESS_DENIED` | 다른 사용자의 Portfolio |
| `404` | `PORTFOLIO_NOT_FOUND` | Portfolio 없음 |
| `404` | `RESULT_NOT_FOUND` | 연결된 Result 없음 |
| `500` | `RESULT_GRAPH_DATA_UNAVAILABLE` | 성공한 결과에 필요한 시계열을 내부 데이터 오류로 제공할 수 없음 |

```json
{ "status": 500, "code": "RESULT_GRAPH_DATA_UNAVAILABLE", "message": "자산곡선 데이터를 불러올 수 없습니다." }
```

성공한 결과의 그래프를 제공할 수 없는 상태를 `200 OK`와 빈 배열로 처리하지 않는다.

#### 비고

- 보관함 저장 여부와 관계없이 본인 Portfolio의 그래프를 조회할 수 있다. 비교용 Portfolio에도 같은 소유권 규칙을 적용한다.
- 조회는 재실행이 아니며 새 Portfolio·Result를 만들지 않는다.
- 재조회에도 해당 실행의 그래프를 재현할 수 있어야 한다. 시계열 보관 또는 실행 당시 데이터·계산 규칙을 고정한 재생성 방식을 데이터 설계에서 정한다.
- 저장 위치는 테이블·파일 등 별도 데이터 설계에서 정한다. 이 API가 특정 저장 기술을 강제하지 않는다.
- 그래프만 계산 대기 중인 비동기 상태는 현재 계약에 포함하지 않는다. 도입하려면 상태·오류·재조회 계약을 함께 개정한다.

---

### 7.5 주요 변동 구간별 경제 이슈 조회 (v6 신설)

#### 기본 정보

| 항목 | 값 |
| --- | --- |
| Method | `GET` |
| Endpoint | `/api/result/issues?portfolioId={portfolioId}` |
| 인증 | 필요 |
| 설명 | 해당 Result의 주요 변동 구간(ResultInterval) 각각에 대해, 사건 기간이 구간과 **하루 이상 겹치는** 게시 경제 이슈를 최대 3건씩 반환한다. 결과 화면의 "이 구간에 있었던 경제 이슈" 영역에 사용한다. |

#### Query Parameter

| 이름 | Type | 필수 | 설명 |
| --- | --- | --- | --- |
| `portfolioId` | Long | O | 이슈를 조회할 Portfolio ID |

#### Request Example

```
GET /api/result/issues?portfolioId=1
Authorization: Bearer {accessToken}
```

#### 처리

1. JWT에서 로그인 사용자를 식별하고 Portfolio 존재·소유권을 확인한다.
2. 연결된 Result와 ResultInterval을 조회한다.
3. Result의 `versions.issueDataVersion`을 읽는다. `null`이면 현재 활성 이슈 버전을 조회해 Result에 **한 번 고정**한다(1.7). 활성 버전이 없으면 4단계를 건너뛴다.
4. 고정된 버전의 게시(`PUBLISHED`) 이슈에서 `issueId`, 사건 시작·종료일, `score`를 읽어 계산 엔진의 `IssueRef`로 변환한다.
5. 고정 데이터셋의 coverage와 각 ResultInterval을 비교해 `COVERED`, `PARTIAL`, `OUT_OF_RANGE`를 계산한다.
6. Result의 `versions.matchingPolicyVersion`에 해당하는 `IssueMatcher` 규칙으로 이슈를 선별한다.
7. 선별된 이슈의 화면용 정보와 출처를 결합해 구간별 최대 3건을 매칭 순서대로 반환한다.

**엔진 연결 경계.** `IssueMatcher`는 백테스트 계산이 끝난 후 사용하는 날짜 매칭 도구다. 뉴스 본문·AI 추출결과·이슈 점수를 `BacktestSpec`이나 수익률 계산에 넘기지 않는다.

#### 매칭 규칙 (계산 엔진 `IssueMatcher`와 동일)

- 겹침 조건: `issue.eventStartDate <= interval.endDate` 그리고 `issue.eventEndDate >= interval.startDate` (달력일 기준, 하루 이상).
- 정렬: **겹침 일수 내림차순 → 이슈 `score` 내림차순 → `issueId` 오름차순**. 같은 조회는 항상 같은 결과다.
- 구간당 최대 `3`건.
- 이 매칭은 **날짜 겹침**이며 인과 판정이 아니다(`matchMode: DATE_OVERLAP`). 화면 문구도 1.5의 규칙을 따른다.

#### Response `200 OK`

```json
{
  "portfolioId": 1,
  "resultId": 1,
  "issueDataVersion": "issues-2026.09.18-1",
  "dataStatus": "AVAILABLE",
  "matchMode": "DATE_OVERLAP",
  "matchingPolicyVersion": "DATE_OVERLAP_V1",
  "maxIssuesPerInterval": 3,
  "coverage": {
    "startDate": "2016-01-01",
    "endDate": "2025-12-31",
    "complete": false,
    "note": "이슈 데이터셋은 기간 내 전체 뉴스를 보장하지 않습니다. 표시되지 않은 사건이 있을 수 있습니다."
  },
  "intervals": [
    {
      "intervalId": 1,
      "types": [ "MDD" ],
      "startDate": "2020-02-19",
      "endDate": "2020-03-23",
      "coverageStatus": "COVERED",
      "issues": [
        {
          "rank": 1,
          "overlapDays": 13,
          "issueId": 202003110001,
          "title": "WHO, 코로나19 팬데믹 선언",
          "eventType": "ECONOMIC_EPISODE",
          "eventStartDate": "2020-03-11",
          "eventEndDate": "2020-03-31",
          "eventScope": "MULTI_DAY",
          "confirmedFacts": [
            "세계보건기구가 3월 11일 코로나19를 팬데믹으로 선언했다.",
            "선언 직후 주요국 주가지수가 급락했다고 보도됐다."
          ],
          "macroVariables": [ "RISK_OFF", "SUPPLY_CHAIN" ],
          "affectedIndustries": [ "항공", "여행" ],
          "relatedAssets": [ "STOCK", "GOLD", "BOND" ],
          "possibleImpactPaths": [
            { "type": "STOCK", "text": "공급망 변화는 생산과 비용을 통해 주식에 영향을 줄 수 있습니다." },
            { "type": "GOLD", "text": "공급망 불확실성은 안전자산 수요를 통해 금에 영향을 줄 수 있습니다." }
          ],
          "uncertainties": [ "봉쇄 조치의 범위와 기간은 기사 시점에 확정되지 않았다." ],
          "sources": [
            {
              "sourceId": "SRC-3f9a1c2b7d8e4a5b6c7d",
              "publisher": "reuters.com",
              "title": "WHO declares coronavirus outbreak a pandemic",
              "url": "https://www.reuters.com/...",
              "publishedAt": "2020-03-11T17:42:00Z"
            }
          ],
          "verification": {
            "extractorVersion": "v2.8",
            "semanticReviewPassed": true
          }
        }
      ]
    },
    {
      "intervalId": 2,
      "types": [ "UP20" ],
      "startDate": "2020-11-02",
      "endDate": "2020-11-30",
      "coverageStatus": "COVERED",
      "issues": []
    }
  ]
}
```

활성 이슈 버전이 없어 매칭을 수행할 수 없으면 오류가 아니라 다음을 반환한다. 프론트는 이슈 영역을 "준비 중"으로 표시한다.

```json
{
  "portfolioId": 1,
  "resultId": 1,
  "issueDataVersion": null,
  "dataStatus": "NOT_AVAILABLE",
  "matchMode": "DATE_OVERLAP",
  "matchingPolicyVersion": "DATE_OVERLAP_V1",
  "maxIssuesPerInterval": 3,
  "coverage": { "startDate": null, "endDate": null, "complete": false, "note": "경제 이슈 데이터가 아직 준비되지 않았습니다." },
  "intervals": [
    { "intervalId": 1, "types": [ "MDD" ], "startDate": "2020-02-19", "endDate": "2020-03-23", "coverageStatus": null, "issues": [] }
  ]
}
```

#### 반환 정보

| 이름 | Type | 설명 |
| --- | --- | --- |
| `issueDataVersion` | String / null | 이 Result에 고정된 이슈 데이터셋 버전 |
| `dataStatus` | String | `AVAILABLE` 또는 `NOT_AVAILABLE` |
| `matchMode` | String | 현재 `DATE_OVERLAP`. 향후 귀인 정책은 `ATTRIBUTION`을 사용 |
| `matchingPolicyVersion` | String | Result에 고정된 매칭 정책. 현재 `DATE_OVERLAP_V1`; 별도 `rankingPolicyVersion`은 두지 않음 |
| `maxIssuesPerInterval` | Integer | 구간당 최대 이슈 수, 현재 `3` |
| `coverage.startDate` / `coverage.endDate` | Date String / null | 고정 데이터셋의 coverage. `NOT_AVAILABLE`이면 `null` |
| `coverage.complete` | Boolean | 현재 생성기에서는 항상 `false` |
| `coverage.note` | String | 사용자에게 표시할 완전성 안내 문구 |
| `intervals[]` | Array | 7.1의 ResultInterval과 같은 `intervalId`·`types`·기간. 겹치는 이슈가 없으면 `issues: []` |
| `intervals[].coverageStatus` | String / null | `COVERED`, `PARTIAL`, `OUT_OF_RANGE`. `NOT_AVAILABLE`이면 `null` |
| `issues[].rank` | Integer | 구간 내 매칭 순위, 1부터 |
| `issues[].overlapDays` | Integer | 구간과 사건 기간의 겹침 달력일 수 |
| `issues[].issueId` | Long | 이슈 식별자. 버전이 바뀌어도 같은 사건은 같은 ID를 유지한다 |
| `issues[].title` | String | 한국어 제목 |
| `issues[].eventType` | String | 사건 유형. 9.2의 목록 |
| `issues[].eventStartDate` / `eventEndDate` | Date String | 사건 기간. 종료일이 원문에 없으면 시작일과 같다 |
| `issues[].eventScope` | String | `DAILY` / `MULTI_DAY` / `STRUCTURAL` |
| `issues[].confirmedFacts[]` | String | 원문 근거가 검증된 한국어 사실 문장. **원문 인용문은 제공하지 않는다** |
| `issues[].macroVariables[]` | String | 경제 채널. 9.2의 목록 |
| `issues[].affectedIndustries[]` | String | 영향 산업. 비어 있을 수 있다 |
| `issues[].relatedAssets[]` | String | `STOCK / BOND / GOLD / CASH`. **방향(상승·하락)은 제공하지 않는다** |
| `issues[].possibleImpactPaths[]` | Array | 자산별 영향 가능 경로 문장. 결정 규칙으로 생성되며 예측이 아니다 |
| `issues[].uncertainties[]` | String | 기사 시점의 불확실성 |
| `issues[].sources[]` | Array | 공개 출처. `publishedAt`은 원문 메타데이터에서 검증된 시각 |
| `issues[].verification` | Object | 추출기 버전과 의미 검수 통과 여부 |

#### Error

| Status | Code | 조건 |
| --- | --- | --- |
| `400` | `INVALID_REQUEST` | `portfolioId` 누락·형식 오류 |
| `401` | 공통 인증 오류 | JWT 누락·만료·위조 |
| `403` | `PORTFOLIO_ACCESS_DENIED` | 다른 사용자의 Portfolio |
| `404` | `PORTFOLIO_NOT_FOUND` | Portfolio 없음 |
| `404` | `RESULT_NOT_FOUND` | 연결된 Result 없음 |

이슈 데이터셋 부재는 오류가 아니라 `dataStatus: NOT_AVAILABLE`이다. Result에 고정된 버전의 데이터가 DB에서 사라진 경우(반입 이력 손상)만 공통 `500`으로 처리한다.

#### 프론트 연동 규칙

- 결과 화면 진입 시 `/api/result/load` 이후 한 번 호출한다. 구간 탭 이동마다 재호출하지 않는다.
- `coverageStatus=COVERED` 또는 `PARTIAL`이면서 `issues: []`인 구간은 "겹치는 경제 이슈가 없습니다"로 표시하고 오류로 처리하지 않는다.
- `coverageStatus=OUT_OF_RANGE`이면 "뉴스 제공 범위 밖"으로 표시한다.
- `dataStatus: NOT_AVAILABLE`이면 이슈 영역 전체를 "준비 중"으로 표시한다.
- 이슈 카드 제목은 `title`, 본문은 `confirmedFacts`, 하단에 `possibleImpactPaths`와 `sources[].url` 링크를 표시한다. `coverage.note`는 영역 하단에 항상 표시한다.
- 상세 화면이 필요하면 `GET /api/issues/{issueId}?issueDataVersion=` 을 이 응답의 `issueDataVersion`으로 호출한다.

#### 비고

- 응답의 이슈 필드는 데이터 서버가 만든 전달 파일(`issues.json`)의 공개 필드와 같다. 기사 본문·인용문·모델 원문·내부 경로는 전달 파일에도 없고 API에도 없다.
- `relatedAssets`·`possibleImpactPaths`는 표시용이며 매칭 조건이 아니다. 매칭은 날짜와 `score`만 사용한다.
- `score`(게시 점수)는 정렬에만 쓰고 응답에 노출하지 않는다.
- 비교용 Portfolio에도 같은 규칙으로 호출할 수 있다.

---

## 8. Archive

### 8.1 저장 전략 목록 조회

#### 기본 정보

| 항목 | 값 |
| --- | --- |
| Method | `GET` |
| Endpoint | `/api/archive/list` |
| 인증 | 필요 |
| 설명 | 로그인 사용자의 보관함 전략 목록을 조회한다. |

#### 처리

1. JWT에서 로그인 사용자 식별
2. 로그인 사용자의 Portfolio 중 `is_saved = true` 조회
3. 비교용 Portfolio 제외
4. 연결된 Result의 요약 정보 함께 조회
5. `saved_at` 역순 정렬

#### Response `200 OK`

```json
{
  "portfolios": [
    {
      "portfolioId": 1,
      "title": "안정형 전략",
      "startDate": "2020-01-01",
      "endDate": "2025-01-01",
      "totalAmount": 10000000,
      "assetRatios": [
        { "type": "STOCK", "ratio": 0.4 }, { "type": "BOND", "ratio": 0.3 }, { "type": "GOLD", "ratio": 0.2 }, { "type": "CASH", "ratio": 0.1 }
      ],
      "returnRate": 0.32,
      "maxDrawdown": -0.186
    }
  ]
}
```

#### 반환 정보

- `portfolioId`
- 전략명
- 분석 시작일 / 종료일
- 초기 투자금
- 주식 / 채권 / 금 / 현금 비중
- 누적 수익률
- 최대 낙폭(MDD)

#### 비고

- `is_saved = false`인 Portfolio는 노출하지 않는다.
- 선택 ETF / 단일종목 요약은 목록 반환값에서 제외한다.
- 검색 / 필터는 MVP 이후 확장한다.

---

### 8.2 저장 전략 불러오기

#### 기본 정보

| 항목 | 값 |
| --- | --- |
| Method | `GET` |
| Endpoint | `/api/archive/load?portfolioId={portfolioId}` |
| 인증 | 필요 |
| 설명 | 저장 전략의 Portfolio 설정값을 리허설 설정 화면의 초기값으로 조회한다. |

#### Query Parameter

| 이름 | Type | 필수 | 설명 |
| --- | --- | --- | --- |
| `portfolioId` | Long | O | 불러올 저장 Portfolio ID |

#### 처리

1. JWT에서 로그인 사용자 식별
2. Portfolio 조회
3. 사용자 소유 여부 확인
4. `is_saved = true` 여부 확인
5. 리허설 입력에 필요한 Portfolio 설정값 반환

#### Response `200 OK`

```json
{
  "portfolioId": 1,
  "title": "안정형 전략",
  "totalAmount": 10000000,
  "startDate": "2020-01-01",
  "endDate": "2025-01-01",
  "assets": [
    { "type": "ETF", "code": "069500", "name": "KODEX 200", "amount": 2000000 },
    { "type": "STOCK", "code": "005930", "name": "삼성전자", "amount": 2000000 },
    { "type": "BOND", "amount": 3000000 },
    { "type": "GOLD", "amount": 2000000 },
    { "type": "CASH", "amount": 1000000 }
  ]
}
```

#### Error

#### `404 Not Found`

```json
{ "status": 404, "code": "PORTFOLIO_NOT_FOUND", "message": "포트폴리오를 찾을 수 없습니다." }
```

#### `403 Forbidden`

```json
{ "status": 403, "code": "PORTFOLIO_ACCESS_DENIED", "message": "해당 포트폴리오에 접근할 수 없습니다." }
```

#### `409 Conflict`

```json
{ "status": 409, "code": "PORTFOLIO_NOT_SAVED", "message": "보관함에 저장된 포트폴리오가 아닙니다." }
```

#### 비고

- Result / ResultInterval은 반환하지 않는다.
- 반환된 설정값은 사용자가 모두 수정할 수 있다.
- 해당 값으로 다시 리허설을 실행하면 새로운 Portfolio + Result가 생성된다.
- ETF·STOCK 항목에는 `code`, `name`, `amount`를 반환한다. 프론트는 재실행 시 각 유형의 `code`와 `amount`를 `etf`·`stocks` 배열에 담는다.
- 채권·금·현금 항목의 `amount`는 각각 `bondAmount`, `goldAmount`, `cashAmount`에 담는다.
- 불러온 설정을 수정·재실행할 때는 현재 요청 기간의 종목·데이터 유효성을 다시 검증한다.

---

### 8.3 저장 전략 상세 조회

#### 기본 정보

| 항목 | 값 |
| --- | --- |
| Method | `GET` |
| Endpoint | `/api/archive/detail?portfolioId={portfolioId}` |
| 인증 | 필요 |
| 설명 | 저장된 Portfolio의 설정과 연결된 Result / ResultInterval을 함께 조회한다. |

#### Query Parameter

| 이름 | Type | 필수 | 설명 |
| --- | --- | --- | --- |
| `portfolioId` | Long | O | 상세 조회할 저장 Portfolio ID |

#### 처리

1. JWT에서 로그인 사용자 식별
2. Portfolio 조회
3. 사용자 소유 여부 확인
4. `is_saved = true` 여부 확인
5. Portfolio 설정 조회
6. 연결된 Result 조회
7. 연결된 ResultInterval 조회

#### Response `200 OK`

```json
{
  "portfolio": {
    "portfolioId": 1,
    "title": "안정형 전략",
    "totalAmount": 10000000,
    "startDate": "2020-01-01",
    "endDate": "2025-01-01",
    "assets": [
      { "type": "ETF", "code": "069500", "name": "KODEX 200", "amount": 2000000 },
      { "type": "STOCK", "code": "005930", "name": "삼성전자", "amount": 2000000 },
      { "type": "BOND", "amount": 3000000 },
      { "type": "GOLD", "amount": 2000000 },
      { "type": "CASH", "amount": 1000000 }
    ]
  },
  "result": {
    "resultId": 1,
    "actualStartDate": "2020-01-02",
    "actualEndDate": "2024-12-31",
    "finalValue": 13200000,
    "returnRate": 0.32,
    "maxDrawdown": -0.186,
    "endAssetRatios": [
      { "type": "STOCK", "ratio": 0.46 }, { "type": "BOND", "ratio": 0.27 }, { "type": "GOLD", "ratio": 0.18 }, { "type": "CASH", "ratio": 0.09 }
    ],
    "versions": {
      "financialDataVersion": "fin-2026.09.15-1",
      "calculationPolicyVersion": "calc-policy-v1.1",
      "issueDataVersion": "issues-2026.09.18-1",
      "matchingPolicyVersion": "DATE_OVERLAP_V1"
    }
  },
  "intervals": [
    {
      "intervalId": 1,
      "types": [ "MDD" ],
      "startDate": "2020-02-19",
      "endDate": "2020-03-23",
      "returnRate": -0.186,
      "assets": [
        { "type": "STOCK", "ratio": 0.5, "returnRate": -0.356, "contribution": -0.178 },
        { "type": "BOND", "ratio": 0.3, "returnRate": -0.02, "contribution": -0.006 },
        { "type": "GOLD", "ratio": 0.1, "returnRate": -0.018, "contribution": -0.002 },
        { "type": "CASH", "ratio": 0.1, "returnRate": 0, "contribution": 0 }
      ]
    }
  ]
}
```

#### Error

#### `404 Not Found`

```json
{ "status": 404, "code": "PORTFOLIO_NOT_FOUND", "message": "포트폴리오를 찾을 수 없습니다." }
```

#### `403 Forbidden`

```json
{ "status": 403, "code": "PORTFOLIO_ACCESS_DENIED", "message": "해당 포트폴리오에 접근할 수 없습니다." }
```

#### `409 Conflict`

```json
{ "status": 409, "code": "PORTFOLIO_NOT_SAVED", "message": "보관함에 저장된 포트폴리오가 아닙니다." }
```

#### 비고

- Portfolio + Result + ResultInterval을 함께 반환한다.
- 같은 조건 비교는 `/api/result/comparison`을, 경제 이슈는 `/api/result/issues`를 별도 호출한다.
- ETF·STOCK 항목에는 실행 당시의 `code`, `name`, `amount`를 반환한다.
- 일별 그래프는 `GET /api/result/graph?portfolioId={portfolioId}`로 별도 조회한다.
- 연결된 Result가 없으면 1.6의 `404 RESULT_NOT_FOUND`를 적용한다.

---

### 8.4 보관함 전략 삭제

#### 기본 정보

| 항목 | 값 |
| --- | --- |
| Method | `PUT` |
| Endpoint | `/api/archive/delete?portfolioId={portfolioId}` |
| 인증 | 필요 |
| 설명 | 저장된 Portfolio를 실제 삭제하지 않고 보관함 노출 상태만 해제한다. |

#### Query Parameter

| 이름 | Type | 필수 | 설명 |
| --- | --- | --- | --- |
| `portfolioId` | Long | O | 보관함에서 제외할 Portfolio ID |

#### 처리

1. JWT에서 로그인 사용자 식별
2. Portfolio 조회
3. 사용자 소유 여부 확인
4. `is_saved = true`인지 확인
5. `is_saved = true → false`
6. Portfolio / Result / ResultInterval row는 삭제하지 않음

#### Response `200 OK`

```json
{ "portfolioId": 1, "isSaved": false }
```

#### Error

#### `404 Not Found`

```json
{ "status": 404, "code": "PORTFOLIO_NOT_FOUND", "message": "포트폴리오를 찾을 수 없습니다." }
```

#### `403 Forbidden`

```json
{ "status": 403, "code": "PORTFOLIO_ACCESS_DENIED", "message": "해당 포트폴리오에 접근할 수 없습니다." }
```

#### `409 Conflict`

```json
{ "status": 409, "code": "PORTFOLIO_NOT_SAVED", "message": "이미 보관함에서 제외된 포트폴리오입니다." }
```

#### 비고

- 실제 row 삭제가 아닌 soft delete 방식이다.
- `is_saved`는 DB 저장 여부가 아니라 보관함 노출 여부를 의미한다.

---

## 9. Issue (v6 신설)

### 9.1 개념

경제 이슈는 데이터 서버가 GDELT에서 수집·검증해 만든 **사건 카탈로그**다. 서비스는 이를 두 방식으로 쓴다.

| 방식 | 의미 | 현재 상태 |
| --- | --- | --- |
| `period_issue_match` | 백테스트 구간과 사건 기간의 **날짜 겹침** 매칭. 7.5 | MVP 제공 |
| `period_attribution` | 시황 기사 지목·시간 정합성·시장 데이터를 결합한 **설명 후보 순위** | 발표 이후. 계약 미확정 |

날짜 겹침은 "그 구간에 있었던 일"을 보여주는 것이고, 무엇이 변동을 만들었는지에 대한 판정이 아니다. 화면 문구는 1.5를 따른다.

### 9.2 코드 목록

#### `eventType`

| 값 | 의미 |
| --- | --- |
| `MONETARY_POLICY` | 중앙은행 기준금리·지급준비율·QE/QT 결정 |
| `FINANCIAL_MARKET_ACTION` | 외환시장 개입, 국채 발행 계획 등 금융시장 공식 행위 |
| `MARKET_REGULATION` | 거래정지·서킷브레이커·공매도 금지 등 |
| `FISCAL_POLICY` | 확정·공포된 예산·추경·세제 |
| `TRADE_POLICY` | 관세 부과·유예·인하, 무역협정, 수출입 규제 |
| `CORPORATE_GOVERNANCE` | 상법·자본시장 제도의 확정 조치 |
| `MACRO_RELEASE` | 공식 거시지표 발표 |
| `MARKET_STRESS` | 시장 스트레스 게이트를 충족한 급변 |
| `MARKET_CATALYST` | 공개 정보 변화가 가격·수급 변동 원인으로 원문에 명시된 사건 |
| `ECONOMIC_EPISODE` | 공급망·에너지·금융불안 등 진행 사건 |

#### `macroVariables` (경제 채널)

`FISCAL_POLICY`, `INTEREST_RATE`, `INFLATION`, `FX`, `TRADE`, `SUPPLY_CHAIN`, `ENERGY`, `RISK_OFF`, `CREDIT_RISK`, `HEALTH_ACTIVITY`, `EMPLOYMENT`, `FINANCIAL_STABILITY`, `INDUSTRIAL_PRODUCTION`, `RISK_APPETITE`, `CORPORATE_GOVERNANCE`

데이터 서버가 사용하는 다음 경제 채널을 v7 공식 코드 목록에 추가한다.

| 코드 | 의미 |
| --- | --- |
| `EMPLOYMENT` | 고용·실업·취업자 관련 공식 지표와 변화 |
| `FINANCIAL_STABILITY` | 금융기관 건전성·유동성·금융 시스템 안정 |
| `INDUSTRIAL_PRODUCTION` | 산업생산·제조업 활동 변화 |
| `RISK_APPETITE` | 시장의 위험자산 선호 또는 회피 심리 변화 |
| `CORPORATE_GOVERNANCE` | 기업 지배구조·주주권·이사 책임 관련 경로 |

`RISK_APPETITE`와 `RISK_OFF`, `FINANCIAL_STABILITY`와 `CREDIT_RISK`는 서로 의미가 다른 코드이므로 자동 치환하지 않는다.

#### `relatedAssets`

`STOCK`, `BOND`, `GOLD`, `CASH` (반입 시 `EQUITY → STOCK` 변환, 1.4)

#### `eventScope`

`DAILY`, `MULTI_DAY`, `STRUCTURAL`

코드 목록은 데이터 서버의 프롬프트·정책 버전에 따라 늘어날 수 있다. 프론트는 모르는 값을 오류로 처리하지 않고 코드 문자열을 그대로 보이거나 "기타"로 표시한다.

### 9.3 경제 이슈 상세 조회

#### 기본 정보

| 항목 | 값 |
| --- | --- |
| Method | `GET` |
| Endpoint | `/api/issues/{issueId}?issueDataVersion={version}` |
| 인증 | 필요 |
| 설명 | 이슈 한 건의 전체 공개 필드를 조회한다. 결과 화면의 이슈 카드에서 상세로 진입할 때 사용한다. |

#### Path / Query Parameter

| 이름 | Type | 필수 | 설명 |
| --- | --- | --- | --- |
| `issueId` | Long | O | 이슈 식별자 |
| `issueDataVersion` | String | X | 조회할 데이터셋 버전. 생략하면 현재 활성 버전. 결과 화면에서 진입할 때는 7.5 응답의 버전을 반드시 전달한다 |

#### Response `200 OK`

7.5의 `issues[]` 항목과 같은 필드에 `issueDataVersion`을 더한 객체다. `rank`, `overlapDays`는 구간 문맥이므로 포함하지 않는다.

```json
{
  "issueDataVersion": "issues-2026.09.18-1",
  "issueId": 202003110001,
  "title": "WHO, 코로나19 팬데믹 선언",
  "eventType": "ECONOMIC_EPISODE",
  "eventStartDate": "2020-03-11",
  "eventEndDate": "2020-03-31",
  "eventScope": "MULTI_DAY",
  "confirmedFacts": [ "..." ],
  "macroVariables": [ "RISK_OFF", "SUPPLY_CHAIN" ],
  "affectedIndustries": [ "항공", "여행" ],
  "relatedAssets": [ "STOCK", "GOLD", "BOND" ],
  "possibleImpactPaths": [ { "type": "STOCK", "text": "..." } ],
  "uncertainties": [ "..." ],
  "sources": [ { "sourceId": "SRC-...", "publisher": "reuters.com", "title": "...", "url": "https://...", "publishedAt": "2020-03-11T17:42:00Z" } ],
  "verification": { "extractorVersion": "v2.8", "semanticReviewPassed": true }
}
```

#### Error

| Status | Code | 조건 |
| --- | --- | --- |
| `400` | `INVALID_REQUEST` | `issueId` 형식 오류 |
| `401` | 공통 인증 오류 | JWT 누락·만료·위조 |
| `404` | `ISSUE_NOT_FOUND` | 해당 버전에 이슈가 없음 |
| `404` | `ISSUE_DATA_VERSION_NOT_FOUND` | 지정한 버전이 반입 이력에 없음 |

```json
{ "status": 404, "code": "ISSUE_NOT_FOUND", "message": "경제 이슈를 찾을 수 없습니다." }
```

#### 비고

- 이슈는 사용자 소유 리소스가 아니므로 `403`은 없다. 인증만 요구한다.
- 게시(`PUBLISHED`) 상태가 아닌 이슈는 `404`로 처리한다.

### 9.4 검색·목록 API

이슈 전체 목록·키워드 검색·기간 검색 API는 MVP 범위에 두지 않는다. 결과 화면의 구간 매칭(7.5)과 상세(9.3)만 제공한다.

### 9.5 이슈 데이터 반입·활성화 계약 (Spring 내부, HTTP API 아님)

Frontend와 무관하지만 7.5·9.3의 `issueDataVersion` 의미를 정하므로 여기에 둔다. 상세는 `AI/docs/HANDOFF_CONTRACT.md`이며, 기계 검증 정본은 `manifest-schema-v2.json`과 `issue-payload-schema-v2.json`이다.

**수신 정본 경계.** Spring 반입기는 `classet-handoff.v2` manifest가 가리키는 `classet-issue-payload.v2` `issues.json`만 소비한다. `classet_news.publisher.publish_snapshot()`의 내부 공개 스냅샷과 `classet_news.query.build_issue_response()`는 로컬 검증·데모용 구계약이며 Spring 반입 형식이나 API 7.5 구현 정본으로 사용하지 않는다.

| 구버전 Python 경로 | 현재 handoff v2·API 7.5 | 직접 연결할 수 없는 이유 |
| --- | --- | --- |
| 공개 스냅샷에 `score`가 없음 | `score`를 매칭 정렬에 필수 사용 | 같은 겹침 일수의 순서를 계약대로 결정할 수 없음 |
| `verification.status` 사용 | `verification.publicationStatus`와 추출기·의미 검수 필드 사용 | handoff v2 이슈를 게시 이슈로 인식하지 못할 수 있음 |
| 단일 `interval` 응답 | Result의 모든 `intervals[]` 응답 | 응답 모양과 호출 단위가 다름 |
| 정렬이 겹침 일수 → 사건 시작일 → ID | 겹침 일수 → `score` → ID | 동일 데이터도 서로 다른 TOP 3를 반환할 수 있음 |
| `EQUITY`·다중 자산 impact path를 그대로 반환 | `STOCK`으로 변환하고 자산별 `{type,text}`로 펼침 | Frontend API 표현 계약과 다름 |

**전달 단위.** 데이터 서버가 `<issueDataVersion>/` 아래 `manifest.json`, `manifest.sha256`, `issues.json` 세 파일을 만든다. `manifest`에는 종류(`ECONOMIC_ISSUES`), 버전, 생성시각, 대상 날짜 범위, 건수, 파일 크기·SHA-256, 출처, 생산 정책 버전(추출기·프롬프트·규칙 버전)이 있다.

**반입 절차(Spring importer).**

1. 인증된 위치에서 묶음을 받아 스키마·체크섬·참조를 검사한다. `synthetic: true`인 묶음은 운영 반입을 거절한다.
2. `(datasetKind, datasetVersion)` 고유 제약과 checksum으로 반입 이력을 확인한다. 같은 버전·같은 바이트는 성공한 재시도로 처리하고, 같은 버전·다른 바이트는 `IMMUTABLE_VERSION_CONFLICT`로 거절한다.
3. 한 트랜잭션에서 이슈와 출처를 적재하고 건수·참조를 확인한다. 실패하면 전체 롤백한다.
4. 적재가 끝난 버전만 명시적 활성화 작업으로 **활성화**한다. 활성 전환은 동시에 하나만 실행되도록 잠금을 사용하고, 기존 `ACTIVE`를 `SUPERSEDED`로 바꾸는 작업과 신규 버전을 `ACTIVE`로 바꾸는 작업을 한 트랜잭션에서 수행한다. 이전 버전의 행은 삭제하지 않는다 — 과거 Result가 그 버전을 고정하고 있기 때문이다(1.7).
5. 실패 이력·원인 코드·재시도 기록을 별도로 남긴다.

**API에 미치는 영향.**

- 활성 버전이 없으면 7.5는 `dataStatus: NOT_AVAILABLE`.
- Result에 고정된 버전은 새 버전 활성화 후에도 바뀌지 않는다. 사용자가 같은 설정으로 **다시 실행**하면 새 Result가 새 활성 버전을 고정한다.
- `EQUITY → STOCK` 변환은 반입 시 수행한다.
- 전달 파일의 `confirmedFacts[].{text,sourceIds}`는 DB에 그대로 보존하고 API에는 `text`만 반환한다.
- 전달 파일의 `possibleImpactPaths[].relatedAssets[]`는 원래 경로 순서를 유지하면서 자산별 `{type,text}`로 펼친다.
- `score`와 `sources[].sourceType`은 DB에 보존하되 각각 정렬·감사용으로만 사용하고 API 응답에서는 제외한다.
- `verification` 중 `extractorVersion`, `semanticReviewPassed`만 API에 반환한다.
- 이슈 식별자 `issueId`는 데이터 서버가 발급한 값을 그대로 보존한다. 서비스가 재발급하지 않는다.
- 목표 ERD는 `issue_dataset_version`, `issue_import_attempt`, `economic_issue`, `economic_issue_source`를 사용한다. 표시용 배열은 JSONB로 보존하고 공개 출처는 별도 테이블로 정규화한다. 실제 Flyway 번호와 기존 데이터 backfill 순서는 구현 시 정한다.

### 9.6 백테스트 엔진·이슈 카탈로그 연결 계약

두 시스템의 결합 지점은 계산 입력이 아니라 `Result`, `ResultInterval`, `issue_dataset_version`이다.

1. 백테스트 엔진은 금융 시계열만으로 Result와 ResultInterval을 계산한다.
2. Spring은 Result를 저장할 때 그 실행에서 한 번 읽은 활성 이슈 버전을 원본·비교 Result에 같이 고정한다. 활성 버전이 없으면 `null`로 저장한다.
3. `GET /api/result/issues`는 이 고정 버전의 게시 이슈를 `IssueRef`로 변환한 뒤 저장된 ResultInterval과 `IssueMatcher`로 매칭한다. Result가 버전을 갖지 않은 경우에만 최초 조회 트랜잭션에서 현재 활성 버전을 조건부 갱신으로 한 번 고정한다.
4. 구간과 이슈의 연결은 고정 버전과 날짜로 다시 계산할 수 있으므로 MVP에서 별도 연결 테이블에 저장하지 않는다.

이 기능은 `DATE_OVERLAP`, 즉 “같은 기간에 있었던 일”을 보여주는 사후 설명이다. 뉴스를 매매 신호나 전략 선택 입력으로 사용하는 기능은 MVP 범위가 아니며, 향후 도입하려면 의사결정 시점에 실제로 알 수 있었던 뉴스만 쓰는 `as-of` 계약을 별도로 확정해야 한다.

---

## 10. 추후 확정 대상

### 10.1 명세 추가 예정 API

다음 API는 상세 데이터 구조 또는 JSON 문서 확정 후 추가한다. 명세 추가 예정은 MVP 기능 제외를 의미하지 않는다.

- Learning
    - 기록 조회
    - 진행률 저장
    - 상세 조회
    - 정답 처리
    - Chapter 2·3 실행 연결 및 학습 완료·수료 처리
- Result
    - 최근 미저장 실행 결과 조회 (`GET /api/result/recent` 후보). `POST /backtest`가 504로 끊긴 뒤 서버에 생성된 결과를 프론트가 찾기 위한 경로. 또는 `Idempotency-Key` 헤더로 중복 생성을 막는 방식과 택일
- Issue
    - 구간 설명 후보 순위(`period_attribution`): `attributionMode`(`SINGLE_DOMINANT` / `MULTIPLE_PLAUSIBLE` / `UNEXPLAINED`), `attributionScore`, 근거 신호. 백엔드 시장 맥락 계약(구간 수익률·자산별 수익률·콜금리 변화) 확정 후
    - 이슈 목록·검색

경제 이슈 구간 매칭과 상세는 **7.5·9.3에 반영했으며 추가 예정 목록에서 제외한다.**

### 10.2 데이터·계산·상태 정책

| 항목 | 남은 확정 내용 |
| --- | --- |
| 지원 자산 | ETF·단일종목 지원 목록과 데이터 지원 범위, 복수 종목 입력의 허용 개수·중복 입력 처리 |
| 요청 검증 | 지원 기간은 `2015-03-01~2026-07-31`로 확정. 투자금 제한과 최소 분석 기간의 구체 수치는 기획 정책과 대조해 명시 |
| 실제 계산 기간 | 휴장일 처리, 공통 평가 날짜, 실제 시작일·종료일 산출 방식 |
| 데이터 완전성 | 상장·거래정지·상장폐지·가격 결측을 판정하는 데이터 필드와 실행 차단 기준 |
| 채권·금·현금 | 채권 KTB 지수·금 KRX 금현물·현금 **한국은행 익일물 콜금리**(팀 합의, 백엔드 백필의 CD91은 콜금리로 교체 예정) |
| 비용·통화·정밀도 | 비용·세금·환율·현금 이자, 금 기준 통화, 금액 소수점·반올림·첫 평가점 처리. **배당·분배금은 MVP 제외** |
| 시계열 제공 | 저장 위치 또는 동일 실행을 재현하는 방식, 계산 엔진과 조회 API 사이의 데이터 전달 구조 |
| 실행 실패 | 계산 중 오류·시간 초과 시 생성 중 데이터의 처리 및 재시도 규칙. **nginx `proxy_read_timeout` 값을 최대 기간·비교 Portfolio 포함 실측 계산 시간 기준으로 확정**하고, 초과 시 동기 계약 유지 여부 결정 |
| 비교 전략 | 비교 계산 생성 시점·탐색 단위, `SAVED` 전략의 자식 Portfolio 연결·보관 방식 |
| 학습 연결 | 시나리오·선택 이유·학습 시도와 Portfolio의 연결, 진도·수료 상태 변경 계약 |
| 이슈 DB 적용 | 확정 ERD를 기존 DB에 적용할 Flyway 번호·backfill 순서와 활성화 전환 transaction 구현 |
| 이슈 게시 점수 | `score`의 산출 규칙(데이터 서버 정책 버전에 종속). API는 정렬에만 사용 |

ETF·단일종목의 `code` 식별 방식, 채권·금·현금의 금액 입력 방식, 자산군 표기 `STOCK`, 이슈 매칭 규칙(날짜 겹침·최대 3건·정렬)은 확정 사항이며 위 미정 목록에 포함하지 않는다.

### 10.3 구현 일정

요청·응답 구조의 합의와 실제 API 제공일은 구분한다. 프론트는 이 문서의 JSON 구조로 목업을 구성할 수 있다.

이슈 API의 실제 제공은 (1) 데이터 서버의 첫 전달 묶음 생성, (2) Spring 반입기·Flyway, (3) 7.5·9.3 구현 세 가지가 모두 끝나야 한다. 2026-09-19 기능 동결 전 완료 여부는 9월 12일 팀 결정 게이트에서 확정하며, 미완료 시 프론트는 `dataStatus: NOT_AVAILABLE` 응답 기준으로 "준비 중" 화면을 유지한다.

---

## 11. 변경 이력

### 11-1 v2 대비 변경 이력 (v3)

| 구분 | 반영 내용 |
| --- | --- |
| 종목 식별 | ETF·단일종목 식별자를 문자열 `code`로 통일. 실행·결과·비교·보관함 예시에 적용 |
| 자산 입력 | `etf`, `stocks` 배열 및 `bondAmount`, `goldAmount`, `cashAmount` 입력 구조 유지 |
| 종목 조회 | 필수 `startDate`, 시작일 기준 선택 가능 목록, 빈 목록·오류·날짜 변경 후 재검증 규칙 추가 |
| 결과 복원 | `/result/load`에 `portfolioId`·`portfolio` 추가. 백테스트 실행 응답과 같은 구조로 통합 |
| 종목 표시 | 결과·비교·보관함의 ETF·STOCK 항목에 `code`와 실행 당시 `name` 반환 |
| 그래프 | `GET /api/result/graph`와 전체 평가금액 시계열·소유권·오류 규칙 추가 |
| 공통 규칙 | 날짜·비율·금액 의미, Result 누락·입력 오류, 미저장 결과 재조회 규칙 명시 |
| 예시 정합성 | 같은 실행의 상세 구간 예시 통일, 비교 예시의 ETF·단일종목 내부 배분 비율 정리 |
| 미정 사항 | 그래프의 외부 계약은 본문으로 이동하고 계산·데이터·학습의 미정 정책은 별도 장으로 구분 |

### 11-2 v3 대비 추가 이력 (v4)

- Test, Learning Chapter1 API 추가

### 11-3 v4 대비 변경 이력 (v6)

| 구분 | 절 | 반영 내용 |
| --- | --- | --- |
| 신설 API | 7.5 | `GET /api/result/issues?portfolioId=` — 주요 변동 구간별 겹치는 경제 이슈 최대 3건. 매칭 규칙(겹침 일수 → score → issueId, 하루 이상 겹침)을 계산 엔진 `IssueMatcher`와 동일하게 명시. `matchMode: DATE_OVERLAP`, `coverage.complete=false`, `dataStatus` |
| 신설 API | 9.3 | `GET /api/issues/{issueId}?issueDataVersion=` — 이슈 상세. `ISSUE_NOT_FOUND`, `ISSUE_DATA_VERSION_NOT_FOUND` |
| 신설 장 | 9 | Issue 도메인: 개념(`period_issue_match` vs `period_attribution`), 코드 목록(`eventType`·`macroVariables`·`relatedAssets`·`eventScope`), 반입·활성화 계약 |
| Result 확장 | 1.7, 6.2, 7.1, 7.2, 8.3 | `result.versions{financialDataVersion, calculationPolicyVersion, issueDataVersion, matchingPolicyVersion}` 추가. `issueDataVersion` 고정 규칙(생성 시 활성 버전, 없으면 최초 이슈 조회 시 한 번 고정) |
| 자산군 표기 | 1.4, 9.2 | API 자산군은 `STOCK/BOND/GOLD/CASH`로 확정. 이슈 전달 파일의 `EQUITY`는 반입 시 `STOCK`으로 변환 |
| 문구 규칙 | 1.5 | 이슈는 "원인"이 아니라 "구간과 겹치는 경제 이슈"·"영향 가능 경로"로 표현 |
| 공통 Status | 1.3 | `502/503/504` 표와 적용 기준은 v4 유지. 프론트 처리 한 줄 추가 — 본문이 JSON이 아닐 수 있으니 status로 분기, `POST /backtest`의 504는 자동 재시도 금지 |
| 시각 형식 | 1.5, 7.3 | 시각 필드는 시간대 포함 ISO 8601로 명시. `savedAt` 예시에 `+09:00` 추가 |
| 참조 정리 | 1.5, 6.1, 6.2, 7.1, 7.2, 8.3 | v4의 오래된 절 번호(그래프 "5.4", 계산 정책 "7장", 구간 예시 "5.1")를 현재 번호(7.4, 10.2, 7.1)로 수정 |
| 데이터 정책 | 10.2 | 현금 기준 콜금리(백필 CD91 교체 예정), 배당·분배금 MVP 제외, 이슈 저장 구조·게시 점수 항목 추가 |
| 추후 대상 | 10.1, 10.3 | `period_attribution`·이슈 검색을 추가 예정으로 명시. 이슈 API 제공 조건 3가지와 9/12 결정 게이트 |
| 데이터 경계 | 2, 9.5 | 데이터 서버 → Spring은 HTTP API가 아니라 버전 파일 묶음 반입임을 Endpoint Summary에 명시 |

v5 번호는 사용하지 않았다. AI 문서에서 참조하는 "API v4.1 §1.8(배당락 재투자 정책)"은 v4 본문에 없는 부속 개정이므로, 해당 내용이 별도 문서로 존재하면 10.2의 배당 항목과 대조해 병합해야 한다.

### 11-4 v6 대비 변경 이력 (v7)

- `macroVariables` 공식 목록에 `EMPLOYMENT`, `FINANCIAL_STABILITY`, `INDUSTRIAL_PRODUCTION`, `RISK_APPETITE`, `CORPORATE_GOVERNANCE`를 추가했다.
- API의 endpoint와 응답 필드 구조는 변경하지 않았다. 데이터 서버가 이미 구분하는 의미를 손실 없이 전달할 수 있도록 허용 코드만 확장했다.
- 경제 이슈 전달 정본을 `classet-handoff.v2`와 `classet-issue-payload.v2`로 확정했다.
- 근거 연결 정보는 DB에 보존하고 공개 API에는 화면에 필요한 값만 반환하는 projection 규칙을 확정했다.
- 경제 이슈 저장 구조를 `issue_dataset_version`, `issue_import_attempt`, `economic_issue`, `economic_issue_source`로 확정했다.
- 표시용 배열은 JSONB로 보존하고 공개 출처는 별도 테이블로 정규화한다. 실제 Flyway 번호와 기존 데이터 backfill 순서는 구현 단계에서 정한다.
- 뉴스를 백테스트 계산 입력이 아닌 ResultInterval 사후 설명 데이터로 연결하는 경계를 확정했다.
- Spring 반입 정본을 handoff v2의 `issues.json`으로 한정하고, 구버전 Python 공개 스냅샷·조회 함수를 Spring/API 구현 정본에서 제외했다.
- 한 백테스트 실행의 원본·비교 Result가 동일한 이슈 버전을 고정하도록 했고, 이슈 버전 활성화를 원자적 전환으로 명시했다.
