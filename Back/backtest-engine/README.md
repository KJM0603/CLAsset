# backtest-engine

클라셋(Classet) 백테스트 계산 엔진. **웹 프레임워크·DB 무의존 순수 Java 21 라이브러리**로,
모든 계산 규칙은 `계산 정책 v1.md`(프로젝트 문서)를 따른다.

- 입력: `BacktestSpec` (투자금·기간·자산별 금액·종목 보유·리밸런싱 정책)
- 출력: `BacktestResult` (일별 가치, 수익률, MDD, 주요 변동 구간·기여, 끝 비중, 리밸런싱 실행일·매매금액) / `BacktestRun` (+같은 조건 비교 최대 4종)
- 데이터 접근: SPI 인터페이스(`PriceProvider`·`TradingCalendar`·`CashRateProvider`)로 주입 — 구현은 호스트(Spring) 몫

## 실행

JDK 21만 있으면 된다 (Gradle은 래퍼가 받아온다).

```bash
./gradlew test
```

> **한글 경로 주의**: 프로젝트 경로에 한글 등 비ASCII 문자가 있으면 Windows에서 Gradle test worker의
> 클래스패스 argfile 인코딩 문제로 테스트가 깨진다. 이 모듈은 그런 경우 빌드 출력을 자동으로
> `%TEMP%/classet-backtest-engine-build`로 옮겨 회피한다 (`build.gradle.kts` 상단 주석 참조).
> 테스트 리포트도 그 위치에 생긴다. ASCII 경로 클론·CI에는 적용되지 않는다.

## 수동 확인용 데모 서버

백필 산출물(`Back/data-backfill/out`)을 물려 **실데이터로 엔진을 돌려보는 로컬 페이지**. JDK 내장 HttpServer만 쓰며 의존성이 없다.

```bash
./gradlew demoServer          # http://localhost:8899
```

Gradle 없이 띄우려면 (빌드 후):

```bash
java -Ddemo.port=8899 -cp "<buildDir>/classes/java/main;<buildDir>/classes/java/demo;<buildDir>/resources/demo" com.classet.engine.demo.DemoServer --data ../data-backfill/out
```

**API v4 계약을 그대로 흉내 낸다** — 이 서버가 곧 Spring 어댑터의 레퍼런스다.

| 엔드포인트 | 대응 | 하는 일 |
| --- | --- | --- |
| `GET /api/rehearsal/asset?type&startDate` | v4 6.1 | `asset_master.data_start ≤ startDate` 필터, 이름순 |
| `POST /api/rehearsal/backtest` | v4 6.2 | 엔진 실행 → 메모리에 Portfolio/Result 저장(비교는 자식 Portfolio), v4 응답 형태 반환 |
| `GET /api/result/graph?portfolioId` | v4 7.4 | 일별 평가금액(원 단위 반올림) — 비교 Portfolio도 조회 가능 |
| `GET /api/result/comparison?portfolioId` | v4 7.2 | 자식 Portfolio 3종 + 비중·결과·구간 |
| `GET /api/meta` | v3.2 4.0 | 지원 기간·금액 정책·격자 단위 (프론트 하드코딩 방지) |

`EngineException`은 `{status, code, message}`(v4 1.2)로 매핑된다 — 화면에서 `AMOUNT_UNIT_VIOLATION`·`AMOUNT_MISMATCH`·`PERIOD_TOO_SHORT`·`UNSUPPORTED_RANGE` 차단을 직접 확인할 수 있다.

경제 이슈는 `MockIssues`의 모의 데이터로 `IssueMatcher` 동작만 보여준다. 실제 이슈는 데이터 담당의 GDELT 산출물로 교체한다.

## 구조

```
com.classet.engine
├── BacktestEngine          파사드: run(spec) / runWithComparisons(spec)
├── api/                    입출력 타입·설정·오류 코드 (record)
├── spi/                    데이터 접근 인터페이스 (호스트가 구현)
└── core/                   계산 로직 (아래 매핑표)
```

## 계산 정책 v1 ↔ 코드 ↔ 테스트 매핑

