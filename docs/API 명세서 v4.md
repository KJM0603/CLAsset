# ClAsset API 명세서 v4

날짜: 2026년 9월 7일 오후 2:16
버전: v4
최종 편집 일시: 2026년 9월 7일 오후 3:23
확정: Yes

# Classet API 명세서 v4

> 기준: API 명세서 v3에 `Test`, `Learning Chapter 1` API를 추가하고 기존 연동 기준을 반영
> 
> 
> 범위: **Auth / Test / Learning Chapter 1 / Rehearsal / Result / Archive**
> 
> Base URL: `/api`
> 
> 개정일: 2026-09-07
> 
> `Learning Chapter 2`, `Learning Chapter 3`, 경제 이슈 / 뉴스 API는 상세 데이터 계약 확정 후 추가한다.
> 
> 이 문서의 요청·응답 구조를 Frontend ↔ Backend 연동 기준으로 사용한다. 계산 및 데이터 정책 중 미정 항목은 추후 확정 대상에서 구분한다.
> 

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
| `404 Not Found` | 리소스 없음 | Portfolio, Result 등 대상이 존재하지 않음 |
| `409 Conflict` | 상태 충돌 | 이미 저장됨, 이미 보관함에서 제외됨 등 |
| `500 Internal Server Error` | 서버 내부 오류 | 예상하지 못한 서버 예외 |
| `502 Bad Gateway` | 외부 연동 오류 | 외부 데이터 처리 서버의 비정상 응답 |
| `503 Service Unavailable` | 서비스 이용 불가 | 외부/의존 서비스 일시 사용 불가 |
| `504 Gateway Timeout` | 연동 시간 초과 | 외부 데이터 처리 서버 응답 시간 초과 |

> `500`은 각 API에 반복 기재하지 않고 공통 오류로 처리한다.
> 
> 
> `502 / 503 / 504`는 Python/FastAPI/Spark 연동 구조 확정 후 실제 적용 범위를 최종 결정한다.
> 
> `429 Too Many Requests`는 MVP 범위에서 제외한다.
> 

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

### 1.5 날짜·금액·비율과 예시

- 날짜는 `YYYY-MM-DD` 문자열이다.
- Portfolio의 `startDate`, `endDate`는 요청한 분석 기간이다. Result와 그래프의 `actualStartDate`, `actualEndDate`는 실제 계산에 사용한 기간이다.
- 투자금액과 평가금액은 원화 기준의 JSON number이다. 소수점 처리·반올림·비용 반영은 7장의 계산 정책을 따른다.
- 비율과 수익률은 소수로 전달한다. `0.32`는 32%, `0.186`은 -18.6%이다.
- `maxDrawdown`은 0 또는 음수로 전달한다. 비교 유형 `MIN_MDD`는 낙폭의 크기가 가장 작은 전략을 뜻한다. 예를 들어 -30%보다 -10%의 낙폭이 작다.
- 종목명·코드와 날짜·금액·성과가 함께 등장하는 예시는 응답 형식 설명용이다. 실제 종목을 계산한 투자 결과가 아니며, 예시만으로 계산 정책을 확정하지 않는다.

### 1.6 결과 재조회와 공통 오류 적용

- 백테스트 실행 응답과 `GET /api/result/load`는 최상위 `portfolioId`, `resultId`, `portfolio`, `result`, `intervals` 구조를 함께 사용한다.
- 결과와 그래프 조회는 보관함 저장 여부와 관계없이 본인 Portfolio에 허용한다. 보관함 불러오기·상세 조회·삭제는 기존처럼 저장 상태를 검사한다.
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

| Domain | Method | Endpoint | 인증 | 설명 |
| --- | --- | --- | --- | --- |
| Auth | `POST` | `/api/auth/login` | X | 로그인 |
| Auth | `POST` | `/api/auth/signup` | X | 회원가입 |
| Test | `GET` | `/api/test/content` | X | 성향/지식 테스트 문항 |
| Test | `POST` | `/api/test/result`  | X | 성향/지식 테스트 결과 |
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
| Archive | `GET` | `/api/archive/list` | O | 저장 전략 목록 조회 |
| Archive | `GET` | `/api/archive/load?portfolioId={portfolioId}` | O | 저장 전략을 리허설 설정으로 불러오기 |
| Archive | `GET` | `/api/archive/detail?portfolioId={portfolioId}` | O | 저장 전략 상세 조회 |
| Archive | `PUT` | `/api/archive/delete?portfolioId={portfolioId}` | O | 보관함에서 전략 제외 |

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

