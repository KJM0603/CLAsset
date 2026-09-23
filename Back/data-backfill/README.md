# data-backfill

클라셋 가격 데이터 백필 파이프라인. **계산 정책 v1.1 §8 데이터 계약**(asset_master · daily_price · trading_calendar · cash_rate)을 CSV로 산출하고, 인수 조건을 검증한다. DB 반입 시 거래일 서수와 종목별 연속 결측 구간을 파생해 종목 목록 조회에서 대량의 가격 행을 매번 스캔하지 않는다.

지원 기간 끝(2026-07-31)이 과거 고정이라 **1회 실행으로 끝**이다 (매일 증분 배치 없음). 재실행하면 같은 산출물이 나온다(데이터 버전 스탬프 포함).

## 실행

```bash
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
.venv\Scripts\python backfill.py                      # 전체
.venv\Scripts\python backfill.py --only stocks,ktb    # 일부만
.venv\Scripts\python backfill.py --gold-csv 금시세.csv # 금 API 차단 시
```

ECOS 키(현금 콜금리): https://ecos.bok.or.kr → Open API 무료 발급 → `ECOS_API_KEY` 환경변수 또는 `--ecos-key`.
`cash_rate`는 계약 파일이라 **없으면 검증 오류로 실패(exit 1)** 한다. 키 없이 돌릴 수 있는 경우는 `out/`에 현재 계약 헤더(`annual_rate`)의 유효한 `cash_rate.csv`가 이미 있을 때뿐이다. CD91 시절 파일(`cd91_rate`)이 남아 있으면 베이스라인으로 쓰지 않고 삭제한다.

## 소스별 상태 (2026-09-07 실측)

| 시리즈 | 소스 | 방식 | 확인 상태 |
| --- | --- | --- | --- |
| 주식·ETF 수정종가 | FinanceDataReader | 종목별 조회 (분할 반영 수정주가, 배당 미포함) | ✅ 커뮤니티 검증 + 분할 스모크로 자체 검증 |
| 채권 = KRX KTB 지수(총수익) | index.krx.co.kr (무로그인) | OTP → POST, `tot_earng_idx` 필드, 연 단위 분할 수집 | ✅ 2015-01-02부터 존재 브라우저 실측 |
| 금 = KRX 금현물 1kg (원/g) | data.krx.co.kr | 익명 API 시도 → 차단 시 `--gold-csv` 수동 투입 | ⚠️ 웹 UI는 로그인 벽 확인 — 폴백 준비됨 |
| 현금 = ECOS 콜금리(1일, 전체거래) | 한국은행 ECOS API (817Y002 / 010101000) | 항목코드 고정, 일별 조회, % → 연율 소수 | 키 필요 (무료). API v6 10.2 팀 합의 — 2026-09-09 CD91에서 교체 |

### 금 데이터만 예외 — 시드로 보관한다

`data.krx.co.kr` 금시장은 익명 호출을 막아 **스크립트로 재수집할 수 없는 유일한 소스**다.
그래서 수동 확보분을 `seed/gold_krx.csv`(2,842행, 48KB)로 레포에 커밋해 두고,
API가 막히면 백필이 자동으로 이 시드를 사용한다. **KRX 계정이 없어도 백필이 완주된다.**

새로 받아야 할 때: KRX 정보데이터시스템(무료 로그인) → 일반상품 → 금시장 → 개별종목 시세 추이
→ 금 99.99K 1kg → 기간 조회 → CSV 다운로드 → `--gold-csv <파일 또는 폴더>`.
받은 원본은 `gold/`에 두고, 시드 갱신은 `out/daily_price.csv`의 GOLD_REP 행을 `일자,종가` 형식으로 내보내면 된다.

## 산출물 (out/)

### 배당·비용 정책의 근거 점검

CSV 4종과 `version.json`에 자산별 검수 명세를 연결하려면 [원천 데이터 정책 점검 도구](../../docs/tutor-rag/source-policy-audit/README.md)를 사용한다. 서비스 키 없이 로컬 파일만 검사하며, 근거가 없으면 UNKNOWN을 유지한다. 위 소스별 상태와 코드의 열 이름·주석만으로 특정 산출물의 배당·비용 반영이 확인되지는 않는다.

### 산출 파일