| 정책 | 내용 | 구현 | 테스트 |
| --- | --- | --- | --- |
| §1 | 요청→실제 기간, 최소 1년(양끝 포함), 지원 범위 | `core.PeriodResolver` | T4, T9 |
| §1 | KRX 축 정렬, ffill ≤ 5거래일, 초과 차단, 신규상장 차단 | `core.SeriesAligner` | T5 |
| §2 | 자산군 4종, 채권·금 대표 시계열 (`EngineConfig`의 assetId) | `core.PortfolioSimulator` | T1, T8 |
| §3 | 현금 이자: 콜금리 1일물(API v6 10.2), act/365, 경과 달력일수, 세전 일복리 | `core.CashSeries` | T2 |
| §4 | 소수 수량 매수후보유, double 계산, 최종 금액만 원 단위 반올림 | `core.PortfolioSimulator`, 파사드 | T1, T8(T10) |
| §4-2 | **정기 리밸런싱(v1.3)**: 없음·분기·연. 실행일 = 실제 시작일 + k×주기(개월) 이상인 첫 거래일, 시작·종료일 제외. 실행일마다 직전 총액을 초기 비중(요청 금액 비율)으로 재배분, 주식 자산군 내부는 매수후보유, 수수료·세금 0. 결과에 실행일·누적 매매금액(Σ\|순유입\|/2). 없음이면 v1.2와 비트 단위 동일 | `core.RebalanceSchedule`, `core.PortfolioSimulator.simulate` | T15 |
| §4 | 금액 규칙: 만원 단위, 10만~10억, 합계=투자금, 0원 이상 | `core.SpecValidator` | T9 |
| §4 | 반올림 규칙 A·B·C: 자산군 평가금 합=총액, 비중 합=1, 일별 곡선 양 끝단 일치 | `core.Rounding` | T12, T8 |
| §4 | 기간 끝 자산군별 비중·수익률·평가금 (ERD `result_asset_ratio`) | 파사드 `buildResult` | T1, T2, T8 |
| §5 | 누적 수익률, MDD(peak~trough), 20거래일 롤링 | `core.Metrics` | T1, T7 |
| §5 | 구간 병합(겹침 합집합·types·최대 3) | `core.IntervalMerger` | T6 |
| §5 | 기여 = 시작 비중 × 구간 수익률, 0원 자산 기여 0·수익률 null | `core.ContributionCalc` | T3, T1 |
| §5 | 리밸런싱 포함 구간(v1.3): 수익률 = 자산군 정규화 경로 비율(가격 수익률), 기여 = (끝값 − 시작값 − 구간 내 순유입) ÷ 구간 시작 총액. Σ기여 = 구간 수익률 유지 | `core.ContributionCalc` (flows 오버로드) | T15 |
| §6 | 격자 5%p(1,771조합), **사용자 기준선 제약 비교 3종**(v1.2): 내 낙폭 이하 최대 수익 `SAME_RISK_MAX_RETURN` · 내 수익률 이상 최소 낙폭 `SAME_RETURN_MIN_RISK` · 가장 적게 바꿔서 나보다 나은 `NEAREST_BETTER`. 사용자보다 엄격히 나은 조합이 없으면 유형 생략(0~3개). 동률 = L1 최소→사전순 | `core.GridComparator` | T8 |
| §6 | 무제약 최댓값(v1.1 `MAX_RETURN`·`MIN_MDD`·`MDD_DEFENSE`)은 매수후보유 가치가 비중의 선형 결합이라 항상 한 자산 100%(꼭짓점) → 폐기. enum 상수는 저장 데이터 호환용으로만 남김 | `api.ComparisonType` | T8 |
| §6 | v1.3: 격자 조합도 사용자와 같은 리밸런싱 주기로 시뮬레이션(세그먼트 재정규화 경량 경로 `totalPath`). `REBALANCING_TOGGLE` = 같은 배분·기간·종목에 정책만 반대(없음↔분기, 연→없음), 항상 1개 생성 | `core.GridComparator`, 파사드 | T15, T8, PerfSmoke |
| §6 | **주식 0원이면 격자도 주식 0% 고정(231조합)** — 같은 주식 구성 부재 | `core.GridComparator` | T8 |
| §6 | 비교 입력 복원: `ComparisonResult.spec`(자산군 합=총액, 종목은 사용자 비율대로 원 단위 배분) · `holdingAmounts()` | 파사드 `comparisonSpec` | T13 |
| Chapter 3 | 같은 종목 구성·기간에서 고정 자산군 배분 여러 개를 한 번의 데이터 조회로 계산. 종목 내부 상대 비율을 자산군 금액에 직접 적용하며 중간 종목 금액을 먼저 원 단위로 반올림하지 않음 | 파사드 `runFixedAllocations` | T14 |
| §11 | 계산 정책 버전은 실행 설정에 포함. 기본 `calc-policy-v1.3`, Chapter 3 단기 기간 `calc-policy-v1.3-chapter3-short-period`. v1.2 = 비교 기준 교체, v1.3 = 정기 리밸런싱·기여 재정의·토글 비교(리밸런싱 없음 입력의 결과는 v1.2와 동일) | `api.EngineConfig` | T13, T14 |
| — | 성능: 2,900거래일 + 격자 + 비교 최대 4종 < 1초 (실측 매수후보유 ~26ms, 분기 리밸런싱 ~51ms) | 전체 | PerfSmoke |

미결 파라미터는 `EngineConfig.defaults()`에 기본값으로 들어 있다:
ffill 한도 5거래일, 격자 5%p, 지원 기간 2015-03-01~2026-07-31. 팀 확정 시 이 값만 바꾼다.