아래 예시는 응답 구조를 보여주기 위해 일부 문항과 선택지만 축약하였다.

실제 응답에는 `TQ-01 ~ TQ-08` 전체 문항을 반환한다.

```json
{
  "questions": [
    {
      "id": "TQ-01",
      "type": "TENDENCY",
      "situation": null,
      "question": "100만 원, 어떻게 나눌래요?",
      "responses": [
        {
          "id": "TQ-01-R01",
          "text": "현금은 베개 밑이 최고"
        },
        {
          "id": "TQ-01-R02",
          "text": "골고루, 한식 뷔페처럼"
        }
      ]
    },
    {
      "id": "TQ-03",
      "type": "KNOWLEDGE",
      "situation": "내가 ETF를 샀다고 해 볼게요.",
      "question": "그 회사 주가가 반토막 났어요. 내 ETF는?",
      "responses": [
        {
          "id": "TQ-03-R01",
          "text": "세트니까 무사해요. 세트는 방탄이에요"
        },
        {
          "id": "TQ-03-R02",
          "text": "그 회사 몫 안에서만 영향을 받아요."
        }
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
    {
      "questionId": "TQ-01",
      "responseId": "TQ-01-R02"
    },
    {
      "questionId": "TQ-02",
      "responseId": "TQ-02-R03"
    },
    {
      "questionId": "TQ-03",
      "responseId": "TQ-03-R02"
    },
    {
      "questionId": "TQ-04",
      "responseId": "TQ-04-R02"
    },
    {
      "questionId": "TQ-05",
      "responseId": "TQ-05-R01"
    },
    {
      "questionId": "TQ-06",
      "responseId": "TQ-06-R02"
    },
    {
      "questionId": "TQ-07",
      "responseId": "TQ-07-R02"
    },
    {
      "questionId": "TQ-08",
      "responseId": "TQ-08-R03"
    }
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
    {
      "conceptTag": "수익률과 최대 낙폭은 다른 얘기",
      "chapter": 1,
      "bundle": 7
    },
    {
      "conceptTag": "돈의 숫자와 살 수 있는 양은 다르다",
      "chapter": 1,
      "bundle": 1
    }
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
  "scores": {
    "TQ-01-R01": 1,
    "TQ-01-R02": 2,
    "TQ-01-R03": 3,
    "TQ-01-R04": 4
  }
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
> 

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
| `bundleId` | `string | null` | 마지막으로 학습한 Bundle ID |
| `pageId` | `string | null` | 마지막으로 학습한 Page ID |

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
> 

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
            {
              "type": "QUESTION",
              "text": "통장에 10,000원이 그대로 있으면 그 돈의 가치도 그대로일까요?"
            },
            {
              "type": "TEXT",
              "text": "..."
            },
            {
              "type": "KEY_MESSAGE",
              "text": "돈의 숫자와 그 돈으로 살 수 있는 양은 같지 않을 수 있다."
            }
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
> 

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
    {
      "itemId": "C1-14-M01-I01",
      "optionId": "C1-14-M01-O01"
    },
    {
      "itemId": "C1-14-M01-I02",
      "optionId": "C1-14-M01-O02"
    },
    {
      "itemId": "C1-14-M01-I03",
      "optionId": "C1-14-M01-O03"
    },
    {
      "itemId": "C1-14-M01-I04",
      "optionId": "C1-14-M01-O04"
    }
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
  {
    "code": "069500",
    "name": "KODEX 200"
  },
  {
    "code": "102110",
    "name": "TIGER 200"
  }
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
- 상장 여부는 요청 `startDate`를 기준으로 판정한다. 휴장일의 실제 평가 시작일, 거래정지·가격 결측 판정은 7장의 계산 정책에서 확정한다.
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
  "etf": [
    {
      "code": "069500",
      "amount": 2000000
    }
  ],
  "stocks": [
    {
      "code": "005930",
      "amount": 2000000
    }
  ],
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
- 분석 기간 범위 검증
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
4. 과거 금융 데이터를 기반으로 백테스트 수행
5. Result 생성
6. 주요 변동 구간을 ResultInterval로 생성
7. 필요한 경우 같은 조건 비교용 자식 Portfolio와 각각의 Result 생성
8. 해당 실행의 일별 평가금액을 `GET /api/result/graph`에서 조회할 수 있도록 보관하거나 같은 실행 데이터로 재생성 가능한 경로 확보
9. 최초 결과 화면에 필요한 Portfolio + Result + ResultInterval 반환

계산 완료 후 `200 OK`와 결과를 반환하는 동기 실행 계약이다. 그래프 조회를 별도의 계산 대기 상태로 제공하는 계약은 포함하지 않는다.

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
      {
        "type": "ETF",
        "code": "069500",
        "name": "KODEX 200",
        "amount": 2000000
      },
      {
        "type": "STOCK",
        "code": "005930",
        "name": "삼성전자",
        "amount": 2000000
      },
      {
        "type": "BOND",
        "amount": 3000000
      },
      {
        "type": "GOLD",
        "amount": 2000000
      },
      {
        "type": "CASH",
        "amount": 1000000
      }
    ]
  },
  "result": {
    "actualStartDate": "2020-01-02",
    "actualEndDate": "2024-12-31",
    "finalValue": 13200000,
    "returnRate": 0.32,
    "maxDrawdown": -0.186,
    "endAssetRatios": [
      {
        "type": "STOCK",
        "ratio": 0.46
      },
      {
        "type": "BOND",
        "ratio": 0.27
      },
      {
        "type": "GOLD",
        "ratio": 0.18
      },
      {
        "type": "CASH",
        "ratio": 0.09
      }
    ]
  },
  "intervals": [
    {
      "intervalId": 1,
      "types": [
        "MDD"
      ],
      "startDate": "2020-02-19",
      "endDate": "2020-03-23",
      "returnRate": -0.186,
      "assets": [
        {
          "type": "STOCK",
          "ratio": 0.5,
          "returnRate": -0.356,
          "contribution": -0.178
        },
        {
          "type": "BOND",
          "ratio": 0.3,
          "returnRate": -0.02,
          "contribution": -0.006
        },
        {
          "type": "GOLD",
          "ratio": 0.1,
          "returnRate": -0.018,
          "contribution": -0.002
        },
        {
          "type": "CASH",
          "ratio": 0.1,
          "returnRate": 0,
          "contribution": 0
        }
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
- 일별 전체 평가금액은 5.4의 그래프 API로 조회한다.

#### Error

| Status | Code | 조건 |
| --- | --- | --- |
| `400` | `INVALID_REQUEST` | 금액·기간·합계·종목 코드·유형·데이터 지원 범위 등의 입력 검증 실패 |
| `400` | `ASSET_NOT_AVAILABLE_AT_START_DATE` | 요청 시작일에 투자할 수 없는 ETF / 단일종목 포함 |
| `401` | 공통 인증 오류 | JWT 누락·만료·위조 |

```json
{
  "status": 400,
  "code": "ASSET_NOT_AVAILABLE_AT_START_DATE",
  "message": "분석 시작일에 투자할 수 없는 종목이 포함되어 있습니다."
}
```

데이터가 지원하지 않는 기간을 요청한 경우와 내부 데이터 장애를 구분한다. 내부 계산 오류는 공통 `500`, 외부 연동 오류는 구조 확정 후 `502 / 503 / 504` 정책을 적용한다.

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
6. 실행 당시 Portfolio 설정과 종목 표시 정보를 포함해 반환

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
      {
        "type": "ETF",
        "code": "069500",
        "name": "KODEX 200",
        "amount": 2000000
      },
      {
        "type": "STOCK",
        "code": "005930",
        "name": "삼성전자",
        "amount": 2000000
      },
      {
        "type": "BOND",
        "amount": 3000000
      },
      {
        "type": "GOLD",
        "amount": 2000000
      },
      {
        "type": "CASH",
        "amount": 1000000
      }
    ]
  },
  "result": {
    "actualStartDate": "2020-01-02",
    "actualEndDate": "2024-12-31",
    "finalValue": 13200000,
    "returnRate": 0.32,
    "maxDrawdown": -0.186,
    "endAssetRatios": [
      {
        "type": "STOCK",
        "ratio": 0.46
      },
      {
        "type": "BOND",
        "ratio": 0.27
      },
      {
        "type": "GOLD",
        "ratio": 0.18
      },
      {
        "type": "CASH",
        "ratio": 0.09
      }
    ]
  },
  "intervals": [
    {
      "intervalId": 1,
      "types": [
        "MDD"
      ],
      "startDate": "2020-02-19",
      "endDate": "2020-03-23",
      "returnRate": -0.186,
      "assets": [
        {
          "type": "STOCK",
          "ratio": 0.5,
          "returnRate": -0.356,
          "contribution": -0.178
        },
        {
          "type": "BOND",
          "ratio": 0.3,
          "returnRate": -0.02,
          "contribution": -0.006
        },
        {
          "type": "GOLD",
          "ratio": 0.1,
          "returnRate": -0.018,
          "contribution": -0.002
        },
        {
          "type": "CASH",
          "ratio": 0.1,
          "returnRate": 0,
          "contribution": 0
        }
      ]
    }
  ]
}
```