- `asset_master.csv` — asset_id, type(ETF·STOCK·BOND_REP·GOLD_REP), name, symbol, listed_date(수기 보강), description(콘텐츠 담당 수기), data_start, data_end
- `daily_price.csv` — asset_id, date, close_adj (채권·금 대표 시계열 포함, 엔진 SPI와 동일 형태)
- `trading_calendar.csv` — KRX 거래일 (KODEX 200 데이터 존재일로 유도 — 임시휴장 자동 반영)
- `cash_rate.csv` — date, annual_rate (콜금리 1일물, 연율 소수, 세전. 0.0213 = 연 2.13%)
- 입력 시드: `seed/gold_krx.csv` (금 — 재수집 불가라 레포에 보관), `gold/` (수동 다운로드 원본)
- `validation_report.md` — 인수 조건 검증 결과 (오류/경고)
- `version.json` — financialDataVersion 등 (API 명세 v3.2 §1.7 대응) + 계약 CSV 4종의 SHA-256 (`files`). 반입 게이트가 서비스 EC2에서 `sha256sum`으로 재계산해 대조한다 — 같은 버전인데 지문이 다르면 적재 거절

`trading_calendar_ordinal`과 `asset_missing_streak`은 CSV 산출물이 아니다. **`load/load-prices.sql`은 Flyway V11 이상이 적용된 DB에서만 실행한다.** 스크립트가 4개 CSV를 적재한 뒤 `refresh_asset_availability_metadata()`를 호출해 같은 트랜잭션 안에서 재생성한다. 원본 또는 파생 테이블이 바뀌면 상태가 `STALE`이 되어 API가 원본 가격 검증으로 돌아가며, refresh가 정상 완료된 뒤에만 `READY` 고속 경로를 사용한다.

API가 원본 가격 fallback을 사용하면 `[asset-availability]` WARN을 5분에 한 번까지 기록하고 `classet_asset_availability_fallback_total{reason=...}` Prometheus 카운터를 증가시킨다. `stale_metadata`, `missing_boundary_ordinal`, `stale_metadata_and_missing_boundary` 원인별로 운영 알림을 구성한다.

기존 가격 데이터가 있는 V10 운영 DB의 최초 V11 배포에서는 전체 CSV를 다시 적재하지 않는다. 애플리케이션 배포로 V11 스키마를 먼저 적용한 뒤 관리자 psql에서 `load/refresh-asset-availability.sql`을 한 번 실행하고 `load/verify-prices.sql`과 `load/benchmark-asset-availability.sql`을 순서대로 실행한다. V11 적용 직후부터 refresh 완료 전까지는 기존 원본 가격 기반 조회가 정확성을 보장한다.

## 검증 항목 (계산 정책 §8 인수 조건)

1. 삼성전자 2018-05 분할(50:1) 경계 수익률 ±15% 이내 — 수정주가 스모크
2. 연속 결측 > 5거래일 구간 목록 (엔진이 해당 기간 실행 차단)
3. 시리즈별 data_start/data_end + 지원 시작일(2015-03-02)·끝단 커버 여부
4. 0·음수 값 없음
5. 일간 ±30% 초과 변동 목록 (분할 미조정 탐지)
6. Chapter 3 고정 비교 종목 5개(삼성전자 `005930`, 삼성바이오로직스 `207940`,
   신한지주 `055550`, 카카오 `035720`, LG화학 `051910`)가 모두 `STOCK`이며
   `2020-02-19`~`2020-03-23` 기간을 포함하는지 `load/verify-prices.sql`로 확인
7. 거래일 서수가 1부터 빈틈없이 증가하고, 연속 결측 행의 서수 구간 길이와 `missing_trading_days`가 일치하는지 검증

## 종목 프로필 스냅샷 — 선택 화면의 정렬·거르기 (S15P21A607-219)

```bash
.venv\Scripts\python build_asset_profile_migration.py
.venv\Scripts\python build_asset_profile_migration.py --report out/asset_profile_report.md
```

규모와 분류를 받아 `../src/main/resources/db/migration/V15__asset_profile.sql` 한 장으로 굽는다
(2026-09-22 실측 827종목 + 498ETF). **표시 전용이며 백테스트 계산에는 쓰지 않는다.**

| 컬럼 | 단일종목 | ETF |
| --- | --- | --- |
| `size_won` | 시가총액 (FDR `Marcap`) | 순자산총액 (FDR `MarCap`, 억원 → 원) |
| `category` | WICS 대분류 10개 (거르기 드롭다운) | 네이버 금융 ETF 탭 3종 |
| `industry` | WICS 소분류 (목록 한 줄에 표시) | NULL |

### 분류는 우리가 만들지 않는다

둘 다 밖에서 쓰는 분류를 그대로 가져온다.

- **WICS** — FnGuide·한국거래소 업종 분류. GICS 와 층위가 같고 증권사 HTS 와 네이버 금융이
  쓰는 그 분류다. 종목별 소분류를 네이버 금융 업종 API 에서 받는다. 업종당 한 번씩만 호출하면
  되고(종목당 호출이 아니다), 코스피 827종목이 100% 매핑된다. 소분류 → 대분류 10개 접기는
  `collectors/asset_sector.py` 의 `WICS_SECTORS` 에 공개된 층위를 옮겨 둔 것이다.
