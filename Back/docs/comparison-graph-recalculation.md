# 비교 Portfolio 그래프 재계산

## 목적

비교 Portfolio의 `result_daily_value`를 저장하지 않아도 기존
`GET /api/result/graph?portfolioId={portfolioId}` 응답을 제공하기 위한 재계산 경로다.
API 요청·응답 형식은 바꾸지 않는다.

이 문서는 S15P21A607-183의 조회 경로와 S15P21A607-184의 저장 정책을 설명한다.

## 저장 규칙

- 원본 Portfolio의 `result_daily_value`는 백테스트 실행 트랜잭션에서 저장한다.
- 비교 Portfolio는 Portfolio, StockAsset, Result, 자산군별 결과와 구간 분석을 저장한다.
- 비교 Result의 `result_daily_value`는 저장하지 않는다.
- 기존 비교 Result에 이미 저장된 일별 값은 삭제하지 않는다.

따라서 비교 결과가 세 개인 실행도 `result_daily_value`에는 원본 시계열 한 벌만 추가된다.

## 조회 규칙

1. `result_daily_value`가 있으면 기존 저장값을 검증해 반환한다.
2. 일별 값이 완전히 비어 있고 비교 Portfolio이면 재계산한다.
3. 원본 Portfolio의 일별 값이 비어 있으면 `RESULT_GRAPH_DATA_UNAVAILABLE`을 반환한다.
4. 일부 일별 값만 있거나 저장값의 경계 날짜·최종 금액이 맞지 않으면 데이터 손상으로 보고
   재계산하지 않는다.

기존 비교 결과는 저장값을 계속 사용하고, S15P21A607-184 적용 뒤 생성한 비교 결과는 재계산 경로를 탄다.
재계산한 일별 값은 DB에 다시 저장하지 않는다.

## 입력 복원

비교 그래프는 비교 Portfolio 자체의 반올림된 종목별 금액으로 다시 실행하지 않는다.
최초 비교 계산과 같은 결과를 만들기 위해 다음 두 입력을 조합한다.

- 종목 구성과 종목별 비율: 부모인 원본 Portfolio의 `stock_asset`
- 자산군별 금액: 비교 Portfolio의 주식·채권·금·현금 금액
- 리밸런싱 정책(계산 정책 v1.3): **비교 Portfolio 자신의** `portfolio.rebalancing`. 격자 3종은 부모와 같지만
  `REBALANCING_TOGGLE`은 부모와 반대 정책이므로 부모 값을 쓰면 안 된다. 그래서 `validateFamily`는 정책 일치를 검사하지 않는다

`stock_asset.symbol`은 현재 `asset_master`에서 엔진용 `asset_id`로 변환한다. 저장된 ETF/STOCK 유형과
현재 마스터 유형이 다르거나 종목을 찾을 수 없으면 재계산을 중단한다.

복원한 원본 `BacktestSpec`과 비교 자산군 금액 하나를 기존
`BacktestEngine.runFixedAllocations()`에 전달한다. 엔진 모듈과 계산 규칙은 변경하지 않는다.

## 재현성 차단 조건

현재 DB는 금융 데이터 과거 버전을 선택해 조회할 수 없으므로, 아래 조건을 모두 만족할 때만 재계산한다.

- 저장된 `Result.financialDataVersion`과 현재 `data_version.financial_data_version`이 같다.
- 저장된 `Result.calculationPolicyVersion`과 현재 엔진 계산 정책 버전이 같다.
- 부모와 비교 Portfolio의 총액·요청 시작일·요청 종료일이 같다.
- 재계산 실제 시작일·종료일이 저장된 Result와 같다.
- 재계산 최종 평가금액과 일별 시계열의 마지막 원 단위 값이 저장된 `finalValue`와 같다.
- 시계열 날짜가 중복 없이 오름차순이고 평가금액이 유한한 0 이상의 값이다.

하나라도 만족하지 않으면 현재 데이터로 다른 그래프를 만들어 반환하지 않고
`RESULT_GRAPH_DATA_UNAVAILABLE`을 반환한다.

## 배포와 롤백

S15P21A607-183의 재계산 경로가 포함된 상태에서 S15P21A607-184가 비교 일별 값 저장을 중단한다.
184 적용 이후 생성된 비교 결과에는 저장 시계열이 없으므로, 애플리케이션을 롤백할 때도 183이 포함된
버전 이상을 사용해야 한다.

기존 비교 `result_daily_value`는 이 작업에서 삭제하지 않는다. 과거 행 정리는 조회 성능과 롤백 기간을
확인한 뒤 별도 작업으로 진행한다.

## 검증 기준

- 저장된 원본·비교 그래프 조회는 기존 동작과 같다.
- 일별 값이 없는 비교 결과는 같은 `portfolioId`, `resultId`, 날짜 범위와 최종 평가금액을 반환한다.
- 재계산 요청은 Portfolio, Result, `result_daily_value`를 생성하거나 변경하지 않는다.
- 금융 데이터 또는 계산 정책 버전이 다르면 재계산하지 않는다.
- 비교 결과가 세 개여도 실행당 일별 값 저장 호출은 원본 한 번뿐이다.