#### Error

#### `404 Not Found`

```json
{
  "status": 404,
  "code": "PORTFOLIO_NOT_FOUND",
  "message": "포트폴리오를 찾을 수 없습니다."
}
```

#### `403 Forbidden`

```json
{
  "status": 403,
  "code": "PORTFOLIO_ACCESS_DENIED",
  "message": "해당 포트폴리오에 접근할 수 없습니다."
}
```

#### `404 Not Found` — 연결된 Result 없음

```json
{
  "status": 404,
  "code": "RESULT_NOT_FOUND",
  "message": "계산 결과를 찾을 수 없습니다."
}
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
- 같은 조건 비교와 경제 이슈 / 뉴스는 별도 API를 사용한다.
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

비교 응답 예시는 구조를 보여주기 위해 구간별 자산 상세 배열을 생략한 축약 예시이다. 실제 `intervals`에는 5.1과 같은 구간 시작 비중·자산 수익률·기여도 배열 `assets`를 포함한다.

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
          {
            "type": "ETF",
            "code": "069500",
            "name": "KODEX 200",
            "amount": 3000000
          },
          {
            "type": "STOCK",
            "code": "005930",
            "name": "삼성전자",
            "amount": 3000000
          },
          {
            "type": "BOND",
            "amount": 2000000
          },
          {
            "type": "GOLD",
            "amount": 1000000
          },
          {
            "type": "CASH",
            "amount": 1000000
          }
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
          {
            "type": "STOCK",
            "ratio": 0.52
          },
          {
            "type": "BOND",
            "ratio": 0.24
          },
          {
            "type": "GOLD",
            "ratio": 0.16
          },
          {
            "type": "CASH",
            "ratio": 0.08
          }
        ]
      },
      "intervals": [
        {
          "intervalId": 4,
          "types": [
            "MDD"
          ],
          "startDate": "2020-02-19",
          "endDate": "2020-03-23",
          "returnRate": -0.15
        }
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
{
  "status": 404,
  "code": "PORTFOLIO_NOT_FOUND",
  "message": "포트폴리오를 찾을 수 없습니다."
}
```

