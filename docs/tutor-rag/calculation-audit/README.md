# 배당·수수료 계산 경로 점검

2026-09-22. **저장소 코드와 로컬 합성 테스트 점검 완료 / 특정 운영 실행의 데이터 검증은 미완료.**

현재 서비스의 Java 엔진은 입력 가격 시계열의 변화를 계산하며, 주식 배당·ETF 분배금을 별도로 지급하거나 재투자하지 않는다. 매매수수료·세금도 별도로 차감하지 않는다. 저장소의 주식·ETF 가격 계약은 배당 미포함 수정종가다. 반면 채권 입력은 총수익지수를 의도하고, 현금은 금리로 이자를 계산한다. 따라서 포트폴리오 전체를 무조건 “배당 포함 총수익” 또는 “이자까지 전부 제외”라고 설명하면 안 된다.

**이 결론은 현재 체크아웃의 코드에 대한 것이다. 특정 보관 결과나 운영 DB의 가격 행까지 확인한 것으로 확대하지 않는다.**

## 실제 연결 경로

```mermaid
flowchart LR
  A[백필: 주식·ETF Close / 채권 총수익지수 / 금 가격] --> B[daily_price.csv]
  B --> C[daily_price.close_adj]
  C --> D[JdbcPriceProvider]
  D --> E[Java BacktestEngine]
  F[현금 금리 스냅샷] --> E
  E --> G[챕터 3 · 전략실험실]
  H[Python 배당락일 재투자 모듈] --> I[단일 종목 총수익지수 파일]
```

마지막 Python 경로는 확인한 서비스 반입·실행 코드에 연결되어 있지 않다. 파일을 만들 수 있다는 사실과 서비스가 그 파일로 계산한다는 사실은 다르다.

## 항목별 판정과 근거

| 항목 | 코드에서 확인한 내용 | 근거 |
| --- | --- | --- |
| 주식·ETF 원천 | `FinanceDataReader.DataReader`의 `Close`를 그대로 읽는다. 배당 원장을 결합하는 코드는 없다. 실제 공급자 Close의 의미·기업행위 완전성을 이번 점검에서 외부 원문으로 재인증하지는 않았다 | [stocks.py](../../../Back/data-backfill/collectors/stocks.py:12) |
| DB 반입 | CSV 열을 `close_adj`로 적재한다. 스키마 주석은 분할·병합 조정, 배당 미포함으로 정의한다. 열 이름이나 주석만으로 실제 가격의 의미가 검증되는 것은 아니다 | [반입 SQL](../../../Back/data-backfill/load/load-prices.sql:28), [가격 계약](../../../Back/src/main/resources/db/migration/V2__price_data_contract.sql:51) |
| 주식·ETF 계산 | 투자금에 `가격[t] / 가격[시작]`을 적용한다. 배당 사건 입력이 없으므로 배당락 하락을 스스로 보정하지 않는다 | [PortfolioSimulator](../../../Back/backtest-engine/src/main/java/com/classet/engine/core/PortfolioSimulator.java:103) |
| 수수료·세금 | 초기 평가와 리밸런싱에서 별도 차감이 없다. 리밸런싱은 총액을 목표 비중대로 재분배하며 매매금액은 따로 기록만 한다 | [리밸런싱 계산](../../../Back/backtest-engine/src/main/java/com/classet/engine/core/PortfolioSimulator.java:188) |
| 채권 | 수집기가 `tot_earng_idx` 필드를 선택한다. 엔진은 이 입력 지수의 비율을 사용하며 이자를 다시 가산하지 않는다 | [ktb_index.py](../../../Back/data-backfill/collectors/ktb_index.py:39), [지수 정규화](../../../Back/backtest-engine/src/main/java/com/classet/engine/core/PortfolioSimulator.java:115) |
| 현금 | 직전 거래일 연율 금리와 거래일 사이 경과 달력일수를 적용한다. 별도 세금 차감은 없다 | [CashSeries](../../../Back/backtest-engine/src/main/java/com/classet/engine/core/CashSeries.java:20) |
| 챕터 2 | 실가격 백테스트가 아니라 교육용 자산군 반응표에 비중을 가중한다. 실제 배당 포함 수익률로 부르면 안 된다 | [Chapter2PracticeService](../../../Back/src/main/java/com/classet/learning/chapter2/service/Chapter2PracticeService.java:27) |
| 챕터 3·전략실험실 | 동일한 DB 가격 공급자와 엔진을 사용한다. 챕터 3은 단기 실행 설정만 분기한다 | [엔진 팩토리](../../../Back/src/main/java/com/classet/calculation/BacktestEngineFactory.java:34), [챕터 3 실행](../../../Back/src/main/java/com/classet/learning/service/Chapter3BacktestExecutor.java:53), [전략실험실 실행](../../../Back/src/main/java/com/classet/rehearsal/service/BacktestService.java:76) |

