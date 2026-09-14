# 장기 백테스트용 실데이터 이슈 백필 계획 v11 — v10 반례 검토 수정안

검토일: 2026-09-14  
대상: `LONG_RANGE_ISSUE_BACKFILL_PLAN_v10.md`, 현재 `dev` 코드, `BACKTEST_INTERVAL_NEWS_TOP3_FINAL_PLAN.md`  
상태: 제안안. v1~v10 보존. 이 문서와 v10이 충돌하면 이 문서가 우선한다. 신규 계약·스키마는 아직 승인/구현되지 않았다.

## 0. 결론

v10의 `avail(rep) = min avail(r)` 증명은 **게시시각만 보는 존재 판정**에서는 옳다. 그러나 이 등식으로 사건 날짜 후보 조회, 당시 제목·기간·점수, 정정 사실의 보존, Result의 과거 금융 데이터 재현까지 증명했다고 볼 수 없다. 해시 대조는 무결성 탐지이지 과거 snapshot 보존이 아니다. 정식 10년의 첫해에는 정규 주식시장 종료시각도 변경됐다.

| 우선 | v10 주장 | 반례·근거 | v11 결정 |
| --- | --- | --- | --- |
| P0 | 최초 가용 대표 하나면 구간별 행 선택 불필요 | 같은 ID 행 A/B의 사건 시작·종료일이 다르면 B만 후보 창에 걸리는 구간이 있다. `avail(A) < avail(B)`는 A가 후보 창에 들어온다는 뜻이 아니다. | 단조성은 게시시각의 필요조건 검사로만 사용. 귀인에서는 모든 catalog 멤버 행을 후보 창에 조회한 뒤 구간 적격 행을 결정하거나, 날짜·메타데이터 동일성을 강제한 canonical issue를 먼저 승인해야 한다(2절). |
| P0 | 신뢰 순위 → 최초 게시 시각이면 병합 제목·기간이 최초 가용 출처에서 옴 | 코드의 신뢰 순위가 우선이면 늦게 게시된 고신뢰 draft가 대표가 된다. 더 이른 source가 동일 fact 인용으로 병합될 때 `avail(merged)`는 이른 시각이지만 제목·기간은 늦은 draft의 값이다. | family 대표 키 한 줄 변경으로 시점 provenance를 대체하지 않는다(3절). |
| P0 | 현재 family fact 병합 규칙을 재사용해 정정 내용 union 가능 | `_merge_family()`는 대표에 없는 정규화 fact 문구를 `dropped_fact_count`로 세고 버린다. 새 정정 fact가 노출되지 않거나, 단순 합집합이면 서로 모순된 옛/새 fact가 함께 보일 수 있다. | 정정과 추가 사실을 구분하는 별도 버전·supersession 계약 없이는 union을 제품 정책으로 승인하지 않는다(4절). |
| P0 | 현재 테이블 해시 대조가 v9의 version-bound snapshot 불변식 충족 | 대조가 성공할 때는 현재값만 읽고, 재적재 후 달라지면 과거 Result가 실패한다. 이전 값을 복원하거나 읽을 수 없으므로 FINAL 3.3절의 Result 고정 제공자가 아니다. | 해시 대조는 pilot 무결성 게이트로 한정. 제품용 귀인 전에 불변 과거 데이터 또는 release별 읽기 경로가 필요하다(5절). |
| P0 | `market-close-policy.v1`의 정규 종료는 모든 기간 15:30 | 한국거래소 자료에 따르면 2016-08-01 정규 거래시간을 30분 연장했다. 이전 정규 KOSDAQ 종료는 15:00이었다. | 유효일자별 거래소·시장 종료시각 표와 예외를 고정한다. 2016-07-29/2016-08-01 경계 fixture 필수(6절). |
| P1 | `v0-pilot`에 남을지 `v1` union으로 갈지 결정 | v8~v10은 `v0-pilot`의 제품 활성화를 거부한다. | 최초 가용 규칙을 제품에 쓰려면 골드셋으로 승인한 **별도 `selection-policy.v1`**을 발행한다. v0 이름 그대로 출시하지 않는다. |

## 1. 유지할 결정

