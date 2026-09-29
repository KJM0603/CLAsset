# 목 API와 시나리오

`npm run dev:mock`에서 쓰는 목 API의 엔드포인트, 지연·오류 재현 시나리오, 시연 절차입니다. 동작 원리 요약은 [README](../README.md#api-연동과-목-모드)에 있습니다.

이 문서는 안내용입니다. 정본은 코드이며, 시나리오 목록은 `src/mocks/scenario.ts`, 응답은 `src/mocks/handlers/*.ts`입니다. 시나리오를 추가하면 이 문서의 표도 함께 고칩니다.

## 동작 방식

- `vite/mockApi.ts` 플러그인이 `--mode mock`에서만 개발 서버 미들웨어로 붙어 `/api/...` 요청에 응답합니다. service worker를 쓰지 않습니다.
- 모든 요청은 `src/mocks/handlers.ts`의 `handleMockRequest(request, pageSearch)`로 들어옵니다. 표준 `Request`를 받아 `Response` 또는 `null`을 반환하는 함수라 테스트에서도 개발 서버 없이 호출합니다.
- 목이 담당하지 않는 요청은 `null`을 반환해 실제 프록시(`http://localhost:8080`)로 넘어갑니다.
- 화면은 실제 연동과 같은 `features/<기능>/api.ts`를 사용합니다. 화면에서 `src/mocks`를 import하지 않습니다.
- 수료·저장·삭제 같은 상태는 개발 서버 메모리에만 남으며 서버를 재시작하면 초기화됩니다.
- 인증 화면의 클라이언트 검증을 통과한 값은 목에서 성공하며, 계정이나 비밀번호를 저장하지 않습니다.
- 정상 응답은 추가 래핑 없이 본문을 반환합니다. 오류 응답은 `status`, `code`, `message`와 필요한 경우 `details[]`를 반환합니다.

## 엔드포인트

### 인증·테스트

| 요청                    | 내용                                                                                 |
| ----------------------- | ------------------------------------------------------------------------------------ |
| `POST /api/auth/login`  | 입력한 계정으로 목 로그인                                                            |
| `POST /api/auth/signup` | 입력한 닉네임으로 목 회원가입                                                        |
| `GET /api/test/content` | 성향·지식 테스트 문항 조회                                                           |
| `POST /api/test/result` | 답변 제출과 판별 결과. `contentVersion`이 다르면 `409 TEST_CONTENT_VERSION_MISMATCH` |

### 학습

| 요청                                                            | 내용                                                                  |
| --------------------------------------------------------------- | --------------------------------------------------------------------- |
| `GET /api/learning/status`                                      | Chapter별 수료·해금 상태                                              |
| `GET·PUT /api/learning/progress`                                | 학습 진행 위치 조회·저장                                              |
| `POST /api/learning/chapters/{id}/complete`                     | 수료 저장. 직전 Chapter 미수료면 `409 PREVIOUS_CHAPTER_NOT_COMPLETED` |
| `GET /api/learning/chapters/1`                                  | Chapter 1 학습 콘텐츠                                                 |
| `PUT /api/learning/chapters/{id}/responses/{elementId}`         | 학습 문항 응답 저장                                                   |
| `GET /api/learning/chapters/2/situations`                       | Chapter 2 상황 목록                                                   |
| `POST /api/learning/chapters/2/allocation`                      | Chapter 2 배분 결과                                                   |
| `GET /api/learning/chapters/3/scenarios/{scenarioId}`           | Chapter 3 시나리오                                                    |
| `GET /api/learning/chapters/3/scenarios/{scenarioId}/assets`    | Chapter 3 종목 목록(`type=ETF\|STOCK`)                                |
| `POST /api/learning/chapters/3/scenarios/{scenarioId}/backtest` | Chapter 3 실행                                                        |
| `GET /api/tutor/learning/capabilities`                          | 학습 튜터 사용 여부. 목은 `tutorAvailable: false`                     |
| `POST /api/tutor/learning/backtests/{scenarioId}`               | 튜터용 Chapter 3 실행. 결과와 `tutorToken: null`                      |

### 전략 실험실·결과

| 요청                                          | 내용                                                     |
| --------------------------------------------- | -------------------------------------------------------- |
| `GET /api/rehearsal/asset`                    | 종목 조회(`type=ETF\|STOCK&startDate=…&endDate=…`)       |
| `POST /api/rehearsal/backtest`                | 전략 실행                                                |
| `GET /api/result/load?portfolioId=`           | 실행 결과                                                |
| `GET /api/result/graph?portfolioId=`          | 일별 평가금액 그래프                                     |
| `GET /api/result/issues?portfolioId=`         | 변동 구간과 겹치는 경제 이슈                             |
| `GET /api/issues/{issueId}`                   | 이슈 상세                                                |
| `GET /api/result/comparison?portfolioId=`     | 결과 비교                                                |
| `PUT /api/result/save`                        | 결과 저장. 이미 저장했으면 `409 PORTFOLIO_ALREADY_SAVED` |
| `GET /api/archive/list`                       | 보관함 목록                                              |
| `GET /api/archive/load?portfolioId=`          | 보관함 전략 불러오기                                     |
| `PUT /api/archive/delete?portfolioId=`        | 보관함에서 삭제                                          |
| `GET /api/result/interpretation?portfolioId=` | 결과 해석                                                |
| `POST /api/tutor/turns`                       | 결과 화면 AI 튜터 대화                                   |

결과·보관함 계열은 `portfolioId`가 `403`이면 `PORTFOLIO_ACCESS_DENIED`, `404`이면 없는 결과·포트폴리오 응답을 돌려줍니다. `archive/load`는 `409`에서 `PORTFOLIO_NOT_SAVED`를 돌려줍니다. 권한·없음 상태를 시나리오 없이 재현할 때 사용합니다.

## 시나리오

목 모드로 연 **페이지 URL**에 `?mockScenario=<값>`을 붙입니다. 목은 API 요청 URL이 아니라 요청의 `Referer`(요청을 보낸 페이지 주소)에서 값을 읽습니다. 알 수 없는 값은 정상 응답으로 처리합니다. 지연은 모두 2초입니다.

오류 시나리오는 계속 실패하므로, 정상 복구를 시연하려면 URL에서 시나리오를 지우고 다시 엽니다.

### 성향·지식 테스트 — `/diagnosis`

| 값                      | 재현 상태                                     |
| ----------------------- | --------------------------------------------- |
| `content-delay`         | 문항 조회 지연                                |
| `content-error`         | 문항 조회 `500`                               |
| `result-delay`          | 결과 제출 지연                                |
| `result-error`          | 결과 제출 `500`                               |
| `test-version-mismatch` | 결과 제출 `409 TEST_CONTENT_VERSION_MISMATCH` |

예: `http://localhost:5173/diagnosis?mockScenario=result-error`는 문항 조회는 정상, 결과 제출만 실패합니다.

### 학습 — `/learning`, `/learning/chapters/...`

| 값                            | 재현 상태                                |
| ----------------------------- | ---------------------------------------- |
| `learning-content-delay`      | Chapter 1 콘텐츠 조회 지연               |
| `learning-content-error`      | Chapter 1 콘텐츠 조회 `500`              |
| `learning-status-delay`       | 학습 상태 조회 지연                      |
| `learning-status-error`       | 학습 상태 조회 `500`                     |
| `chapter3-scenario-delay`     | Chapter 3 시나리오 조회 지연             |
| `chapter3-scenario-error`     | Chapter 3 시나리오 조회 `500`            |
| `chapter3-scenario-not-found` | Chapter 3 시나리오 `404`                 |
| `chapter3-asset-delay`        | Chapter 3 종목 조회 지연                 |
| `chapter3-asset-error`        | Chapter 3 종목 조회 `500`                |
| `chapter3-asset-empty`        | Chapter 3 종목 조회 성공, 빈 목록        |
| `chapter3-backtest-delay`     | Chapter 3 실행 지연                      |
| `chapter3-backtest-error`     | Chapter 3 실행 `400 AMOUNT_SUM_MISMATCH` |
| `chapter3-backtest-504`       | Chapter 3 실행 `504 GATEWAY_TIMEOUT`     |

### 전략 실험실·보관함 — `/rehearsal`, `/mypage`

| 값                         | 재현 상태                       |
| -------------------------- | ------------------------------- |
| `rehearsal-asset-delay`    | 종목 조회 지연                  |
| `rehearsal-asset-error`    | 종목 조회 `500`                 |
| `rehearsal-asset-empty`    | 종목 조회 성공, 빈 목록         |
| `rehearsal-backtest-delay` | 실행 지연                       |
| `rehearsal-backtest-error` | 실행 `500`                      |
| `rehearsal-backtest-502`   | 실행 `502 UPSTREAM_UNAVAILABLE` |
| `rehearsal-backtest-503`   | 실행 `503 UPSTREAM_UNAVAILABLE` |
| `rehearsal-backtest-504`   | 실행 `504 UPSTREAM_UNAVAILABLE` |
| `rehearsal-archive-delay`  | 보관함 목록·불러오기·삭제 지연  |
| `rehearsal-archive-error`  | 보관함 목록·불러오기·삭제 `500` |
| `rehearsal-archive-empty`  | 보관함 목록 성공, 빈 목록       |

### 결과 화면 — `/rehearsal/result/1`

| 값                            | 재현 상태                        |
| ----------------------------- | -------------------------------- |
| `result-load-delay`           | 실행 결과 조회 지연              |
| `result-load-error`           | 실행 결과 조회 `500`             |
| `result-graph-delay`          | 그래프 조회 지연                 |
| `result-graph-error`          | 그래프 조회 `500`                |
| `result-delay`                | 경제 이슈 조회 지연              |
| `result-error`                | 경제 이슈 조회 `500`             |
| `result-comparison-delay`     | 비교 조회 지연                   |
| `result-comparison-error`     | 비교 조회 `500`                  |
| `result-comparison-empty`     | 비교 조회 성공, 빈 목록          |
| `result-interpretation-delay` | 해석 조회 지연                   |
| `result-interpretation-error` | 해석 조회 `500`                  |
| `tutor-delay`                 | 튜터 답 지연                     |
| `tutor-fallback`              | 준비된 설명(`TEMPLATE_FALLBACK`) |
| `tutor-disabled`              | 튜터 `404 TUTOR_DISABLED`        |
| `tutor-rate-limited`          | 튜터 `429 TUTOR_RATE_LIMITED`    |
| `tutor-busy`                  | 튜터 `503 TUTOR_BUSY`            |

`result-delay`·`result-error`는 테스트 결과 제출과 결과 화면의 경제 이슈 조회에 함께 쓰입니다. 어느 요청이 영향을 받는지는 시나리오를 붙인 페이지에 따라 달라집니다.

## 시연 절차

### 전략 실험실

1. `npm run dev:mock` 실행 후 목 로그인 → 홈 → 전략 실험실로 이동합니다.
2. 시작일 `2020-01-01`, 종료일 `2025-01-01`, 총 투자금과 현금 `100000`을 입력하고 실행하면 `/rehearsal/result/1`로 이동합니다.
3. 목 결과의 수익률은 시연용 값이며 실제 금융 계산이 아닙니다.

카카오뱅크는 시작일이 `2021-08-06` 이상일 때만 조회됩니다. 선택 후 시작일을 `2020-01-01`로 바꾸면 금액을 유지한 채 재선택 안내와 실행 차단을 확인할 수 있습니다.

금액·최소 기간·지원 기간 정책은 서버가 최종 검증하고, 프론트는 정수·날짜·합계·종목 유효성을 검증합니다. 실행 POST는 자동 재시도하지 않습니다.

### 결과 해석·AI 튜터

- 목 해석은 목 실행 결과(구간 ID 1·2)로 만들고 `capabilities.tutorAvailable`을 켜 둡니다.
- 목 튜터는 실제 AI를 부르지 않고 `Q.EXPECTATION → Q.CHECK → Q.SUMMARY → Q.FREE` 흐름을 정해진 문장으로 재현합니다.
- "사도 돼요?" 같은 조언 요청에는 `TEMPLATE_REDIRECT`로 답합니다.