## 반올림은 엔진이 확정한다

DB에 들어가는 값의 반올림은 `core.Rounding` 한 곳에서만 한다. 어댑터가 각자 반올림하면
자산군 네 개의 합이 총액과 1~3원 어긋나 화면에서 숫자가 맞지 않기 때문이다.

| 값 | 규칙 |
| --- | --- |
| 최종·자산군·일별 평가금 | `Rounding.won` (원 단위). 자산군 합 = 총액, 일별 곡선 첫날 = 투자금 / 마지막날 = 최종 평가금 |
| 자산군 종료 비중 | `Rounding.shares` (소수 8자리). 합 = 1, `BigDecimal.valueOf(v).setScale(8)`이 무손실 |
| 수익률·MDD | 엔진은 원시 double. 어댑터에서 `BigDecimal.valueOf(d).setScale(8, HALF_UP)` — `new BigDecimal(double)`은 쓰지 않는다 |
| 표시 반올림(소수 1자리 등) | 프론트 몫 |

미투자 자산군의 수익률(`AssetOutcome.returnRate`, `AssetContribution.intervalReturn`)은 `Double`이고 **null**이다.
0%가 아니라 정의 불가라는 뜻이며, 계산 실패나 가격 결측을 숨기는 데 쓰지 않는다(결측 초과는 실행 자체가 차단된다).

`runFixedAllocations`는 종목별 상대 비율을 유지한 채 각 실행의 자산군 금액에 직접 곱한다.
따라서 종목별 비교 금액을 먼저 원 단위로 반올림했던 경로와는 최종 평가금이 소수 원 수준에서 달라질 수 있지만,
중간 반올림을 없앤 현재 값이 계산 정본이다. 자산군 합계와 일별 곡선의 양 끝단은 위 반올림 규칙을 그대로 만족한다.

## 엔진이 하지 않는 것

- SAVED 비교(같은 기간 저장 전략): DB 조회가 필요 — 서비스 레이어 몫
- 상장폐지 처리: MVP 미지원(현재 상장 종목만) — 계산 정책 §7
- 영속화: Portfolio/Result/ResultInterval 저장은 Spring 어댑터 몫
- 비교 자식의 `calculation_ms`: 격자·비교 3종은 부모 실행 1회에서 나오므로 자식은 NULL
- `financialDataVersion`·`issueDataVersion`: DB(`data_version`·이슈 활성 버전)에서 읽는 값이라 호스트 몫. 엔진은 `calculationPolicyVersion`만 준다

## 호스트가 Result·Portfolio를 저장할 때 읽는 값

| 저장 대상 | 엔진 값 |
| --- | --- |
| 사용자 Result | `run.user()` (finalValue·returnRate·maxDrawdown·intervals·endAssets·dates/dailyValues) |
| `result.calculation_policy_version` | `run.calculationPolicyVersion()` — 문자열을 서비스에 적지 않는다 |
| 비교 자식 Portfolio 금액 | `c.spec()` — `bondAmount/goldAmount/cashAmount`, 종목은 `c.holdingAmounts()`(assetId → 원). 만원 단위가 아닐 수 있다 |
| 비교 자식 Result | `c.result()` — `c.spec()`을 그대로 실행한 결과와 같다 (T13) |

## Spring 통합

1. ✅ 앱 `Back/settings.gradle`의 `includeBuild('backtest-engine')` 복합 빌드로 편입했다 (S15P21A607-85).
   앱 의존 `com.classet:backtest-engine`이 이 빌드로 치환되고, 앱의 `gradlew test`가 이 모듈의 테스트도 함께 돌린다.
   Docker 이미지 빌드는 앱 루트 래퍼(8.14.4)가 맡으므로 이 디렉터리의 래퍼는 단독 실행용이다.
   앱 쪽 연결점은 `com.classet.calculation.config.EngineConfiguration`(`EngineConfig` 빈)이다.
2. ✅ DB 기반 SPI 3종을 `com.classet.calculation.spi`에 구현했다 (S15P21A607-85, JdbcTemplate).
   `JdbcPriceProvider`(daily_price 기간 한정 일괄 조회)·`JdbcTradingCalendar`(trading_calendar 3쿼리)·
   `JdbcCashRateSnapshotLoader` → `CashRateSnapshot`(cash_rate 전체를 실행마다 한 번 읽어 직전 고시금리 조회,
   31일 넘는 결측은 `INCOMPLETE_DATA`). `BacktestEngineFactory.create()`가 이 셋을 물린 엔진을 요청마다 만든다.
3. `POST /api/rehearsal/backtest` 요청 → `BacktestSpec` 매핑 → `engineFactory.create().runWithComparisons()` → 응답·영속화 — 후속(리허설 실행 서비스)
