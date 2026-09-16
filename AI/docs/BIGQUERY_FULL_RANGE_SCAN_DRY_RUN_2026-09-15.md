# 엔진 전체 범위: 두 입력 경로의 실제 BigQuery dry-run

검증일: 2026-09-15. 프로젝트 `compact-market-387905`, 공개 US 테이블 `gdelt-bq.gdeltv2.gkg_partitioned`. 결제 없는 샌드박스의 기존 로그인 세션에서 확인했다.

## 결과

**14일 외삽이 아니라 전체 날짜 범위를 직접 쿼리 검증기에 입력했다.** 실행 버튼은 누르지 않았다. 아래는 실제 데이터 처리량이 아니라 BigQuery가 반환한 예상 처리량/상한이다. [공식 Console dry-run 절차와 상한 설명](https://docs.cloud.google.com/bigquery/docs/best-practices-costs#estimate-query-costs).

| 입력 경로 | KST 날짜 범위(양끝 포함) | 쿼리 검증기 원문 |
| --- | --- | --- |
| 상세 뉴스에 필요한 전체 입력 컬럼 | 2015-03-01~2026-07-31 | `실행 시 이 쿼리가 4.31TB를 처리합니다.` |
| 필터 전 전체 모집단 집계에 필요한 입력 컬럼 | 2015-03-01~2026-07-31 | `실행 시 이 쿼리가 4.12TB를 처리합니다.` |
| 최초 28일 baseline 입력 | 2015-02-01~2015-02-28 | `실행 시 이 쿼리가 6.64GB를 처리합니다.` |

두 경로를 독립적으로 한 번씩 읽으면 **표시값 합계 약 8.43TB + 6.64GB**다. 월 1TiB 무료 한도로는 부족하다. [현재 무료 한도](https://docs.cloud.google.com/bigquery/docs/sandbox).

검증기는 반올림된 `TB`/`GB`만 표시했다. API의 `totalBytesProcessed` 정수 바이트는 확보하지 않았으며, UI의 TB를 임의로 TiB로 바꾸거나 8.43TB를 정밀 청구 바이트로 표현하지 않는다. 동일 표의 합계도 표시값의 근사 합이다. dry-run만 수행했으므로 이번 검증에서 새로 실행한 데이터 조회·GMS 호출·export·서버/HDFS 작업·결제 활성화는 없다. 기존 14일 작업의 JSON 결과가 편집기 아래에 남아 있어도 이번 쿼리의 실행 결과가 아니다.

## 무엇을 읽는 쿼리인가

- [상세 입력 SQL](../spark-pipeline/tools/sql/bigquery_detail_input_scan.sql): `GKGRECORDID`, `DATE`, `SourceCollectionIdentifier`, `SourceCommonName`, `DocumentIdentifier`, `Themes`, `V2Themes`, `V2Locations`, `V2Persons`, `V2Organizations`, `V2Tone`, `TranslationInfo`, `Extras` (13개).
- [전체 모집단 입력 SQL](../spark-pipeline/tools/sql/bigquery_population_input_scan.sql): 위에서 `V2Persons`, `V2Organizations`를 제외한 11개.
- [최초 baseline 입력 SQL](../spark-pipeline/tools/sql/bigquery_initial_baseline_input_scan.sql): 모집단과 같은 11개, 앞선 28일만 조회.

필요 컬럼 근거는 [normalize_gkg·add_policy_columns·deduplicate_articles·build_daily_tables](../spark-pipeline/classet_spark/jobs/parse_filter.py)다. `Themes`는 `V2Themes`가 비면 대체하는 값이고, `V2Locations`와 `TranslationInfo`/출처는 scope 판정에 필요하다. `V2Tone`은 평균 tone에 필요하다. **집계 경로도 대표 선택의 candidateScore 때문에 제목 `Extras`·출처·URL을 읽어야 한다.** 테마/URL 두 컬럼만 조회한 비용을 동등한 baseline의 총비용으로 사용하지 않는다.

이 SQL들은 **입력 컬럼 스캔 예산용 SELECT**다. 최종 상세 필터·정규화 URL 대표 선택·daily_theme_counts GROUP BY를 구현한 운영 쿼리가 아니다. SQL 정책 복제의 정확성이 아직 검증되지 않아, 일부 컬럼을 빼거나 불완전한 필터를 붙여 비용을 낮게 추정하지 않았다. 선택 컬럼 전체를 읽는 상한을 먼저 확인했다. 따라서 원천 두 경로의 첫 읽기 비용을 비교하는 근거이며 운영 SQL 준비 완료의 근거는 아니다.

KST 지원 범위는 [EngineConfig](../../Back/backtest-engine/src/main/java/com/classet/engine/api/EngineConfig.java)에 맞췄다. KST 2015-03-01 00:00~2026-08-01 00:00은 UTC 2015-02-28 15:00~2026-07-31 15:00이다. 일별 UTC 파티션은 양 경계가 포함되도록 넓게 잡고, 정수 `DATE`로 정확한 UTC 시각을 제한했다. 이 범위는 약 11년 5개월인 엔진 전체이며 정식 2016~2025년과 혼동하지 않는다.

## 수정 이유와 남은 비용 게이트

### 코드 리뷰 반영: 공유 스캔과 달러 규모

8.43TB는 **두 입력 경로를 독립 실행하는 설계의 첫 읽기 상한**이지 최종 구축 계획값이 아니다. 다음 비용 PoC는 정규화·대표 선택의 동등성을 맞춘 공유 입력 쿼리다. 단, **CTE를 두 번 참조한다고 한 번만 읽는 것은 보장되지 않는다.** BigQuery는 CTE를 여러 번 평가할 수 있다고 명시한다. 실제 계획/dry-run을 확인하고, 임시 테이블 등으로 재사용을 고정하면 원천 1회 외에 저장·후속 읽기도 합산한다. [공식 CTE 재평가 설명](https://docs.cloud.google.com/bigquery/docs/best-practices-performance-compute#avoid_multiple_evaluations_of_the_same_ctes).

US $6.25/TiB, 해당 월 무료 **잔여** 1TiB를 모두 쓸 수 있고 UI TB가 십진 단위라는 가정의 조회 비용 민감도다. 총비용/확인된 결제액이 아니다. [공식 가격·월 무료분](https://cloud.google.com/bigquery/pricing).

| 가정 | 조회 비용 근사 |
| --- | ---: |
| 4.31TB 원천을 1회 읽기만 하는 가정 (공유 산출물 미검증) | $18.25 |
| 두 독립 입력 약 8.43TB를 1회씩 | $41.67 |
| 두 독립 입력을 같은 달에 2세트 실행 | $89.59 |
| 두 독립 입력을 같은 달에 3세트 실행 | $137.51 |

무료분은 **각 쿼리/재실행마다 새로 1TiB가 주어지는 것이 아니다**. 해당 월 다른 사용량이 있으면 비용이 늘어난다. UI TB가 이진 표시였다면 첫 두 예시는 약 $20.69/$46.44이므로 정수 바이트 확보 전 $18/$42를 확정 견적으로 쓰지 않는다. 최초 28일 입력·shard 경계 중복·임시 저장·export/전송·GMS는 제외했다. 따라서 “두세 번 재실행해도 100달러 안”은 수용하지 않는다.

> **수정 이유 — 승인과 비용 크기 분리:** 조회만 수십 달러 수준일 수 있다는 판단은 타당하다. 현재 대량 실행의 즉시 제한은 결제/체험 활성화 및 허용 지출의 승인 부재다. 승인만 받으면 품질·모집단 동등성과 GMS 예산까지 해결되는 것은 아니다. 비용 절감 가설과 검증된 상한, 월 무료분과 반복 실행을 구분했다. 이번 수정으로 공유 스캔 dry-run이나 결제 활성화를 새로 수행하지 않았다.

> **수정 이유** 14일 9.35GB를 11년에 외삽한 약 2.7TB는 입력 밀도와 필요한 컬럼이 달라 실제 두 경로 예산을 대표하지 못했다. 전체 범위의 필수 컬럼을 직접 검증한 이번 결과를 우선하며, 기존 외삽은 과거 경고용 계산으로만 남긴다. 상세 잔존 행 2.8922%를 스캔 비용에 곱하지 않는다.

1. 운영 정책/입력 어댑터 동등성을 통과한 실제 필터·집계 쿼리의 정수 바이트를 다시 dry-run해야 한다. 이번 결과로 데이터 품질·원천 coverage·28일 baseline의 실제 날짜 충족 여부를 확정하지 않는다.
2. 이번 합계는 각 경로를 전체 기간에 한 번 실행하는 경우다. 연도/월별 shard의 UTC 경계 파티션 중복, 실패·회귀 재실행, staging/materialization 및 그 후 읽기는 별도 합산한다. 매월 28일 raw를 다시 읽는 비용이 포함된 수치는 아니다.
3. 상세·집계 입력을 공유하는 한 번의 원천 스캔은 유력한 절감안이지만 **4.31TB에 두 산출물을 만들 수 있다고 검증한 것은 아니다**. 재사용 구조와 임시 저장/후속 읽기 비용을 검증한 뒤에만 절감 예산으로 채택한다.
4. export 압축 크기·GCS 보관·외부 서버 전송 비용은 미측정이다. 스캔 TB를 내려받을 TB로 사용하지 않는다. 무료 잔여량·확인된 체험 잔액·승인된 유료 상한까지 대조해야 한다. 현재 승인된 유료 지출은 0이다.
5. 현재 단가 US 무료분 초과 $6.25/TiB를 쓸 경우, 비용 식은 `max(0, 실제 청구 TiB - 현재 월 잔여 무료 TiB) × 6.25`다. 반올림 UI·단위 불확실성과 무료 잔여량 미확인 때문에 확정 견적은 내지 않는다. 조회 비용만 수십 달러 규모라는 민감도 판단이며 저장·전송·GMS의 총견적이 아니다. [공식 조회 가격](https://cloud.google.com/bigquery/pricing).

커밋·push는 이 검증 요청에 포함하지 않았다.