- **ETF 탭** — 네이버 금융 ETF 탭 코드. FinanceDataReader 의 ETF `Category` 가 이 코드를
  그대로 쓰므로 유니버스를 만드는 `listing.py` 와 같은 출처를 본다. 전체 7종 중 주식형 3종만
  쓴다. **코드는 네이버 것이지만 표시 이름(`국내 시장지수`·`국내 업종·테마`·`해외 주식`)은
  우리가 정한다** — 네이버 API 가 이름을 주지 않는다. 탭이 실제로 가르는 축이 국내/해외라
  (2026-09-22 실측: 해외 주식 탭 379개 중 294개가 해외 종목명) 이름에 그것을 드러냈다.
  그냥 '시장대표'라고 하면 TIGER 미국S&P500 도 시장대표 ETF 인데 그 자리에 없어 어긋난다.
  `listing.ETF_EQUITY_CATEGORIES` 의 이름은 `asset_master.description` 으로 들어가는 계약이라
  따로 두고 건드리지 않는다.

한 종목이라도 조용히 빠지면 분류 없이 목록 끝으로 밀리므로, 업종별 구성종목을 받을 때
응답 상태와 `totalCount` 를 확인해 한 페이지라도 놓치면 실패로 끊는다.

### KSIC(KIND 업종)를 쓰지 않는 이유

125종을 우리 손으로 접어야 하는데, 그 결과가 시장에서 쓰는 분류와 어긋났다. 화장품이 화학으로,
반도체 장비가 기계로, 선박 정비가 건설로 갔다. KSIC 가 지주회사를 업종과 무관하게 '기타 금융업'
으로 묶는 것도 따로 보정해야 했다. WICS 는 실질 사업 기준이라 그런 보정이 필요 없다
(SK스퀘어 → 반도체와반도체장비).

### ETF 를 업종으로 쪼개지 않는 이유

ETF는 바스켓이라 시장지수 상품에 업종이 아예 없다. 국내 업종·테마 ETF 225개에 이름 키워드를
돌려도 업종이 잡히는 것은 절반이 못 된다(2026-09-22 실측 47%). 안 잡히는 쪽은 커버리지 부족이 아니라 ESG·주주환원·
삼성그룹·KPOP처럼 **애초에 업종이 아닌 테마**다. 한 축에 밀어넣으면 틀린 분류가 된다.

분류가 사람 눈에 맞는지는 `--report` 가 뽑는 표로 확인한다. 대분류마다 소분류 분포와 규모 상위
8개를 보여주므로 어색한 배치가 바로 드러난다. 리포트는 적재물이 아니라 검토용이다.

### 왜 가격 데이터 계약이 아니라 마이그레이션인가

계약 CSV(`asset_master`)에 얹으면 `financialDataVersion`과 SHA-256이 바뀌어 전체 가격
데이터를 다시 반입해야 한다. 마이그레이션에 담으면 배포만으로 들어가고, `asset_master`
TRUNCATE 재반입과도 서로 간섭하지 않는다(FK 없이 symbol LEFT JOIN이라 표에 없는 종목도
목록에서 빠지지 않는다 — 분류만 `null` 로 나간다).

값을 갱신할 때는 이미 적용된 마이그레이션을 고치지 않고 `MIGRATION_NAME` 을 다음 버전 번호로
바꿔 새로 만든다.

기준 시점은 분석 시작일이 아니라 **수집 시점 스냅샷 하나**다. ETF 순자산총액은 과거 시점 값을
공개 소스에서 구할 수 없어, 주식 시총만 과거로 맞추면 두 목록의 기준이 어긋난다. 화면은 규모순일 때
"분석 시작일이 아니라 최근 시점 기준"이라고 밝힌다.

## 종목 가용성 성능 검증

서버 실데이터 반입 후 `load/benchmark-asset-availability.sql`을 실행한다. `EXPLAIN (ANALYZE, BUFFERS)` 결과에서 `daily_price` 전체 Seq Scan, 후보 종목×거래일 정렬, `external merge` 디스크 spill이 없어야 한다. 전체 기간 STOCK·ETF와 3년·1년 구간을 warm 상태에서 각각 3회 이상 측정해 MR에 기록한다.

## 참고

- 종목 목록(config.py의 ETFS·STOCKS)은 **팀 미확정 초안** — 계산 정책 §10-5. 검증 리포트의 data_start로 걸러 확정한다.
- 수집 시작을 2015-01-02로 두는 이유: 지원 시작일(2015-03-01) 앞 두 달을 엔진 SeriesAligner의 직전값 시드용 버퍼로 확보.
- KRX 시세·지수 데이터는 교육용 비영리 프로젝트 범위에서 사용하며 서비스·발표자료에 출처(KRX)를 표기한다.
