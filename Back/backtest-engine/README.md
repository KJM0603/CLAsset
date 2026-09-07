# backtest-engine

클라셋(Classet) 백테스트 계산 엔진. **웹 프레임워크·DB 무의존 순수 Java 21 라이브러리**로,
모든 계산 규칙은 `계산 정책 v1.md`(프로젝트 문서)를 따른다.

- 입력: `BacktestSpec` (투자금·기간·자산별 금액·종목 보유)
- 출력: `BacktestResult` (일별 가치, 수익률, MDD, 주요 변동 구간·기여, 끝 비중) / `BacktestRun` (+같은 조건 비교 3종)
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
| §3 | 현금 이자: CD91, act/365, 경과 달력일수, 세전 일복리 | `core.CashSeries` | T2 |
| §4 | 소수 수량 매수후보유, double 계산, 최종 금액만 원 단위 반올림 | `core.PortfolioSimulator`, 파사드 | T1, T8(T10) |
| §4 | 금액 규칙: 만원 단위, 10만~10억, 합계=투자금, 0원 이상 | `core.SpecValidator` | T9 |
| §5 | 누적 수익률, MDD(peak~trough), 20거래일 롤링 | `core.Metrics` | T1, T7 |
| §5 | 구간 병합(겹침 합집합·types·최대 3) | `core.IntervalMerger` | T6 |
| §5 | 기여 = 시작 비중 × 구간 수익률, 0원 자산 기여 0 | `core.ContributionCalc` | T3 |
| §6 | 격자 5%p(1,771조합), 승자 3종, 동률 = L1 최소→사전순 | `core.GridComparator` | T8 |
| §6 | **주식 0원이면 격자도 주식 0% 고정(231조합)** — 같은 주식 구성 부재 | `core.GridComparator` | T8 |
| — | 성능: 2,900거래일 + 격자 + 비교 3종 < 1초 (실측 ~25ms) | 전체 | PerfSmoke |

미결 파라미터는 `EngineConfig.defaults()`에 기본값으로 들어 있다:
ffill 한도 5거래일, 격자 5%p, 지원 기간 2015-02-01~2026-07-31. 팀 확정 시 이 값만 바꾼다.

## 엔진이 하지 않는 것

- SAVED 비교(같은 기간 저장 전략): DB 조회가 필요 — 서비스 레이어 몫
- 표시 반올림(소수 1자리 등): 프론트 몫. 엔진은 원시 double을 반환
- 상장폐지 처리: MVP 미지원(현재 상장 종목만) — 계산 정책 §7
- 영속화: Portfolio/Result/ResultInterval 저장은 Spring 어댑터 몫

## Spring 통합 (예정)

1. 앱의 `settings.gradle.kts`에 `includeBuild("../backtest-engine")` 또는 멀티모듈 편입
2. JPA 기반으로 SPI 3종 구현 (`daily_price`·`trading_calendar`·`cash_rate` 테이블 → 계산 정책 §8 데이터 계약)
3. `POST /api/rehearsal/backtest` 요청 → `BacktestSpec` 매핑 → `runWithComparisons()` → 응답·영속화