#### `403 Forbidden`

```json
{
  "status": 403,
  "code": "PORTFOLIO_ACCESS_DENIED",
  "message": "해당 포트폴리오에 접근할 수 없습니다."
}
```

#### 비고

- `result_comparison` 테이블은 사용하지 않는다.
- 비교 결과는 별도의 비교용 Portfolio + Result 구조로 관리한다.
- 각 비교 Portfolio는 원본 Portfolio를 부모로 참조한다.
- 다른 사용자의 Portfolio는 비교 대상에 포함하지 않는다.
- 비교 Portfolio의 ETF·STOCK 항목도 `code`, `name`, `amount`로 반환한다.
- 비교 전략의 그래프는 응답에 포함된 비교 Portfolio ID로 5.4 API를 호출한다. 동일하게 소유권을 검사한다.
- 연결된 Result가 없으면 1.6의 `404 RESULT_NOT_FOUND`를 적용한다.
- `SAVED` 전략을 비교용 자식 Portfolio로 연결·보관하는 세부 방식은 7장의 확정 대상이다.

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
{
  "portfolioId": 1,
  "title": "안정형 전략"
}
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
{
  "portfolioId": 1,
  "title": "안정형 전략",
  "isSaved": true,
  "savedAt": "2026-09-04T15:30:00"
}
```

#### Error

#### `404 Not Found`

```json
{
  "status": 404,
  "code": "PORTFOLIO_NOT_FOUND",
  "message": "포트폴리오를 찾을 수 없습니다."
}
```

#### `403 Forbidden`

```json
{
  "status": 403,
  "code": "PORTFOLIO_ACCESS_DENIED",
  "message": "해당 포트폴리오에 접근할 수 없습니다."
}
```

#### `409 Conflict`

```json
{
  "status": 409,
  "code": "PORTFOLIO_ALREADY_SAVED",
  "message": "이미 저장된 포트폴리오입니다."
}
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
{
  "status": 500,
  "code": "RESULT_GRAPH_DATA_UNAVAILABLE",
  "message": "자산곡선 데이터를 불러올 수 없습니다."
}
```

외부 데이터 서비스 장애의 `502 / 503 / 504` 적용 범위는 1.3과 같이 연동 구조 확정 후 정한다. 성공한 결과의 그래프를 제공할 수 없는 상태를 `200 OK`와 빈 배열로 처리하지 않는다.

#### 비고

- 보관함 저장 여부와 관계없이 본인 Portfolio의 그래프를 조회할 수 있다. 비교용 Portfolio에도 같은 소유권 규칙을 적용한다.
- 조회는 재실행이 아니며 새 Portfolio·Result를 만들지 않는다.
- 재조회에도 해당 실행의 그래프를 재현할 수 있어야 한다. 시계열 보관 또는 실행 당시 데이터·계산 규칙을 고정한 재생성 방식을 데이터 설계에서 정한다.
- 저장 위치는 테이블·파일 등 별도 데이터 설계에서 정한다. 이 API가 특정 저장 기술을 강제하지 않는다.
- 그래프만 계산 대기 중인 비동기 상태는 현재 계약에 포함하지 않는다. 도입하려면 상태·오류·재조회 계약을 함께 개정한다.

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
        {
          "type": "STOCK",
          "ratio": 0.4
        },
        {
          "type": "BOND",
          "ratio": 0.3
        },
        {
          "type": "GOLD",
          "ratio": 0.2
        },
        {
          "type": "CASH",
          "ratio": 0.1
        }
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
    {
      "type": "ETF",
      "code": "069500",
      "name": "KODEX 200",
      "amount": 2000000
    },
    {
      "type": "STOCK",
      "code": "005930",
      "name": "삼성전자",
      "amount": 2000000
    },
    {
      "type": "BOND",
      "amount": 3000000
    },
    {
      "type": "GOLD",
      "amount": 2000000
    },
    {
      "type": "CASH",
      "amount": 1000000
    }
  ]
}
```