정식 뉴스 2016~2025, 관측 월 소유, 원천 결손·coverage의 `PARTIAL` 의미, bounded intake schemaVersion 상승, SQLite ID registry, 불변 shard/catalog/Result, `< asOfExclusive` 경계, 인용 출처만으로 가용 시각 계산, fact/source projection의 랭킹 선행, live fetch의 point-in-time 한계, family 계획 2.2절의 v1.4 작업 범위 해석은 v10대로 유지한다. `firstTradableDate`를 AI 필드에서 Back 계산으로 옮기는 것은 여전히 FINAL 변경 승인 대상이다. `v0-pilot`은 제품 활성화 validator가 거부한다.

## 2. 단조성의 정확한 적용 범위와 후보 행

행 `r`의 인용 출처 집합 `S(r)`에 대해 `avail(r)=min publishedAt(s)`라 하자. 대표 `rep=argmin avail(r)`이면, 시각 cutoff `T`에 관해서는 `∃r: avail(r)<T ⇔ avail(rep)<T`가 맞다. 이는 **시간에 대한 존재성 정리**일 뿐이다.

FINAL 후보는 `eventStartDate`/`eventEndDate`와 구간 시작 전 3거래일 창에 따라 조회한다. 같은 ID라도 정정·추출 차이로 A의 사건 기간과 B의 사건 기간이 다르면 `A∈CandidateWindow(I)`는 보장되지 않는다. 또한 한 시점에 A와 B가 모두 적격이어도 B의 정정 fact/제목/관련 자산을 A가 담는다는 보장은 없다. 단조성을 써서 전체 후보를 전역 대표 하나로 줄이려면 최소한 **같은 ID의 모든 행이 모든 지원 구간에서 동일한 후보 창 판정과 시점 적격 메타데이터를 낸다**는 별도 불변식과 골드셋이 필요하다. `issueFamilyKey`·`eventType` 일치만으로는 부족하다.

권장 구현은 v9의 구간 행 선택을 유지한다: catalog 멤버의 물리 행 전체에서 사건 날짜 후보를 조회 → 인용 출처·fact 시점 projection → 해당 구간의 적격 행 선택 → 같은 ID 정규화 → FINAL의 필수 필터·family dedup·점수·정렬·Top 3. 행 선택 정책/동점 규칙은 catalog와 Result에 불변 버전으로 고정한다. 결과 상세는 `resultId+intervalId+issueId` 또는 선택 행 ID를 통해 **그 구간에 사용한 행과 projection**을 재현한다. 별도 정책 비용을 줄이는 방안은 위 강한 불변식이 실제 월 경계 fixture에서 증명될 때 다시 승인한다.

고정 대표 하나를 `DATE_OVERLAP_V1`의 legacy 조회와 기본 catalog 상세에 유지할 수 있다. 이것과 `ATTRIBUTION_V1`의 구간 설명용 행 선택은 역할이 다르다. `selection-policy.v0-pilot`은 시험용이며, 동일 규칙을 제품에 채택하려면 새 정책 버전과 골드셋 승인이 필요하다.

## 3. family 대표 키는 provenance가 아니다

현재 `_representative_index()`는 `-evidence_bound_source_rank` → `-selection.score` → 정렬 키 순이다. v10이 제안한 `-score`를 최초 게시 시각으로 바꾸어도 **신뢰 출처 순위가 선행**한다. 예를 들어 A=오전 저신뢰 출처, B=오후 고신뢰 출처이고 양쪽에 같은 정규화 fact가 있으면 B가 대표, A의 인용은 병합돼 `avail(merged)=오전`이 된다. 그런데 제목·사건 기간은 B에서 복사된다. 오전 구간에 오후 제목·기간이 보이는 반례다. v10 3절의 “대표 draft = 가장 이른 가용 출처” 결론은 성립하지 않는다.

가족 병합 규칙을 바꾸려면 먼저 공개 진입점 전체(`news.collect`, revalidate, CLI, delivery)의 품질 영향과 기존 fixture를 측정한다. 단순 한 줄 변경을 백필의 전제 조건으로 삼지 않는다. 시점별 제목·기간·유형·관련 자산·중요도 등은 **선택된 적격 행과 적격 근거에서 온 값만** 사용한다. AI가 산출한 필드의 근거 source ID를 보존하거나, 별도 적격 행에서 값을 고정하고 그 행의 게시시각 한계를 표시한다. 나중 정정으로 사건 날짜가 바뀌면 다른 ID로 무조건 분할할지, 동일 ID의 버전으로 유지할지 registry 정책에서 결정한다. “시점 불변 속성”이라고 선언하는 것만으로 증명되지는 않는다.

