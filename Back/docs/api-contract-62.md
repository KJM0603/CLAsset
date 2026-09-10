# S15P21A607-62 · 리허설·결과 API DTO와 요청 검증

## 범위

API 명세서 v4의 리허설·결과·보관함 입출력 모델, 데이터 조회 없이 가능한 입력 검증, 도메인 오류 코드를 구현했다.
기존 controller/service/dto/repository/domain 구조를 유지하며 dto, service, exception에만 운영 클래스를 추가한다.

이 티켓은 API 연결 전 준비 작업이다. 최신 dev에 계산 엔진과 결과 상세 Entity/Flyway가 들어왔지만,
실제 Controller, 인증·소유권 확인, Repository, 계산 엔진 호출, 데이터 조회, 저장/배치 처리 코드는
후속 티켓에서 연결한다.
테스트의 /api/contract-probe/* 경로는 src/test 안에만 있고 배포되지 않는다.

## 요청과 검증

| 대상 | 클래스 | 적용 방법 |
| --- | --- | --- |
| 종목 조회 Query | rehearsal.dto.AssetQueryRequest | Controller에서 @Valid @ModelAttribute로 바인딩 |
| 백테스트 Body | rehearsal.dto.BacktestRequest | Controller에서 @Valid @RequestBody, Service 시작 시 BacktestRequestValidator.validate(request) |
| ETF/종목 투자 항목 | rehearsal.dto.InvestedAssetRequest | BacktestRequest 내부 목록에 중첩 검증 |
| 전략 저장 Body | result.dto.SavePortfolioRequest | Controller에서 @Valid @RequestBody로 바인딩 |

BacktestRequestValidator는 생성자 주입으로 사용한다. validate(request)가 정상 종료하면
필수값·금액 부호·날짜 순서·금액 합계를 통과한 것이다.
Controller를 거치지 않는 Service 호출에도 구조 검증이 적용된다.

현재 검사하는 규칙:

- totalAmount는 양수, 자산별 amount와 bondAmount/goldAmount/cashAmount는 0 이상.
- etf/stocks는 필수 배열이다. 빈 배열은 가능하지만 null 배열, null 원소는 거절한다.
- code는 공백이 아닌 JSON 문자열이다. 길이·숫자 전용 규칙을 임의로 제한하지 않는다.
- 금액은 원 단위 Long이다. 소수·문자열·boolean을 정수로 자동 변환하지 않으며 Long 범위 초과도 거절한다.
- Body 날짜는 YYYY-MM-DD 형식의 유효한 날짜여야 한다.
- startDate가 endDate보다 늦으면 거절한다.
- 모든 자산 투자금 합계가 totalAmount와 같아야 한다. Math.addExact로 합계 오버플로를 거절한다.
- 저장 요청에는 portfolioId와 공백이 아닌 문자열 title이 필요하다. 제목을 자동으로 자르거나 trim하지 않는다.
- AssetQueryRequest.type은 ETF 또는 STOCK이다. 실제 지원 종목/기간은 조회 Service가 검증한다.

이번 사전 검증기에서 중복 구현하지 않는 실행 검증:

- 엔진 `EngineConfig.defaults()`의 기본 금액 정책은 10만~10억원, 1만원 단위다.
- 엔진은 최소 1년과 기본 지원 기간 2015-03-01~2026-07-31을 검증한다.
- 종목 개수/코드 중복 처리, 지원 종목/유형/과거 거래 가능 여부, 가격 결측은
  종목 조회 Service·SPI·엔진 연결 단계에서 검증한다.
- 저장 제목 길이·공백 정규화 정책

금액·기간 정책값은 엔진 설정으로 변경될 수 있으므로 DTO에 숫자를 다시 하드코딩하지 않는다.
후속 Service가 요청을 `BacktestSpec`으로 바꾸어 엔진을 호출하면 엔진 검증이 최종 적용된다.

금액의 소수·문자열 거절은 각 DTO의 JsonDeserialize에만 적용하므로 다른 담당자 API의 Jackson 설정을 바꾸지 않는다.
ID가 존재하는지와 누구 소유인지는 후속 Service가 판단한다.

## 응답 DTO 매핑

| API | 응답 |
| --- | --- |
| GET /api/rehearsal/asset | List<AssetResponse> |
| POST /api/rehearsal/backtest | ExecutionResultResponse |
| GET /api/result/load | ExecutionResultResponse |
| GET /api/result/comparison | ResultComparisonResponse |
| GET /api/result/graph | ResultGraphResponse |
| PUT /api/result/save | SavePortfolioResponse |
| GET /api/archive/list | ArchiveListResponse |
| GET /api/archive/load | ArchiveLoadResponse |
| GET /api/archive/detail | ArchiveDetailResponse |
| PUT /api/archive/delete | ArchiveDeleteResponse |

- 성공 응답에는 data 래퍼를 추가하지 않는다.
- 실행/재조회는 최상위에 resultId가 있고 내부 result에는 없다.
- 비교/보관함 상세는 내부 result에 resultId가 있으므로 ResultDetailResponse를 사용한다.
- PortfolioAssetResponse는 ETF와 STOCK에서 code/name/amount를, BOND/GOLD/CASH에서 type/amount를 표현한다.
  null일 때 생략하는 필드는 code/name 두 필드뿐이다.
- 요청/평가 금액은 Long, 비중·수익률·MDD·기여도는 BigDecimal이다. DTO에서 반올림하지 않는다.
- 초기 비중과 종료 비중은 같은 AssetRatioResponse 타입을 사용하되 Service에서 의미를 구별해야 한다.
  이 응답의 STOCK은 ETF+단일종목 자산군이다.
- ResultIntervalResponse는 복수 구간 유형을 표현하며 비교에서도 assets 상세를 포함한다.
- ResultComparisonResponse는 MAX_RETURN/MIN_MDD/MDD_DEFENSE/SAVED를 표현한다.
  SAVED 생성·연결 정책과 비교 생성 시점은 후속 작업이다.
- savedAt은 API v4 예시의 오프셋 없는 날짜·시각에 맞춰 LocalDateTime이다.
  DB Instant를 이 값으로 변환할 시간대는 저장 API 연동 전 합의해야 한다.
- 아직 미측정인 수익률을 입력받아도 DTO는 0으로 바꾸지 않는다.
  미투자 자산 returnRate의 최종 null 계약은 계산 담당자·프론트와 확인한다.
- graph의 날짜 정렬·중복 방지·마지막 금액과 finalValue 일치는 실제 엔진/저장 연동 때 보장한다.
  DTO는 계산 결과를 임의로 정렬·수정·재계산하지 않는다.

DTO 안의 enum은 외부 API 표현용이다. Entity/엔진 enum에 의존하지 않으며, 후속 변환은 Service에서 연결한다.
별도 mapper/spi 패키지나 라이브러리는 추가하지 않았다.

## 오류 연결

기존 BusinessException과 GlobalExceptionHandler를 그대로 사용한다.

| ErrorCode 클래스 | 용도 |
| --- | --- |
| rehearsal.exception.RehearsalErrorCode | 날짜 순서/합계/오버플로의 INVALID_REQUEST, 시작일 종목 사용 불가 |
| rehearsal.exception.PortfolioErrorCode | Portfolio 404/403, 저장/미저장 409 |
| result.exception.ResultErrorCode | Result 404, 그래프 불가 500 |

날짜/합계 오류는 enum 이름과 관계없이 외부 code를 INVALID_REQUEST로 반환한다.
PORTFOLIO_ALREADY_REMOVED는 삭제 API의 메시지를 위한 내부 enum이며 외부 code는 명세대로 PORTFOLIO_NOT_SAVED이다.
소유권 판정이나 엔진 예외 변환 자체는 아직 구현하지 않았다.

## 검증과 다음 작업

DB 없이 이번 계약만 확인하려면 Back에서:

```powershell
.\gradlew.bat test --tests '*BacktestRequestValidatorTest' --tests '*RehearsalRequestContractTest' --tests '*ApiV4ResponseContractTest' --no-daemon
```

Docker가 실행 중이면 기존 PostgreSQL/Flyway 검증을 포함해:

```powershell
.\gradlew.bat test bootJar --no-daemon
```

fixtures에는 API v4의 리허설·결과·보관함 예시 JSON을 보관한다.
비교 예시의 생략된 구간 자산 배열만 구조 검증용으로 보완했다.
fixture 숫자는 실제 엔진의 정답으로 사용하지 않는다.

최신 dev 확인 후 연결 순서:

1. 앱 Gradle에서 독립 모듈 `backtest-engine`을 의존하도록 연결한다.
2. `BacktestRequest.startDate/endDate`를 `BacktestSpec.requestedStart/requestedEnd`로,
   각 `InvestedAssetRequest(code, amount)`를 `Holding(assetId, amount)`로 변환한다.
3. 동욱 인증에서 userId를 받아 Controller → Service로 전달한다.
4. Service에서 `BacktestRequestValidator`를 호출하고 종목의 존재·유형을 확인한 뒤
   `BacktestEngine.runWithComparisons()`를 실행한다.
5. JPA 기반 SPI 3종(`PriceProvider`, `TradingCalendar`, `CashRateProvider`)을 연결한다.
6. `BacktestRun.user()`와 비교 결과를 Entity에 저장하고 기존 응답 DTO로 변환한다.
   엔진의 `double` 비율은 엔진 README의 규칙대로 DB 경계에서 `BigDecimal` 소수 8자리로 바꾼다.
7. 실제 API 테스트에 fixture를 재사용하되 소유권·트랜잭션·그래프 불변식은 별도 검증한다.

## 리허설·결과·보관함 Javadoc 작성과 로컬 생성

이번 티켓의 운영 소스 27개 파일에 있는 클래스, record 컴포넌트, 중첩 타입, enum 값,
직접 작성한 공개 생성자·메서드에 Javadoc을 추가했다. 팀 전체의 필수 규칙을 추가한 것은 아니다.

- 클래스: 역할과 사용 위치, 다른 계층이 보장해야 할 조건을 설명한다.
- record: 클래스 주석의 @param으로 필드 의미, 원 단위/소수 비율, null·빈 목록 의미를 설명한다.
- 메서드: 입력·반환 의미와 예외 조건을 @param, @return, @throws로 설명한다.
- 코드만 읽어도 명확한 동작을 반복 설명하기보다 계약·단위·검증 경계·설계 이유를 적는다.
- 로직이나 계약이 바뀌면 같은 MR에서 관련 주석도 갱신한다.
- 생성된 HTML은 build/ 아래의 로컬 산출물이며 Git에 커밋하지 않는다.
  공유할 것은 .java의 주석과 이 생성 방법이다. CI 문서 검사나 GitLab Pages 게시는 별도 팀 논의 대상이다.

Back에서 다음 명령으로 HTML을 생성한다.
현재 Windows 한글 경로에서는 Gradle의 기본 file.encoding=COMPAT와 Javadoc 사이에
경로 인코딩 차이가 있어, 문서 생성에 한해 Gradle JVM을 UTF-8로 실행한다.
기존 gradle.properties나 테스트 설정을 변경할 필요는 없다.

```powershell
.\gradlew.bat javadoc --no-daemon '-Dorg.gradle.jvmargs=-Xmx1g -Dfile.encoding=UTF-8'
```

생성 후 Back/build/docs/javadoc/index.html을 브라우저에서 연다.
기존 공통 코드에는 주석 누락 경고가 남아 있지만 이번 티켓 소스의 Javadoc은 경고 없이 생성된다.
문서 생성은 주석 문법과 링크를 검사하며, 실제 API 연동 테스트를 대신하지 않는다.