#### Error

#### `404 Not Found`

```json
{
  "status": 404,
  "code": "PORTFOLIO_NOT_FOUND",
  "message": "포트폴리오를 찾을 수 없습니다."
}
```

#### `403 Forbidden`

```json
{
  "status": 403,
  "code": "PORTFOLIO_ACCESS_DENIED",
  "message": "해당 포트폴리오에 접근할 수 없습니다."
}
```

#### `409 Conflict`

```json
{
  "status": 409,
  "code": "PORTFOLIO_NOT_SAVED",
  "message": "보관함에 저장된 포트폴리오가 아닙니다."
}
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
      {
        "type": "ETF",
        "code": "069500",
        "name": "KODEX 200",
        "amount": 2000000
      },
      {
        "type": "STOCK",
        "code": "005930",
        "name": "삼성전자",
        "amount": 2000000
      },
      {
        "type": "BOND",
        "amount": 3000000
      },
      {
        "type": "GOLD",
        "amount": 2000000
      },
      {
        "type": "CASH",
        "amount": 1000000
      }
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
      {
        "type": "STOCK",
        "ratio": 0.46
      },
      {
        "type": "BOND",
        "ratio": 0.27
      },
      {
        "type": "GOLD",
        "ratio": 0.18
      },
      {
        "type": "CASH",
        "ratio": 0.09
      }
    ]
  },
  "intervals": [
    {
      "intervalId": 1,
      "types": [
        "MDD"
      ],
      "startDate": "2020-02-19",
      "endDate": "2020-03-23",
      "returnRate": -0.186,
      "assets": [
        {
          "type": "STOCK",
          "ratio": 0.5,
          "returnRate": -0.356,
          "contribution": -0.178
        },
        {
          "type": "BOND",
          "ratio": 0.3,
          "returnRate": -0.02,
          "contribution": -0.006
        },
        {
          "type": "GOLD",
          "ratio": 0.1,
          "returnRate": -0.018,
          "contribution": -0.002
        },
        {
          "type": "CASH",
          "ratio": 0.1,
          "returnRate": 0,
          "contribution": 0
        }
      ]
    }
  ]
}
```

#### Error

#### `404 Not Found`

```json
{
  "status": 404,
  "code": "PORTFOLIO_NOT_FOUND",
  "message": "포트폴리오를 찾을 수 없습니다."
}
```

#### `403 Forbidden`

```json
{
  "status": 403,
  "code": "PORTFOLIO_ACCESS_DENIED",
  "message": "해당 포트폴리오에 접근할 수 없습니다."
}
```

