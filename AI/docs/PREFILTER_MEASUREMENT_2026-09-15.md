# GDELT 사전 필터 축소 효과 실측 — 2026-09-15

> **후속 실제 검증 추가:** 아래 ZIP 측정 당시의 미실행 기록은 역사적 범위로 유지한다. 이후 BigQuery에서 2024-12-01~14 UTC 전수 **5,168,514행 → 149,484행(2.8922%)**, 쿼리 **10.565초 / 9.35GB**를 실제 확인했고, 경계 사례 138개의 Python 게이트 누락은 0이었다. 로컬 Spark 합성 테스트 13개도 실제 통과해 “Java 부재” 판단을 철회했다. 수정 이유·작업 ID·아직 미검증인 full-row 상위집합/export/서버/GMS 항목은 [실제 검증 문서](BIGQUERY_PREFILTER_VALIDATION_2026-09-15.md)에 구분했다.

## 판단

후속 권고안의 **상세 기사 행 잔존율은 이 표본에서 3.01%**다. 이는 서버로 옮길 상세 행의 축소 효과이지, 전체 데이터 확보·처리 비용이나 GMS 사용량이 3%가 된다는 뜻이 아니다. burst용 전체 모집단 집계는 별도로 확보해야 하고, BigQuery는 선택한 날짜 범위의 필요한 컬럼을 넓게 스캔할 수 있다. 실제 스캔 바이트는 날짜/파티션·클러스터 pruning과 컬럼 선택에 따라 달라지므로 두 경로의 dry-run으로 확인한다. [BigQuery 비용 산정·통제 근거](https://docs.cloud.google.com/bigquery/docs/best-practices-costs).

아래 첫 결과는 비교 기준인 넓은 필터(34.73%)이고, 뒤의 후속 개선 결과는 현재 권고안(3.01%)이다. **실제 중요 사건 recall, BigQuery SQL 상위집합, 서버 10배 speedup은 입증되지 않았다.**

> **리뷰 반영 이유** 상세 전송량·전체 모집단 스캔·GMS 비용을 혼동하지 않도록 결론 앞에 분리했다. 리뷰의 “100% 스캔”은 필요한 컬럼을 전체 날짜 범위에서 읽을 수 있다는 경고로 수용하되, 모든 컬럼/전체 기간의 100% 과금이라고 단정하지 않는다.

실제 공개 GDELT ZIP 24개에서 유효 행 50,897개를 검사했다. 수정 필터는 17,678개(34.73%)를 남겼다. 행은 65.27% 줄었고, 같은 형식의 gzip 용량은 60.22% 줄었다. 이 표본에서는 행 기준 약 2.88배, 압축 바이트 기준 약 2.51배 축소다. 처리 시간의 speedup 실측은 아니다.

## 방법과 범위

- 2024년 기존 표본 14개 ZIP + 새로 다운로드한 2016·2018·2020·2022·2025년의 15분 슬롯별 English/Translingual 10개 ZIP.
- 새 다운로드 총 74,952,338바이트(74.95MB), 한도 160MB. GMS 호출 0회, 서버/HDFS 변경 없음.
- 날짜·사건 유형을 골라 본 표본이다. 무작위 표본, 전체 하루/14일 전수, 11년 모집단의 비율 추정이 아니다. 2024-12-03 UTC 표본은 네 슬롯이며 나머지 날짜는 한 슬롯이다.
- ZIP CRC·SHA-256을 확인하고 중복 archive 이름은 한 번만 셌다. 유효 행은 필드 수·HTTP(S) URL·DATE 파싱을 통과한 행이며, 별도 무효 행 11개는 분모에서 제외했다.
- Python reference 정책의 제목/URL·테마·지역·출처 조건으로 사전 필터를 모사했다. **BigQuery SQL 실행이나 Spark 실행 결과는 아니다.** 이 환경에는 bq/gcloud 도구 및 표준 로컬 GCP 인증 설정이 없어 실제 BigQuery 실행은 하지 않았다.
- 정책 hash: `204faaaccb9b6b696a177ed940792a07a583342357f0c80407c420262aea7b5b`. 두 실행의 hash 일치를 확인했다.
- 용량 비교는 필터 전후 **원래 GKG 전체 행을 동일 gzip level 6으로 압축**했다. 원본 ZIP과 축소 Parquet를 비교하지 않았다. archive별 gzip 크기의 합으로, GCS export 크기나 네트워크 전송 시간 측정이 아니다.

## 필터별 결과

| 필터 | 남는 행 | 행 잔존율 | gzip 바이트 | 용량 잔존율 | reference 후보 누락 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 초기 4조건: 경제 테마/한국 위치/한국 매체·언어 | 16,463 | 32.35% | 74,063,944 | 37.52% | 22 / 471 |
| 위 조건 + 제목/URL 경제 어휘 | 16,846 | 33.10% | 75,420,560 | 38.21% | 3 / 471 |
| 수정 조건 + 한국 관련 제목 또는 WATCH 신호 | 17,678 | 34.73% | 78,520,737 | 39.78% | 0 / 471 |
| 필터 전 전체 유효 행 | 50,897 | 100% | 197,385,113 | 100% | — |

※ 이 표의 gzip 바이트는 **archive마다 별도 압축한 크기의 합**이다. 후속 개선 표의 단일 gzip 스트림 절대값과 직접 비교하지 않는다.

각 조건은 OR 합집합이다. 수정 필터는 WATCH 키워드만 있어도 넓게 포함하며, 과거 회고/명백한 비사건 제외는 뒤의 최종 정책에 맡긴다. 경제 테마는 양쪽 Themes 필드의 접두사와 exact 목록을 고려하고, 제목이 없으면 URL 제목 대체/URL 문자열을 사용한다. 한국어 출처 코드 판별은 현재 reference의 `srclc:kor` 규칙을 사용한다.

**왜 수정된 필터를 유지해야 하나:** 초기 필터보다 유효 행 1,215개를 더 남기는 대가로 실제 reference 후보 22개의 누락을 막았다. 제목의 경제 어휘만 추가해도 누락 3개가 남았다. 따라서 과거 검토에서 지적한 한국 관련 제목/WATCH 경로 누락은 이 표본에서도 실재한다.

## 시기별 차이 — 수정 필터

| UTC 슬롯 날짜 | 유효 행 | 행 잔존율 | gzip 잔존율 |
| --- | ---: | ---: | ---: |
| 2016-05-16 | 4,957 | 28.67% | 33.95% |
| 2018-11-15 | 5,198 | 31.90% | 37.20% |
| 2020-03-16 | 3,212 | 50.19% | 56.43% |
| 2022-02-25 | 3,291 | 38.71% | 46.26% |
| 2024-11-04 | 2,091 | 28.12% | 33.64% |
| 2024-11-11 | 2,065 | 28.52% | 34.80% |
| 2024-11-25 | 2,105 | 28.60% | 33.47% |
| 2024-12-03 | 25,081 | 35.68% | 39.93% |
| 2025-07-15 | 2,897 | 34.00% | 39.47% |

위험 사건을 넓게 보존하므로 감염병 관련 자료가 많은 슬롯에서는 더 많이 남는다. 2016·2018 표본은 PAGE_TITLE 행이 0개여서 URL 대체 경로 확인이 특히 중요했다. 위 날짜별 비율은 전체 날짜/연도의 통계가 아니다.

## 이 결과로 말할 수 없는 것

1. “누락 0”은 **현재 Python 정책과 상세 게이트의 보존성 회귀 점검**이다. 권고안이 현재 후보 규칙의 필요조건이므로 같은 신호 dict를 사용하면 보존은 논리적으로 따라온다. 실제 중요 사건을 찾아냈다는 품질/recall 증거가 아니다. 잔존율은 표본의 측정값이며, Spark/SQL 입력·정규화 동등성, dedup·군집·점수·intake·28일 burst는 별도 검증한다.
2. 471개는 게시 이슈/고유 사건 수가 아니다. GMS 처리 가능량·크레딧 절감률도 측정하지 않았다.
3. 전체 모집단의 현재일/28일 기준선 생성·전송 비용은 이 잔존율에 **포함하지 않았다**. 최종 경로의 스캔·다운로드·집계 비용은 더 필요하다.
4. `7TB × 39.78%`로 전체 GCS export 크기를 추정하면 안 된다. ZIP·gzip·Parquet의 컬럼과 압축 특성, 시기별 분포가 다르다.
5. BigQuery 검색량/과금·GCS 보관/전송 비용, 서버 처리 시간 및 1노드/2노드 확장 효과는 별도 측정 대상이다.

## 다음 실행 판단

**사전 필터 경로는 PoC를 계속할 근거가 있다. 전체 구축을 승인할 근거는 아직 없다.** 필터의 행 감소만으로 10배 개선을 가정하지 않는다. 필요한 컬럼만 내보내는 바이트 축소, 전체 모집단 집계 경로, Spark 처리율과 사건별 GMS 비용을 합쳐 마감/예산을 판정해야 한다.

실제 BigQuery 단계에는 실행 가능한 GCP 프로젝트·인증·비용 상한이 필요하다. 확보 후 같은 14일의 후보 상세 및 전체 모집단 집계 쿼리를 dry-run하고, 작은 실제 export의 바이트·전송 시간 및 Spark 후보/집계 동등성을 측정한다. 이번 검사는 유료 쿼리·GMS 대량 실행을 승인하지 않는다.

## 재현 근거

- [측정 스크립트](../spark-pipeline/tools/measure_gdelt_prefilter.py)
- [2024년 기존 표본 결과](../output/prefilter-feasibility-20260915/local-result.json)
- [과거 연도 추가 표본 결과](../output/prefilter-feasibility-20260915/historical-result.json)
- [현재 reference 정책](../spark-pipeline/classet_spark/candidate_policy.py)

두 도구는 `AI/spark-pipeline`에서 `python -m tools.…`로 실행한다. 저장소 밖 ZIP 자료 위치를 `--input-dir`로 명시하고 여러 폴더면 옵션을 반복한다. `sys.path`를 조작하거나 개인 표본 경로를 자동 선택하지 않는다.

기존 표본: `python -m tools.measure_gdelt_prefilter --input-dir ../output/gms-cost-pilot-20241204-0000/raw --input-dir ../output/gdelt-real-sample --output ../output/prefilter-feasibility-20260915/local-result-reviewed.json`

추가 다운로드 포함: `python -m tools.measure_gdelt_prefilter --download-extra --output ../output/prefilter-feasibility-20260915/historical-result-reviewed.json`

다운로드 없이 추가 표본만 재검사: `python -m tools.measure_gdelt_prefilter --input-dir ../output/prefilter-feasibility-20260915/raw --output ../output/prefilter-feasibility-20260915/historical-result-reviewed.json`

입력 24개 이름·SHA-256은 [고정 표본 manifest](../spark-pipeline/tests/fixtures/prefilter-archives-20260915.json)에 저장소 파일로 보관했다. 공개 `baseUrl + name`에서 별도로 확보한 ZIP을 한 폴더에 두어 재현할 수 있다. `--sample-manifest`를 지정하면 누락·추가 파일·hash 불일치·동일 이름 다른 내용은 거부한다. 원래 결과 JSON은 `AI/output`에 있어 저장소 checkout만으로 열리지 않으며 팀 공유가 필요하다. 새 도구 출력은 원래 JSON을 덮어쓰지 않는 이름을 권고한다.

> **리뷰 반영 이유** 입력 디렉터리와 고정 hash 목록을 분리해야 다른 개발자가 같은 자료인지 확인할 수 있다. 입력이 없는데 성공한 측정처럼 보이지 않도록 빈 입력도 오류로 처리한다. 도구는 repository-only `tools` 패키지이고 wheel 포함 목록에는 넣지 않는다.

## 후속 개선: 단계별 축소와 URL 중복 제거

같은 24개 ZIP을 다시 읽어, 기존 넓은 필터와 아래 두 단계의 상세 기사 필터를 비교했다. 새 다운로드/GMS 호출은 없었다. 기존 정책과 충돌할 수 있는 코드는 수정하지 않고 별도의 [실험용 필터 모듈](../spark-pipeline/classet_spark/prefilter_policy.py), [비교 도구](../spark-pipeline/tools/refine_gdelt_prefilter.py), [테스트](../spark-pipeline/tests/test_prefilter_policy.py)를 추가했다. 결과는 [refined-result.json](../output/prefilter-feasibility-20260915/refined-result.json)에 남겼다.

### 권고하는 거름망

**상세 기사용 첫 개선안은 `economy_or_korea_watch`다.** 아래 중 하나를 만족하면 남긴다.

1. 현재 정책의 제목/URL 경제 신호가 있다.
2. WATCH(전쟁·감염병) 신호가 있고, 한국 관련 제목 또는 한국 출처 신호가 있다.

단순히 한국 위치/매체 또는 경제 테마가 있다는 이유만으로 무조건 상세 기사를 가져오지는 않는다. 현재 reference 정책의 모든 일반 후보는 위 조건에 들어가며, burst 후보도 경제 신호가 필수라 들어간다. 한국 계엄 같은 경제 어휘 없는 사건도 두 번째 경로로 보존된다. **기존 정책이 못 찾는 실제 중요 사건까지 검증됐다는 뜻은 아니다.**

더 좁은 `candidate_or_possible_burst`는 기존 일반 후보 또는 burst 판정의 기사측 필요조건을 통과한 행만 남긴다. 실제 28일 통계로 burst가 확인됐다고 간주하지 않고, 확인되면 후보가 될 수 있는 행까지 보존한다. 이 조건은 최종 정책의 더 많은 부분을 복제하므로 정책 동등성·변경 유지 비용이 커진다. 최대로 줄이는 기본값이 아니라 다음 검증용 대안으로 둔다.

### 같은 표본의 결과

| 단계 | 중복 제거 전 상세 행 | 전체 유효 행 대비 | gzip 바이트 | 전체 동일 압축 대비 |
| --- | ---: | ---: | ---: | ---: |
| 기존 넓은 필터 | 17,678 | 34.73% | 78,503,293 | 39.78% |
| 권고: 경제 신호 또는 한국 관련 위험 사건 | 1,533 | 3.01% | 5,937,740 | 3.01% |
| 추가 검증용: 일반 후보 또는 잠재 burst 후보 | 557 | 1.09% | 2,025,903 | 1.03% |
| 필터 전 전체 유효 행 | 50,897 | 100% | 197,365,037 | 100% |

※ 이 표의 gzip 바이트는 **정렬된 archive 입력을 하나의 스트림으로 압축한 크기**다. 앞선 archive별 합과 절대값을 교차 인용하지 않는다.

이번 실행은 archive별 gzip 합이 아니라 정렬된 archive 입력을 하나의 gzip 스트림으로 압축했다. 앞선 표와 압축 바이트가 조금 다른 이유이며, **동일 실행 안에서만 비율을 비교**한다. gzip 전체 원래 행 기준이고 컬럼을 줄이지는 않았다.

권고안은 기존 상세 행 17,678개 대비 **추가 91.33% 감소**, 전체 유효 행 대비 **96.99% 감소**다. reference 일반 후보 **471행**, 잠재 burst 기사 **232행**에 대한 정책 보존성 회귀 점검의 위반은 0이었다. 같은 신호를 쓰는 현재 필요조건 관계에서 따라오는 결과이지, 현실의 사건 recall을 측정한 것이 아니다. 두 집합은 겹치므로 703개 독립 후보로 합산하지 않는다. 가장 좁은 조건의 557개는 두 집합의 합집합이다. 게시 이슈 수가 아니다.

권고안의 시기별 행 잔존율은 이 표본에서 2016년 1.61%, 2018년 2.52%, 2020년 3.67%, 2022년 3.25%, 2024년 3.20%, 2025년 3.24%였다. 각 연도의 전체 통계가 아니라 선택 슬롯의 결과다.

### URL 중복 제거는 어떻게 적용했나

현재 Spark는 URL 정규화 후 articleKey별로 `candidateScore 내림차순 → observedAt 오름차순 → sourceArchive → rowNumber`로 대표를 고른다. 같은 순서를 Python reference 점수로 모사했다. 전역 11년 dedup이 아니라 **KST 월별 Spark 실행을 가정한 scope**로 묶었다. 실제 실행이 하루 단위면 하루 scope로 다시 측정해야 한다. 양 스트림을 같은 scope에서 함께 비교했다.

전체 유효 50,897행의 대표는 50,886개였다. 넓은 필터는 대표 선택 후 17,672개로 6개 줄었고, 권고안 1,533개·더 좁은 대안 557개는 중복 제거로 줄지 않았다. **이 표본에서 URL 중복 제거의 추가 절감은 작았다.** 같은 사건의 서로 다른 기사/매체를 URL 중복으로 지우지는 않았다.

필터 전 전체 모집단의 대표를 기준으로 비교했을 때, 일반 후보 471개와 잠재 burst 기사 232개의 키·대표 원본 위치가 모두 같았다. 이번 표본에서는 필터를 먼저 적용한 방식에서도 추가 키/대표 차이가 없었지만, 일반적인 안전성을 증명한 것은 아니다. 더 높은 점수의 비후보 행을 먼저 버리면 낮은 점수 후보가 살아날 수 있으므로 **정규화·전체 scope 대표 선택 → 전체 모집단 통계와 상세 기사 경로 분리 → 상세 기사 필터** 순서를 권고한다.

정렬·중복 제거 이후 출력 gzip은 권고안 5,648,118바이트, 더 좁은 대안 1,928,319바이트다. 출력 정렬도 압축률을 바꾸므로 이 차이를 모두 중복 제거 효과라고 해석하지 않는다. 중복 절감은 행 수와 대표 동일성으로 확인한다.

### 왜 557개 대신 1,533개를 먼저 권고하나

> **개선 이유** 기존 넓은 필터는 한국 매체의 비경제 기사나 관련성이 낮은 WATCH 기사까지 받아 용량이 컸다. 현재 정책의 필요조건을 이용하면 경제 어휘 없는 한국 위험 사건과 잠재 burst를 보존하면서 상세 입력을 크게 줄일 수 있었다. 권고안은 경제 관련 주변 기사도 남겨 가장 좁은 조건보다 여유가 있고, 최종 후보 정책 전체를 SQL로 복제하는 부담도 상대적으로 작다. 다만 GMS 정확도·골드셋 recall·Python/Spark 정규화 동등성이 검증되지 않았으므로 **실험용 상세 기사 필터**로만 권고하며 제품 적용 완료로 표시하지 않는다.

> **중복 제거 이유와 한계** 같은 URL만 정리하고 기존 대표 선택 순서를 보존해야 출처·시각·점수가 달라지지 않는다. 같은 사건의 다른 매체는 family/사건 연결 작업으로 따로 다룬다. 표본에서 효과가 작았다고 전체 역사에서도 작다고 단정하지 않는다. 월별/handoff 간 ID·중복 정책까지 해결됐다는 뜻도 아니다.

### 안전 조건과 남은 검증

- 이 필터는 **기사 상세 경로 전용**이다. 전체 모집단의 일별 테마/매체/지역 통계와 28일 기준선은 필터 전 대표에서 만들고 별도로 전달한다. 상세 경로가 3%라고 전체 스캔/적재/처리 비용이 3%가 되는 것은 아니다.
- 28일 baseline/실제 burst 활성화, Spark SQL 행·점수·대표·후보 동등성, 골드셋 사건 recall, BigQuery 쿼리/export 바이트·비용, 서버 처리 시간은 후속 gate다. 로컬 환경에 java 실행 경로가 없어 이번에는 Spark 비교를 수행하지 않았다.
- 모듈은 `candidate-detail-v1-experimental`로 표시했다. 운영 Spark CLI나 BigQuery 쿼리를 자동 변경하지 않았다. 실제 입력 경로 적용은 위 gate 통과 후 한다.
- 원래 7개 테스트 중 정책 공식을 복제한 512조합 테스트는 교체했다. 실제 어휘 목록·채널·한국 매체·언어·한국 위치·테마 입력에서 제목을 합성하고 `classify_candidate`를 직접 호출해 `isCandidate → gate`를 검사한다. 테마/위치만 있는 비경제 입력도 포함해 신규 정책 경로의 누락을 감지한다. 유한한 회귀 표본이므로 미래 모든 정책 경로의 완전한 증명은 아니다.
- `candidate-detail-v1-experimental` 모듈은 wheel에 포함되지만 운영 CLI의 전체 import graph가 이를 불러오지 않는지 별도 프로세스 테스트로 고정했다. 도구의 넓은 비교 필터도 `koreaScope`·채널·한국 제목 신호를 실제 분류 반환값에서 사용한다. 경제 어휘의 넓은 비교 조건은 기존 설계대로 hard-negative 제목도 남기므로 final `explicitEconomySignal`로 단순 치환하지 않았다.
- 실행 시작/끝의 policy·Spark 소스·필터 hash가 동일함을 확인했다. 입력 hash와 결과를 함께 보관하고 정책이 바뀌면 재측정한다.

재현(패키지 폴더에서): `python -m tools.refine_gdelt_prefilter --input-dir ../output/gms-cost-pilot-20241204-0000/raw --input-dir ../output/gdelt-real-sample --input-dir ../output/prefilter-feasibility-20260915/raw --sample-manifest tests/fixtures/prefilter-archives-20260915.json --output ../output/prefilter-feasibility-20260915/refined-result-reviewed.json`

하루 실행 가정 비교: 같은 명령에 `--dedup-scope kst_day`를 더한다. `all_input`은 제한된 비교 실험용이며 11년 전역 dedup 운영 옵션으로 사용하지 않는다.

> **테스트 수정 이유** 테스트 내부에 후보 공식을 다시 쓰면 실제 정책이 바뀌어도 테스트만 계속 통과할 수 있다. 실제 분류 함수를 호출하는 데이터 기반 회귀로 바꾸고, 실험 코드가 운영 경로에 우발적으로 연결되지 않게 경계를 고정했다. 운영 후보 정책·Spark 구현은 변경하지 않았다.

리뷰 반영 검증: `tests/test_prefilter_policy.py`와 [도구 테스트](../spark-pipeline/tests/test_prefilter_tools.py) **20개 통과**. 입력 manifest 검증·충돌/빈 입력 거부, 실제 정책 어휘·출처/위치 경로, 운영 CLI import 경계, HTML entity·태그·전각 문자·복수 공백·URL 슬러그의 Python 처리 반례를 확인했다. SQL 반례의 Python 기대값을 만든 것이지 BigQuery에서 통과를 확인한 것은 아니다.

24개 고정 ZIP도 다운로드 없이 다시 읽었다([리뷰 후 결과](../output/prefilter-feasibility-20260915/refined-result-reviewed.json)). 원래 결과와 전체 count 필드가 동일했고, 상세 **1,533행(3.01%)**, 일반 후보 대표 **471개**, 잠재 burst 대표 **232개** 및 대표 동일성 결과가 유지됐다. 실행 시작/끝에 정책·Spark 소스·게이트 hash가 같았으며, 원래 측정 후 다른 작업에서 변경된 Spark 기준선 코드의 새 hash는 리뷰 후 결과에 별도로 기록됐다. 그 운영 코드 변경은 이번 사전 필터 리뷰 반영 작업의 변경이 아니다.

리뷰 후 실행은 Python **3.12.14 / zlib 1.3.2**, 원래 실행 환경은 Python **3.14.6 / zlib-ng 1.3.1**이다. 입력 hash와 행 수는 같아도 gzip 절대 바이트는 달라졌다: 리뷰 후 전체 194,478,611바이트, 권고안 5,852,179바이트(해당 실행 내 3.009%). **압축 구현이 다른 실행의 절대값을 같은 것으로 취급하지 않는다.** 위 원래 표는 원래 JSON의 수치를 유지했다.

> **재현성 추가 보완 이유** 같은 gzip level만으로 환경 간 압축 바이트까지 동일하다고 보장할 수 없다. 재검사에서 확인한 런타임 차이를 문서에 남겼고, 다음 도구 출력부터 Python·zlib compile/runtime 버전·level을 자동 기록한다. refinement 소스 hash도 두 도구와 공유 입력 모듈까지 확장했다. 이 metadata 보완은 위 재검사 완료 후 적용했으므로, 기존/리뷰 후 JSON에 새 runtime 필드가 이미 있다고 표시하지 않는다.

## BigQuery PoC의 필수 상위집합 검증 — 아직 미실행

Python 술어를 그대로 SQL로 복사했다고 보존성을 선언하지 않는다. SQL 구현·내보내기·Spark 입력 어댑터는 아직 없다. 다음을 PoC 통과 조건으로 둔다.

1. 같은 14일·양 스트림의 고정 입력, 정책 hash와 dedup scope를 정한다. ZIP과 BigQuery 원천이 다르면 먼저 대응 가능한 원본 행과 coverage 차이를 확인한다. URL만 같아도 날짜·대표·출처가 다를 수 있으므로 `(관측시각, stream, canonicalUrl, 정책 입력 행 digest)`도 비교한다.
2. 실제 정책 어휘 목록에서 SQL 조건을 생성한다. RE2에는 lookbehind를 쓰지 않고 경계를 `(^|[^0-9a-z])…([^0-9a-z]|$)`로 표현한다. 복수 공백, NFKC 및 casefold 차이, 한국어, NULL, 빈 PAGE_TITLE, URL 슬러그/percent-decoding, `srclc:kor`, 도메인 접미사·가짜 유사 도메인 반례를 추가한다. [BigQuery 문자열·정규식 함수](https://docs.cloud.google.com/bigquery/docs/reference/standard-sql/string_functions), [RE2 문법](https://github.com/google/re2/wiki/Syntax).
3. HTML entity decoding은 원문과 NFKC본을 함께 검색하는 것만으로 보장되지 않는다. 예를 들어 `&#101;conomy`는 Python unescape 후 `economy`가 된다. 검증된 decoder를 쓰거나 해독/정규화가 불확실한 행을 SQL에서 **보수적으로 통과**시킨다. `<b>eco</b>nomy`처럼 태그 제거 후 단어가 이어지는 반례도 검사한다. 폴백으로 늘어난 잔존율을 별도로 측정한다.
4. 날짜 범위를 동일하게 제한한 전체 모집단 집계 쿼리와 상세 게이트 쿼리를 **각각 dry-run**한다. `totalBytesProcessed`, 참조 컬럼·테이블, 쿼리 hash를 기록한다. 두 쿼리가 별도 전체 스캔을 하면 둘 다 예산에 합산한다. materialization 재사용의 쓰기·저장·후속 읽기 비용도 별도다. 유료 실행 전 `maximumBytesBilled`와 프로젝트 실행 권한을 확정한다. [dry-run·비용 통제](https://docs.cloud.google.com/bigquery/docs/best-practices-costs).
5. 작은 실제 실행 후 **SQL 게이트 통과 URL 집합 ⊇ Python 게이트 통과 URL 집합**, 그리고 대응 행 키/digest의 상위집합을 검사한다. Python-only 집합이 하나라도 있으면 실패로 기록하고 반례를 고친다. 그 다음 전체 모집단 dedup 대표·일별 집계·baseline·burst·후보·점수·intake 선별을 Spark와 비교한다. 실제 export bytes·GCS/전송 비용·서버 시간은 별도로 측정한다.

> **SQL 검증을 추가한 이유** 동일 Python 신호에서 보존성 점검이 통과해도 다른 정규식 엔진·제목 처리·원천 스키마에서는 필요한 행을 잃을 수 있다. SQL 상위집합과 전체 모집단 집계 동등성이 실제 통과해야 상세 기사 3% 측정값을 운영 경로 설계에 사용할 수 있다. 절차를 정의한 것이며 실제 BigQuery 검증 완료를 뜻하지 않는다.

## 커밋 전 최종 검증

- 최종 도구로 같은 24개 고정 ZIP을 다시 검사했다. [최종 실행 결과](../output/prefilter-feasibility-20260915/refined-result-commit-verified.json)는 Python 3.14.6 / zlib-ng 1.3.1의 runtime과 정책·Spark·두 도구·공유 입력 모듈의 source hash를 포함한다. 실제 다운로드/GMS 호출은 없었다.
- 원래 JSON과 `counts`, `stages`, 전체/대표 gzip 바이트, 전체 scope 고유 URL 수, 후보/잠재 burst 대표 수, archive별 hash·count가 모두 같았다. 상세 **1,533행(3.011965%)**, 일반 후보 대표 **471개**, 잠재 burst 대표 **232개**다. 최종 압축 환경이 원래 환경과 같아 gzip 바이트도 원래 수치로 재현됐다.
- 사전 필터·도구·후보 정책·Job0·기간 재개 테스트 **86개 및 subtest 8개 통과**. `.venv`에 시간대 데이터가 보이지 않아, 이미 설치된 번들의 `tzdata/zoneinfo`를 `PYTHONTZPATH`로 지정했다. 의존성을 설치하거나 운영 코드를 수정해 테스트를 우회하지 않았다.
- 재현 테스트 명령(패키지 폴더): `python -m pytest tests/test_candidate_policy.py tests/test_gdelt_hdfs_ingest.py tests/test_gdelt_ingest_range.py tests/test_prefilter_policy.py tests/test_prefilter_tools.py -q`. Windows에서는 올바른 tzdata 설치 또는 `PYTHONTZPATH`가 필요하다.
- **미검증:** Java 부재로 Spark 실행 테스트, GCP 도구/인증 부재로 실제 BigQuery SQL·dry-run·export, 서버/HDFS·11년 완주·GMS 비용/품질. 로컬 실험용 변경을 검증한 것이며 제품 도입 완료가 아니다.
- 이번 커밋 대상은 상세 게이트·측정 도구·관련 테스트·입력 manifest·측정/계획 문서다. 다른 작업의 Spark 기준선 변경(`README.md`, `cli.py`, `parse_filter.py`, `test_spark_pipeline.py`)은 포함하지 않는다.