“수수료 0”은 **시뮬레이터가 매매수수료·세금을 별도로 차감하지 않는다**는 뜻이다. ETF 가격·순자산가치에 이미 반영될 수 있는 상품 보수나 원천 가격에 내재한 비용까지 모두 0이라고 증명한 것은 아니다. 또한 엔진은 종료일 평가액을 계산하며 실제 매도 결제·매도 세금을 모델링하지 않는다.

## 별도 Python 모듈

[total_return.py](../../../AI/data-pipeline/classet_data/total_return.py:98)는 검토된 원종가·배당락 이벤트·기업행위 자료를 받아 다음 수익배수를 계산한다.

`분할비율 × (당일 원종가 + 분할 후 주식 기준 배당) / 전일 원종가`

배당락일 종가 재투자, 소수 수량 허용, 시작일 배당 권리 제외, 지급일 중복 가산 방지, 수수료·세금 0 정책이다. 기존 테스트 10개로 배당락·분할·중복·자료 누락 처리 등을 확인했다. 출력도 `SINGLE_EQUITY_SERIES_ONLY`, `portfolioReady=false`라고 명시한다. [준비 상태 검사](../../../AI/data-pipeline/classet_data/finance_readiness.py:104)는 금융 버전 배포 검증 부족 상태를 별도로 남긴다.

추가 발견: [AI 로컬 미리보기 메타데이터](../../../AI/data-pipeline/classet_data/server.py:25)는 `TOTAL_RETURN`, `CASH_DIVIDEND_REINVESTED`를 고정 표기한다. 이 값은 실제 자료 준비와 Java 서비스의 적용 여부를 증명하지 않는다. **이 표기를 운영 실행의 배당 반영 근거로 사용하지 않아야 한다.** 이번 단계는 점검이므로 이 메타데이터와 서비스 동작을 변경하지 않았다.

## 실행한 검증

신규 [T16PricePolicyAuditTest](../../../Back/backtest-engine/src/test/java/com/classet/engine/T16PricePolicyAuditTest.java) 3개를 추가했다. 모두 합성 데이터이며 실제 종목 수익률이 아니다.

| 실험 | 확인 결과 |
| --- | --- |
| 주식·ETF 가격 100 → 90, 초기 100만 원 | 둘 다 최종 90만 원 / −10%. 배당 자동 가산 없음 |
| 이미 산출된 총수익지수 1 → 1 입력 | 최종 100만 원 / 0%. 엔진은 입력 지수를 그대로 사용 |
| 주식·채권 50:50, 주식 가격 두 배 후 재배분 | 직전·직후 총액 150만 원, 누적 매매금액 25만 원. 매매금액을 비용으로 차감하지 않음 |

- 엔진 전체: **58개 통과, 실데이터 CSV 조건 테스트 1개 건너뜀**. 신규 테스트 3개 포함.
- Python 배당 재투자: **10개 통과**.
- Python 준비 상태·시점 검사: **8개 통과**.
- [audit.json](audit.json): 판단 상태, 파일·줄 위치, SHA-256, 테스트 결과.
- [engine-policy-tests.xml](engine-policy-tests.xml): 신규 엔진 테스트 원본 결과.

런타임 코드·RAG 카탈로그·프런트엔드는 변경하지 않았다. 서비스 키, .env, 원격 DB, 실제 데이터 수집, 외부 모델, 배포를 사용하지 않았다.

## G03 상태와 다음 작업

**G03은 일부 해소다.** 현재 코드의 독립 배당 가산 없음·별도 거래비용 차감 없음은 확인했다. 그러나 저장된 실행의 금융 버전과 실제 원천 파일, 조정가격 정책, 배당 원장 완전성까지 연결하지 못했다. 따라서 기존 튜터의 실행별 배당·비용 답변 보류를 해제하지 않는다.

후속 구현 후보는 결과·챗봇 문맥에 서버가 계산 정책을 명시하는 것이다. 다음 정보가 필요하다.

- 입력 시계열 기준: 가격수익 / 총수익 / 미확인, 자산군별 구분.
- 엔진의 별도 매매수수료·세금 처리와 배당 처리 방식.
- 원천 정책·금융 데이터 버전·실행 계산 버전의 연결. 이전 저장 결과는 검증 전까지 미확인 유지.
- 미리보기의 계획상 정책과 실제 사용 가능한 정책 구분.

이 작업은 사용자 확인 후 별도 단계로 진행한다. 실제 배당 기능 추가나 운영 데이터 재적재를 이번 점검 완료에 포함하지 않는다.

## 재현

`Back`:

```powershell
.\gradlew.bat :backtest-engine:test
```

`AI/data-pipeline`:

```powershell
python -m unittest discover -s tests -p test_total_return.py -v
python -m unittest discover -s tests -p test_finance_readiness.py -v
```
