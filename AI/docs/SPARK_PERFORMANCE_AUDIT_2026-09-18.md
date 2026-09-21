# Spark 처리시간 원인 분석과 개선 기록

작성일: 2026-09-18 KST  
브랜치: `fix/S15P21A607-167-ai-pipeline-audit`

## 결론

최근 Spark 핵심 코드의 마지막 변경은 GMS가 아니라 `800f06f`의 검증 확장이다. 그 변경 중 후보 생성 단계가 동일한 기사 테마를 두 번 탐색하는 구조가 되어 있었고, baseline을 사용할 때는 과거 기준선 날짜까지 현재 날짜처럼 burst 계산한 뒤 버리고 있었다.

두 경로를 줄인 뒤 동일한 8개 ZIP, 동일한 `local[2]`, 동일한 `spark.sql.shuffle.partitions=24` 조건에서 전체 시간은 기존 기록 149.6초에서 56.5초로 감소했다. 약 62.3% 단축, 약 2.65배 개선이다.

## 무엇이 달라졌나

### 1. `800f06f`에서 추가된 후보 evidence 경로

기존 실행은 `build_candidates(article_index, bursts, observations)`에서 다음을 별도로 수행했다.

1. burst 테마와 매칭하기 위해 `article_index`를 explode -> join -> groupBy
2. baseline evidence를 붙이기 위해 같은 `article_index` 테마를 다시 explode -> join -> groupBy
3. 두 결과를 다시 `articleKey`로 join

즉, 후보를 만들기 위해 기사 전체를 다시 읽고 두 번 shuffle하는 구조였다. 현재는 관측 테이블과 기사 테마를 한 번 keyed aggregation으로 결합한다. burst 테마, baseline 상태, 최대 baseline 날짜를 한 번에 집계한 뒤 `articleKey`로 한 번만 붙인다.

### 2. baseline의 불필요한 현재 날짜 계산

baseline을 합친 입력은 현재 실행 날짜와 과거 history를 함께 가진다. 이전 흐름은 합쳐진 전체 입력을 burst detector의 left side로 사용하고, 계산이 끝난 뒤 `restrict_to_current_dates`로 history observation을 버렸다.

현재는 `current_dates`를 detector에 전달한다. 실행 날짜만 left side로 평가하고, history는 최근 baseline 범위의 right side로만 사용한다. 10년치 history 파일이 들어와도 과거 모든 날짜의 burst observation을 만들지 않는다.

### 3. counter action 감소와 phase 계측

기존에는 `archiveCount`와 `rawRowCount`를 독립 action으로 계산했다. 현재는 하나의 aggregate action으로 합쳤다. 또한 `burst_count`, `candidate_count`, `cluster_count`를 각각 독립 계측해 느린 단계가 어디인지 run JSON에서 확인할 수 있다.

## 동일 입력 검증

입력: 2022-02-21~28, 8 ZIP, raw 11,526행  
환경: PySpark 4.1.3, Java 17, `local[2]`, shuffle partitions 24, `--skip-data-write`

| 항목 | 최적화 전 `v4` | 최적화 후 `profile-after` | 결과 |
|---|---:|---:|---|
| 전체 시간 | 149.6초 | 56.5초 | 62.3% 단축 |
| raw rows | 11,526 | 11,526 | 동일 |
| dedup rows | 11,522 | 11,522 | 동일 |
| candidates | 75 | 75 | 동일 |
| clusters | 70 | 70 | 동일 |
| bursts | 88 | 88 | 동일 |
| interval article/candidate/cluster | 9,866 / 56 / 54 | 9,866 / 56 / 54 | 동일 |
| Top 후보 목록 | 동일 | 동일 | 동일 |

최적화 후 phase timing은 다음과 같다.

| Phase | 시간 |
|---|---:|
| input counter | 6.75초 |
| quarantine count | 3.17초 |
| dedup count | 9.93초 |
| burst count | 11.52초 |
| candidate count | 5.20초 |
| cluster count | 5.05초 |
| interval report | 2.99초 |

측정 파일: `AI/output/spark-random-2022-02-v4.json`, `tmp/profile-after.json`

## 이전 수치 해석 주의

과거 서버 기준선은 2024-12-03의 192 ZIP, 435,661행, YARN 1 executor/2 cores/4g에서 Spark parse-cluster 16분 12초였다. 현재 로컬 실험은 8 ZIP, 11,526행이므로 두 총시간을 직접 비교해 “몇 배 느려졌다”고 말할 수 없다.

또한 같은 8 ZIP의 과거 로컬 실행도 `v3` transform 37.95초, `v4` transform 140.01초, `shuffle1` transform 108.83초로 편차가 컸다. 따라서 JVM warm-up, Windows 파일 I/O, cache 상태, executor 자원 및 shuffle 설정을 고정하지 않은 단일 실행은 코드 회귀의 증거가 아니다. 앞으로는 같은 입력/코드/자원으로 3회 이상 실행해 median과 p95를 비교한다.

## 빅데이터 운영 기준과 네 가지 원칙

1. **3개 백테스트 구간의 적절성**: Top 20 duplicate rate, expected event Top 20/Top 3 recall, 랜덤 표본 오탐률을 최적화 전후 같은 seed로 비교한다.
2. **BigQuery credit 한도**: Spark 속도와 별개로 10년치 partition dry-run, billed bytes, 반환 행 수, GCS 전송량을 연도/고밀도 월별로 기록한다.
3. **Spark 처리 속도**: phase time, rows/sec, input partition, task 분포, shuffle read/write, spill, driver collect를 기록한다. 환경이 다르면 절대 초가 아니라 처리율로 비교한다.
4. **GMS credit과 속도**: Spark 군집 대표 기사만 intake로 넘기고, cache miss 기준 호출당 duration/credit을 잰다. `max-gms-calls`, `campaign_max_credits`, completion cap을 hard cap으로 유지하며 `usageUnknown`은 실제 비용 통계와 분리한다.

## 다음 최적화 순서

- Spark UI/event log에서 dedup window와 burst self-join의 shuffle/spill을 확인한다.
- 8/16/24/96 shuffle partitions를 같은 입력 3회씩 비교한다. 과거 서버 기록에서는 24보다 96이 파티션당 집계 크기를 줄여 OOM을 피했다.
- `sourceOptions`와 driver collect의 상한을 계속 유지한다. unbounded collect는 10년 입력에서 메모리와 GMS 입력량을 동시에 키운다.
- 속도 개선은 세 구간 Top 20/Top 3 품질, BigQuery 비용, GMS 비용을 모두 통과한 경우에만 채택한다.
