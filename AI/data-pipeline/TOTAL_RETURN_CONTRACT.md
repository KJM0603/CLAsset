# 주식·ETF 총수익 입력 계약과 검증

첨부 API v4.1 §1.8의 배당락일 재투자 정책을 구현했습니다. `classet_data.total_return`은 검토 완료된 입력으로 **한 종목의 일별 총수익지수**를 생성합니다. 기존 참고 결과를 덮어쓰거나 전체 포트폴리오를 준비 완료로 승격하지 않습니다.

## 실행

저장소 루트를 작업 위치로 사용합니다.

```powershell
& AI/.venv/Scripts/python.exe -m classet_data.total_return --input verified-input.json --output equity-total-return.json
```

성공은 종료 코드 0, 준비 미완료는 2입니다. 오류 시에도 `NOT_READY` 보고서를 저장합니다. 입력 파일 옆 상대 경로로 원본 근거 파일을 참조할 수 있습니다.

## 입력 필수 항목

- `schemaVersion`: `equity-total-return-input.v1`
- `code`, `assetType` (`STOCK` 또는 `ETF`), `currency`: `KRW`, `priceBasis`: `RAW_CLOSE`
- `financialDataVersion`, `listedAt`, `currentlyListed`: true, `delistedAt`: null
- `tradingDates`: 검증한 거래일 오름차순 배열. `prices`: 날짜별 `{date, close, sourceIds}`이며 전체 거래일과 정확히 일치해야 합니다.
- `sources`: 근거 ID를 키로 한 객체. 각 값은 `{sourceType: OFFICIAL 또는 LICENSED, verificationStatus: VERIFIED, reference, reviewedBy, path, sha256}`입니다.
- `coverage`: `prices`, `incomeEvents`, `corporateActions`, `calendar`, `listing` 각각 `{status: COMPLETE, from, through, sourceIds}`. 수집한 이벤트가 0건이라는 사실만으로 무배당이나 완전성을 인정하지 않습니다.
- `events`: `{eventId, eventType, exDate, verificationStatus: VERIFIED, sourceIds}` 배열.
- 현금배당 `CASH_DIVIDEND` 또는 ETF `ETF_DISTRIBUTION`: `amountPerShare` 양수 문자열, `currency: KRW`, `shareBasis: POST_ACTION_SHARES`. `recordDate`, `paymentDate`는 확인 시만 추가하고 미확인은 null.
- 분할·병합 `SPLIT`: `newSharesPerOldShare` 양수 문자열. 2:1 분할은 2, 1:10 병합은 0.1.

`VERIFIED`와 `COMPLETE`는 검토자의 명시적 주장입니다. 해시는 파일 변경을 검출할 뿐 출처의 진실성과 전 기간 완전성을 자동 증명하지 않습니다. 실제 공식 원천 대조 없이 이 값을 입력해서는 안 됩니다. 문서 또는 연간 배당 합계만으로 배당락일을 추정하지 않습니다.

## 계산

첫 평가일 종가 매수이므로 첫날 배당락 이벤트는 매수자의 수익에 포함하지 않습니다. 이후 하루 수익배수는 다음과 같습니다.

`splitRatio[t] * (rawClose[t] + dividendPerPostActionShare[t]) / rawClose[t-1]`

배당락일 종가에 소수 수량으로 재투자하는 총수익지수 정책입니다. 실제 지급일 현금 입금 방식이 아니며 지급일에 중복 가산하지 않습니다. 이미 배당을 포함한 조정종가는 입력 거부합니다. 분할과 배당이 같은 날이면 배당금을 분할 후 주식 기준으로 검증해야 합니다. 유상증자·합병 등 미지원 기업행위, 중복/충돌 이벤트, 누락 가격, 불완전 근거는 실패합니다. 세금·수수료 0원입니다.

## 실제 데이터에서 아직 필요한 것

삼성전자·현대차·KODEX 200의 요청 기간 전체 배당락일·금액·기업행위·무이벤트 기간의 공식 또는 계약 원천 근거와 교차검증이 필요합니다. 이 모듈은 해당 자료를 만들어내거나 기존 종가에 임의 배당을 추가하지 않습니다. OpenDART 정기보고서의 연간 배당 합계만으로 날짜별 원장이 완성되지 않으며 ETF는 별도 운용사/거래소 원천이 필요합니다.