## 4. 정정 union은 append와 supersede를 구분

현재 `_merge_family()`는 대표의 정규화 fact 텍스트를 기준으로 같은 fact의 인용만 추가하고 **새 문구의 fact는 버린다**. 따라서 v10의 “기존 규칙을 재사용한 결정적 union”은 B의 새 사실을 담지 못한다. 새 fact를 무조건 합치면 정정 전 잘못된 문장과 정정 문장이 동시에 남는다.

`selection-policy.v1-union`은 pilot 연구안으로만 둔다. 제품 채택 전 계약은 다음을 결정해야 한다: 동일 fact 판정 키, 추가 사실과 정정의 구별, `supersedesFactId` 또는 동등한 관계, 각 fact의 유효 시작 시각(인용 출처에 의해 제한), 시점별 기존 fact의 철회/표시, 제목·사건 기간·관련 자산 수정의 처리, 동일 ID 다중 shard의 sourceId 충돌 검사. Back이 activation에서 계산하더라도 AI와 Back이 같은 canonicalization·정렬·digest fixture를 통과해야 한다. 이 계약이 없으면 v10의 union은 실행하지 않고 적격 행 선택만 사용한다.

## 5. 금융 release: 해시 대조와 재현성 구분

`financial_release(version, calendar_sha256, price_sha256, cash_sha256, closePolicyVersion)`와 현재 테이블 해시 대조는 **현재 데이터가 특정 release와 동일한지 탐지**한다. 과거 release 데이터가 사라지면 값이 달라졌다는 사실만 알 수 있다. `FINANCIAL_SNAPSHOT_MISMATCH`로 실패하는 것은 정직하지만, 과거 Result를 다시 조회해 같은 이슈 순위와 시장 반응을 얻는 FINAL 3.3절을 충족하지 못한다. “과거 거래일·가격은 변하지 않는 사실”을 불변식 근거로 쓰지 않는다. 현재 스키마 자체가 재적재를 금지하지 않고, V5 금리 migration도 기존 금리/버전 행 삭제와 새 묶음 재적재를 전제한다.

- **pilot/격리 rehearsal:** 해시 대조를 fail-closed 무결성 게이트로 쓸 수 있다. 가격까지 정책에 필요하면 가격 해시도 실제 조회 범위/데이터와 같은 DB snapshot에서 검증한다. 별도 트랜잭션의 “검사 후 읽기”는 동시 재적재 경쟁을 막지 못한다. 매 요청마다 전 가격 스캔/Merkle root 재계산을 전제하지 말고 적재 시 검증 기록과 조회 시 불변 식별자를 사용한다.
- **제품 catalog/과거 Result:** Result가 고정한 release의 달력·가격·금리를 독립적으로 읽을 수 있는 불변 저장소 또는 버전 키 테이블이 필요하다. 제공자 셋을 그 release에 바인딩하고, close policy도 고정한다. 이전 버전이 없으면 해당 Result는 `NOT_AVAILABLE`/명시 오류로 처리하되 그것을 재현 성공이라 부르지 않는다.
- 이미 존재하는 Result에는 과거 원본 snapshot이 보존됐는지 전수 점검한다. 없으면 사후 동일 재계산을 주장하지 않고 제품상 영향과 fallback을 별도로 결정한다. `result.financial_data_version` 문자열만으로 과거 값을 복원할 수 없다.

## 6. 장마감은 유효일자별 정책

v10의 `market-close-policy.v1 = Asia/Seoul 15:30 정규 마감 + 예외`는 2016년 상반기를 잘못 처리한다. 한국거래소의 옛 KOSDAQ 안내서는 정규장 09:00~15:00을 명시하고, 한국거래소의 2017 회사 자료는 **2016-08-01부터 증권시장 정규 거래시간이 30분 연장**됐다고 기록한다. 따라서 적어도 2016-08-01 전후를 다른 유효일자로 처리해야 한다. KOSPI/KOSDAQ, 휴장·조기폐장, 이후 제도 변경은 권위 있는 거래소 자료로 검증한 뒤 정책 파일에 고정한다.

