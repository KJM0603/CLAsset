# source-policy.v1 입력 규약

로컬 백필 묶음의 가격·배당·비용 의미를 검수해 기록하는 규약이다. `equity-total-return-input.v1`은 배당 이벤트로 총수익을 계산하는 별도 입력이며 이 규약과 교환할 수 없다.

## 입력 묶음

```text
bundle/
  version.json
  asset_master.csv
  daily_price.csv
  trading_calendar.csv
  cash_rate.csv
  source-policy.json
  evidence/
    reviewed-document.pdf
```

CSV는 UTF-8 또는 UTF-8 BOM이며 현재 백필 헤더와 일치해야 한다.

| 파일 | 헤더 |
| --- | --- |
| asset_master.csv | asset_id,type,name,symbol,listed_date,description,data_start,data_end |
| daily_price.csv | asset_id,date,close_adj |
| trading_calendar.csv | date |
| cash_rate.csv | date,annual_rate |

가격은 자산별 날짜 오름차순이며 자산·날짜 중복은 허용하지 않는다. 거래일·금리도 날짜 오름차순이다. 금리는 `0 <= annual_rate < 1`인 연율 소수다. CD91 헤더는 거부한다. 자산 ID는 ASCII 영문·숫자로 시작하고 영문·숫자·점·밑줄·하이픈만 포함한 최대 100자 문자열이다. 마스터 종류는 STOCK·ETF·BOND_REP·GOLD_REP이고 CASH는 금리 파일의 예약 ID다.

`version.json`의 검사 항목: `financialDataVersion`, `collectStart`, `supportEnd`, `seriesCount`, `priceRows`, `cashRateRows`, 정수 `errors=0`, `checksumAlgorithm=sha256`, CSV 4종의 `files` SHA-256. 실제 백필은 이 형식을 이미 제공한다. 해시는 전체 바이트 기준이므로 줄바꿈·BOM 변경도 불일치다. 수집 경고가 없다는 보증은 하지 않는다.

## 정책 명세

| 최상위 필드 | 조건 |
| --- | --- |
| schemaVersion | `source-policy.v1` |
| purpose | 실제 검수 `SOURCE_REVIEW`, 합성 테스트 `SYNTHETIC_TEST` |
| financialDataVersion | version.json 값과 일치 |
| versionSha256 | version.json 전체 파일의 SHA-256 |
| sources | 근거 ID → 근거 정보 |
| series | 실제 자산 각각과 CASH의 개별 정책. 누락은 미확인, 중복·알 수 없는 ID는 오류 |

JSON은 4MiB 이하이고 중복 키·NaN·Infinity를 허용하지 않는다. URL·원문·검수자 이름을 결과에 복사하지 않으며 버전·명세·근거 해시와 ID로 추적한다.

### sources

각 근거는 `authority`, `url`, `publisher`, `path`, `sha256`을 갖는다.

- 실제 근거는 `authority=OFFICIAL`, HTTPS, 정확한 허용 호스트가 필요하다: `www.bok.or.kr`, `ecos.bok.or.kr`, `open.krx.co.kr`, `data.krx.co.kr`, `kind.krx.co.kr`, `index.krx.co.kr`. 기존 프로젝트의 BOK·KRX 출처 범위를 재사용한다. 도메인 일치가 문서 내용 확인을 대신하지 않는다.
- URL 사용자명·비밀번호·별도 포트, 키·토큰 등 인증 쿼리는 거부한다. 공개 문서 식별용 쿼리는 허용한다. URL에는 접속하지 않는다.
- `path`는 묶음 내 `evidence/` 아래 상대 경로다. PDF·TXT·MD·HTML·JSON·CSV를 지원한다. 경로 이탈·링크·숨김 파일·민감한 이름을 거부한다.
- `sha256`은 검수한 파일의 실제 바이트 해시다.
- 합성 예제는 `authority=SYNTHETIC`, `url=null`이며 `purpose=SYNTHETIC_TEST`에서만 허용한다. 실제 출처로 승격하면 미확인이다.
- 실제 참조한 근거만 검사한다. 제삼자·허가형 데이터는 현재 자동 허용하지 않으며 검수 기준을 추가하기 전까지 미확인이다.

### series

`assetId`, `assetType`, `from`, `through`, `sourceField`, `transformation`, `policy`, `review`, `evidence`를 갖는다.