#### `409 Conflict`

```json
{
  "status": 409,
  "code": "PORTFOLIO_NOT_SAVED",
  "message": "보관함에 저장된 포트폴리오가 아닙니다."
}
```

#### 비고

- Portfolio + Result + ResultInterval을 함께 반환한다.
- 같은 조건 비교는 `/api/result/comparison`을 별도 호출한다.
- 경제 이슈 / 뉴스는 별도 API를 사용한다.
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
{
  "portfolioId": 1,
  "isSaved": false
}
```

#### Error

#### `404 Not Found`

```json
{
  "status": 404,
  "code": "PORTFOLIO_NOT_FOUND",
  "message": "포트폴리오를 찾을 수 없습니다."
}
```

#### `403 Forbidden`

```json
{
  "status": 403,
  "code": "PORTFOLIO_ACCESS_DENIED",
  "message": "해당 포트폴리오에 접근할 수 없습니다."
}
```

#### `409 Conflict`

```json
{
  "status": 409,
  "code": "PORTFOLIO_NOT_SAVED",
  "message": "이미 보관함에서 제외된 포트폴리오입니다."
}
```

#### 비고

- 실제 row 삭제가 아닌 soft delete 방식이다.
- `is_saved`는 DB 저장 여부가 아니라 보관함 노출 여부를 의미한다.

---

## 9. 추후 확정 대상

### 9.1 명세 추가 예정 API

다음 API는 상세 데이터 구조 또는 JSON 문서 확정 후 추가한다. 명세 추가 예정은 MVP 기능 제외를 의미하지 않는다.

- Learning
    - 기록 조회
    - 진행률 저장
    - 상세 조회
    - 정답 처리
    - Chapter 2·3 실행 연결 및 학습 완료·수료 처리
- Result 데이터 파이프라인 의존 API
    - 경제 이슈 / 뉴스
    - 기타 데이터 전처리 결과 기반 상세 조회

일별 자산곡선 조회의 경로와 응답 구조는 **5.4에 반영했으며 추가 예정 목록에서 제외한다.** 실제 데이터 저장·제공 방식은 아래의 구현 정책에서 정한다.

### 9.2 데이터·계산·상태 정책

| 항목 | 남은 확정 내용 |
| --- | --- |
| 지원 자산 | ETF·단일종목 지원 목록과 데이터 지원 범위, 복수 종목 입력의 허용 개수·중복 입력 처리 |
| 요청 검증 | 투자금·기간 제한의 구체적인 수치를 기획 정책과 대조해 검증 규칙에 명시 |
| 실제 계산 기간 | 휴장일 처리, 공통 평가 날짜, 실제 시작일·종료일 산출 방식 |
| 데이터 완전성 | 상장·거래정지·상장폐지·가격 결측을 판정하는 데이터 필드와 실행 차단 기준 |
| 채권·금·현금 | 사용할 대표 데이터와 평가 규칙 |
| 비용·통화·정밀도 | 비용·세금·배당·환율·현금 이자, 금 기준 통화, 금액 소수점·반올림·첫 평가점 처리 |
| 시계열 제공 | 저장 위치 또는 동일 실행을 재현하는 방식, 계산 엔진과 조회 API 사이의 데이터 전달 구조 |
| 실행 실패 | 계산 중 오류·시간 초과 시 생성 중 데이터의 처리 및 재시도 규칙 |
| 비교 전략 | 비교 계산 생성 시점·탐색 단위, `SAVED` 전략의 자식 Portfolio 연결·보관 방식 |
| 학습 연결 | 시나리오·선택 이유·학습 시도와 Portfolio의 연결, 진도·수료 상태 변경 계약 |

ETF·단일종목의 `code` 식별 방식과 채권·금·현금의 금액 입력 방식은 확정 사항이며 위 미정 목록에 포함하지 않는다.

### 9.3 구현 일정

요청·응답 구조의 합의와 실제 API 제공일은 구분한다. 프론트는 이 문서의 JSON 구조로 목업을 구성할 수 있다. 데이터 준비·계산 엔진·백엔드 연동 일정을 확인한 뒤 실제 제공일을 별도로 정한다.

---

## 10. 변경 이력

### 10-1 v2 대비 변경 이력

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
| 미정 사항 | 그래프의 외부 계약은 본문으로 이동하고 계산·데이터·학습의 미정 정책은 7장에 구분 |

### 10-2 v3 대비 추가 이력

- Test, Learning Chapter1 API 추가