`marketClosePolicyVersion`은 단순 상수명이 아니라 `{market, effectiveStart, effectiveEnd, closeLocalTime, exceptionDates, source, checksum}` 범위를 가진 불변 규칙 집합을 식별한다. 어떤 정책/거래일 데이터에서도 장마감 instant를 산출할 수 없으면 최신 15:30으로 fallback하지 않는다. 2016-07-29(이전 마지막 거래일)과 2016-08-01(연장 시행 첫 거래일), 두 날의 15:00·15:15·15:30 경계 fixture를 출시 게이트에 넣는다. 시점 필터는 `publishedAt < closeInstant(intervalEnd)`를 유지한다.

근거: [한국거래소 옛 KOSDAQ 안내서(정규장 09:00~15:00)](https://global.krx.co.kr/contents/GLB/02/0201/0201010304/kosdaq_brochure.pdf), [한국거래소 2017 회사 자료(2016-08-01 30분 연장)](https://global.krx.co.kr/contents/GLB/01/0107/0107010000/20170630_eng_brochure.pdf).

## 7. 실행 게이트와 회귀

원천 14일 pilot → 1개월 rehearsal → 2025 부분 catalog → 2016~2024 백필의 큰 순서는 유지한다. 다만 제품용 `ATTRIBUTION_V1`은 다음이 모두 충족된 후에만 활성화한다.

1. v2.1 handoff/registry, `firstTradableDate`의 Back 계산, projection 선행, 선택 행/상세 참조의 FINAL·API 변경 승인. 기존 `DATE_OVERLAP_V1`은 변경하지 않는다.
2. Result 고정 금융 release의 달력·가격·금리/장마감 정책을 실제로 재조회할 수 있음. 해시-only 게이트는 이 항목의 대체가 아니다.
3. A가 더 일찍 보도됐지만 B만 사건 날짜 후보 창에 걸리는 동일 ID fixture, 늦은 고신뢰 B가 대표가 되고 이른 A가 같은 fact를 인용하는 family fixture, B가 새 fact를 추가하거나 A의 fact를 정정하는 fixture를 모두 통과한다.
4. `v0-pilot`/미승인 union 정책이 제품 validator에서 거부되고, 정책·catalog·Result 바인딩/AI–Back digest가 재조회마다 안정적이다.
5. 2016-08-01 거래시간 변경, 조기폐장·휴장, 장마감 정각·직전·직후, 시간대 offset에서 `firstTradableDate`와 `asOfExclusive`가 동일 정책으로 파생된다.
6. v10이 유지한 coverage·NULL Result 지연 고정·intake schema·ID 충돌·월 경계 오분할·source gap 회귀도 통과한다.

## 8. 팀 결정

| 항목 | 권장안 | 담당 |
| --- | --- | --- |
| 귀인용 행 선택 | 구간 적격 행 선택 유지; 고정 한 행으로 대체하려면 후보 창/메타데이터 불변식 입증 | AI·Back·제품 |
| 정정 union | v1 제품 정책으로 즉시 채택하지 않음; supersession 계약/골드셋 후 별도 승인 | AI·Back |
| family 대표 규칙 | 공통 publisher 동작 변경 전 네 공개 경로 영향 검증; 한 줄 수정으로 시점 보장 주장 금지 | AI |
| 금융 release | hash-only는 pilot gate, 제품은 과거 release 읽기 가능해야 함 | Back·Infra |
| 장마감 정책 | 날짜·시장별 불변 일정과 예외; 2016년 변경 반영 | Back·AI |
| 제품 selection 버전 | `v0-pilot` 재사용 금지; 같은 규칙이어도 승인된 `v1` 발행 | AI·Back |

## 9. 코드 근거

- `AI/news-pipeline/classet_news/issue_family.py`: `_representative_index()`의 신뢰 순위 우선, `_merge_family()`의 대표 `deepcopy`, 새로운 fact의 `dropped_fact_count`, 인용 출처 보존.
- `AI/news-pipeline/classet_news/publisher.py`: 공개 경로가 family finalizer를 사용하고 source/fact를 복사함.
- `Back/src/main/resources/db/migration/V2__price_data_contract.sql`, `V5__cash_rate_call_rate.sql`: 단일 현재 금융 데이터/버전 구조와 재적재 가능성.
- `Back/src/main/java/com/classet/calculation/spi/JdbcTradingCalendar.java`, `Back/backtest-engine/src/main/java/com/classet/engine/spi/TradingCalendar.java`: 현재 테이블 조회, 버전·장마감 API 부재.
- `AI/docs/BACKTEST_INTERVAL_NEWS_TOP3_FINAL_PLAN.md` 3.3·4.1절: Result 고정 제공자와 사건 날짜 후보 창.