- 자산 종류는 CSV와 같아야 하고 기간은 해당 파일의 자산 전체 기간을 덮어야 한다.
- `sourceField`: 원천 파일/API에서 사용한 열·필드 이름. 출력 열 이름만으로 의미를 판단하지 않는다.
- `transformation`: `PASSTHROUGH`, `SCALE_ONLY`, `REBASED`, `EX_DATE_REINVESTMENT`. 원천 필드와 변환 코드 대응을 근거로 검수해야 한다.
- `review`: `status=REVIEWED`, 비어 있지 않은 `reviewedBy`, 미래가 아닌 ISO 날짜 `reviewedAt`. 이 표시는 검수자 인증이나 서명이 아니다.
- `evidence`: 아래 정책 네 항목 및 `sourceField`, `transformation` 각각에 참조 목록 필요. 각 참조는 `sourceId`, `locator`(페이지·절·표·필드 위치)를 갖는다. 다른 항목의 증거를 자동 전용하지 않는다.

| policy 필드 | 허용 값 |
| --- | --- |
| priceBasis | RAW_CLOSE, SPLIT_ADJUSTED_CLOSE, PRICE_INDEX, TOTAL_RETURN_INDEX, ANNUAL_RATE, UNKNOWN |
| incomeTreatment | EXCLUDED(재투자 미포함), REINVESTED(재투자 포함), NOT_APPLICABLE, UNKNOWN |
| feeTreatment | EXCLUDED(입력에 비용 차감 미포함), EMBEDDED(내재 차감), NOT_APPLICABLE, UNKNOWN |
| taxTreatment | EXCLUDED(입력에 세금 차감 미포함), EMBEDDED(내재 차감), NOT_APPLICABLE, UNKNOWN |

주식·ETF는 원종가·분할 조정 종가·총수익지수, 채권은 가격지수·총수익지수, 금은 원가격·가격지수, 현금은 연율 금리만 허용한다. 총수익지수는 REINVESTED, 주식·ETF 가격 및 채권 가격지수는 EXCLUDED, 금·현금은 NOT_APPLICABLE이어야 한다. 재투자 변환을 선언했다면 총수익지수여야 한다.

수수료·세금은 **입력 가격·지수에 내재된 차감**이다. Spring 엔진의 별도 차감 여부와 구분한다. 펀드 보수, 지수 산식의 세후 처리 등 정확한 차감 범위는 `locator`가 가리키는 검수 문서에 남긴다. 불분명하면 UNKNOWN을 사용한다. UNKNOWN을 포함한 자산은 전체 정책을 미확인으로 표시한다.

## 주요 점검 코드

| 코드 | 확인 사항 |
| --- | --- |
| INPUT_FILE_MISSING / FILE_CHECKSUM_MISSING | 보고서의 file 이름과 파일·해시 존재 여부 |
| DATA_CHECKSUM_MISMATCH / SOURCE_CHECKSUM_MISMATCH | 파일 변경 여부. 해시만 다시 써서 통과시키지 말고 버전·근거 재검수 |
| POLICY_DATA_VERSION_MISMATCH / POLICY_VERSION_CHECKSUM_MISMATCH | 다른 데이터 묶음의 명세인지 |
| ASSET_POLICY_MISSING / POLICY_VALUE_UNKNOWN | 자산별 선언 부족 |
| CLAIM_EVIDENCE_MISSING / POLICY_REVIEW_PENDING | 항목별 문서 위치·검수 필요 |
| POLICY_RANGE_INCOMPLETE | 근거의 적용 기간 부족 |
| POLICY_INCOME_CONFLICT / TRANSFORMATION_POLICY_CONFLICT | 배당 중복 가산·총수익 오표기 위험 |
| SOURCE_AUTHORITY_NOT_APPROVED / SOURCE_URL_NOT_APPROVED | 출처 허용 범위·인증 정보 포함 여부 |
| INPUT_CHANGED_DURING_AUDIT | 입력 쓰기를 멈추고 불변 파일 묶음으로 재점검 |

실제 데이터와 문서의 뜻이 일치하는지, 원천 이벤트가 완전한지는 자동 판정하지 않는다. 검사 통과를 운영 준비 완료나 총수익 보증으로 해석하지 않는다.
