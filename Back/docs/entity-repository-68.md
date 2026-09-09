# S15P21A607-68 · Portfolio·StockAsset·Result Entity와 Repository

## 구현 범위

V1의 `portfolio`, `stock_asset`, `result`를 JPA Entity로 연결하고, V3 결과 상세 5개 Entity를 포함한
저장·조회 Repository를 제공한다. API Controller, 사용자 인증 주입, 엔진 호출과 대량 배치 저장은 후속 티켓 범위다.

## 보관함 상태 계약

리허설 실행 시 생성한 Portfolio를 그대로 보관함에 사용한다.

- 실행 직후에는 `is_saved = false`, `title = null`, `saved_at = null`이다.
- 저장하면 같은 Portfolio ID에 제목과 저장 시각을 기록하고 `is_saved = true`로 바꾼다.
- 보관함에서 제외하면 같은 행의 `is_saved`만 false로 바꾸며 Portfolio와 Result는 유지한다.
- 같은 실행을 재저장해도 Portfolio가 추가되지 않고 제목과 저장 시각만 갱신된다.
- 비교 자식 Portfolio는 보관함에 저장할 수 없다.

이 계약은 API 명세서 v6의 실행·저장·삭제 흐름과 일치한다.

## 실행 메타데이터

V4 마이그레이션은 Result에 API 명세서 v6이 요구하는 금융 데이터, 계산 정책, 경제 이슈 데이터 버전을 추가한다.
새 Result는 금융 데이터와 계산 정책 버전을 요구한다. 경제 이슈 데이터 버전은 활성 버전이 없으면 NULL로 생성하며,
최초 이슈 조회 시점의 활성 버전으로 한 번만 고정한다. 기존 Result는 당시 버전을 추정할 수 없으므로 세 컬럼 모두
DB에서 NULL을 허용한다.

DB에는 수익률과 비중을 소수 8자리로 보존한다.
DB와 API 자산군 값은 `STOCK / BOND / GOLD / CASH`를 사용한다.

## 검증

`ClassetApplicationTest`는 PostgreSQL 17과 Flyway를 사용해 다음을 확인한다.

- V1~V4 적용과 Hibernate 스키마 검증
- 신규 Entity와 기존 결과 상세 Entity의 Repository 저장·재조회
- 종목 코드 앞자리 0, 수치 정밀도와 Result 데이터 버전 보존
- 경제 이슈 데이터 버전의 nullable 생성과 최초 1회 고정
- 보관함 저장·제외·재저장 시 같은 Portfolio와 Result 유지
- 사용자별 저장 목록에서 비교 자식 제외