전체 포트폴리오 승격에는 이외에도 ECOS의 과거 공표시각 기반 금리 선택, 전체 자산·거래일·상장이력 검증 및 동일 금융 데이터 버전 결합이 필요합니다. 현재 출력의 `portfolioReady`는 항상 false입니다. 기존 `backtest_reference` 가격 전용 경로에는 자동 혼합하지 않습니다.

검증: 배당락 가격 하락 상쇄, 첫날 매수 권리 제외, 분할+배당 동시 발생, 조정가격 중복계상 차단, 무배당/누락 구분, 가격 누락, 원본 변조, 기업행위 미지원, 이벤트 중복, 상장폐지 차단을 자동 테스트합니다.

## 현재 두 결과의 금융 준비상태 진단

```powershell
& AI/.venv/Scripts/python.exe -m classet_data.finance_readiness
```

`output/backtest-validation/financial-readiness.json`에 실제 두 기간의 누락 자료를 자산별 오류 코드와 필요한 입력 파일명으로 저장합니다. 이 명령의 종료 코드 0은 진단 실행 성공이며 금융 데이터 준비 완료를 의미하지 않습니다. 현재 두 기간 모두 `NOT_READY`입니다.

검증 입력은 각 기간 디렉터리의 `verified-equity-종목코드.json`, `verified-cash.json`, `verified-universe.json`입니다. 현금 입력은 `{records, sources}`이며 기존 ECOS 행에 실제 timezone 포함 `publishedAt`, 해당 공표 근거 `sourceIds`가 필요합니다. 수정 발표가 있으면 관측일은 같아도 공표시각별 빈티지를 별도 보존합니다. 평가일 한국시간 자정 **이전**에 공개된 최신 관측일/빈티지만 선택합니다. 같은 날 공표·미래 수정치는 제외하고 주말에도 ACT/365 복리 적용합니다.

상장이력 입력은 `{universeVersion, asOfDate, sources, assets}`이며 자산은 `{code, listedAt, currentlyListed, delistedAt, sourceIds}`입니다. 시작일 이후 신규상장·현재 상장폐지·오래된 스냅샷을 제외합니다. 가격이 존재한다는 사실로 상장이력을 추정하지 않습니다. 상장상태는 데이터 버전의 `asOfDate`에 고정됩니다.

현재 진단기는 개별 필수 자료를 검사하는 준비도 감사 도구이며 금융 버전 배포기는 아닙니다. 채권·금 전 기간 품질, 거래일 근거, 불변 금융 버전의 배포 검증은 별도 필수 미완료로 표시합니다. 검증된 근거 파일의 해시가 맞아도 사람이 주장한 완전성을 자동 증명하지는 않습니다.

## 공식 배당 원천 확인 (2026-09-08)

- [OpenDART 배당에 관한 사항 개발가이드](https://opendart.fss.or.kr/guide/detail.do?apiGrpCd=DS002&apiId=2019005): `alotMatter.json`, 기업고유번호·사업연도·분기/반기/사업보고서 코드를 받습니다. 응답에 보고서 접수번호·주식종류·당기/전기 값이 있으며 **배당락일과 지급일 필드는 없습니다**. 따라서 연간 합계 교차검증 경로로 사용하고 배당락 원장으로 단독 승격하지 않습니다. 인증키가 별도 필요합니다.
- [KODEX 200 운용사 상품 페이지](https://www.samsungfund.com/etf/product/view.do?id=2ETF01): 분배금 지급현황 및 지급 기준일 안내가 있습니다. 지급 기준일/지급일을 배당락일과 혼동하지 않아야 합니다. 공개 페이지에서 전 기간 사건을 안정적으로 내려받는 API 계약과 기업행위 완전성은 아직 확인하지 못했습니다.
- [현대자동차 주주환원](https://org.hyundai.com/worldwide/ko/company/ir/stock-information/shareholder-return-policy): 배당 내역을 확인할 공식 회사 페이지입니다. 개별 사건의 배당락 근거 및 주식 종류와 대조가 필요합니다.

백업의 `financial-data/test-opendart-dividend.ps1`은 공식 배당 표본 수집에 재사용할 수 있습니다. 공개 Chart 배당 표본은 누락 탐지 보조 자료일 뿐 공식 검증 원장으로 승격하지 않습니다. 이번 변경으로 실제 배당 수집 완료를 주장하지 않습니다.
