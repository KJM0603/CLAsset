# Classet GDELT Spark pipeline

GDELT GKG ZIP을 Spark로 분산 파싱하고, 원본 전체를 장기 보관하지 않아도 되도록 재생성 가능한 feature snapshot과 축소 후보를 만든다. 현재 범위는 AI 검증 전까지다.

## 출력

각 실행은 `<output>/run_id=<run-id>/` 아래에 다음을 쓴다.

- `feature_snapshot`: 정규화·URL 중복 제거된 기사 행
- `quarantine`: ZIP·필드 수·날짜·URL 오류 행
- `daily_totals`, `daily_theme_counts`, `daily_geo_counts`
- `theme_bursts`: 짧은 기준선용 `PILOT_ROBUST_BASELINE` 결과
- `candidates`: 세 그물 통과 기사와 선택 이유
- `clusters`: 날짜+정규화 제목 기준의 보수적 군집
- `ranked_shortlist`: GMS 대상 군집에 날짜별 결정적 `sparkRank`를 붙인 조회용 shortlist

`ranked_shortlist`는 `DIRECT_KOREA` 또는 `GLOBAL_TRANSMISSION` 군집만 날짜별로
`candidateScore` 내림차순 및 고정 tie-breaker로 순위를 매긴다. `CONTEXT_WATCH` 전용
군집은 감사용으로 남기되 GMS rank를 부여하지 않는다. GMS 전 최종 선정 단계(Python)는 이 rank를 우선해
구간 날짜와 일별 cap을 적용하므로, GMS는 Spark가 미리 정한 상위 기사만 확인한다.

구간 리포트에는 기존 진단용 `topCandidates`(구간 전체 Top-K)와 실제 GMS 입력을 모사하는
`gmsCandidates`(날짜별 `sparkRank <= --gms-per-day-cap`)를 함께 기록한다. 기대 사건의
`status`는 후자를 기준으로 판정하고, `topStatus`는 구간 전체 Top-K 회귀 비교용으로만 남긴다.
따라서 두 목록이 다를 수 있으며, GMS 후보 수를 바꿔 검증할 때는 `--gms-per-day-cap`을
명시한다.

실행 결과 JSON의 `phaseTimingMs`에는 archive metadata, counter, dedup, burst, candidate, cluster,
intake export 각 materialization/action의 시간이 기록된다. 전체 시간이 느릴 때 이 값을 먼저 확인하고,
`transformDurationMs`와 `reportDurationMs`를 분리해 Spark 처리와 리포트 비용을 구분한다.

GMS에 넘길 intake export는 기본적으로 날짜별 `sparkRank` 상위 100건만 JSONL로 내보낸다.
전체 ranked cluster는 `ranked_shortlist` Parquet에 남고, export manifest에는
`exportPopulation: TOP_100_PER_DAY`가 기록된다. 전체 export가 필요한 비교 실험은
`--intake-export-all`을 사용할 수 있지만, driver writer의 50,000건/128MiB 안전 상한을 넘으면
완료 marker 없이 즉시 실패한다. 현재 executor 분산 writer는 구현하지 않았으므로
`--intake-export-writer`는 `DRIVER_LOCAL`만 허용한다.

GDELT 원본의 `DATE`는 UTC지만, Spark의 `eventDate`와 그 파티션·intake export는 모두 **Asia/Seoul(KST) 달력일**이다. 예를 들어 `2024-12-02T15:00:00Z`부터 `2024-12-03T14:59:59Z`까지의 행은 `eventDate=2024-12-03`으로 처리한다. 원본 시각 자체는 `observedAt`에 UTC 기준으로 보존한다.

원본 행 파싱은 ZIP 해제까지만 Python `mapPartitions`를 사용하고, 이후 필드 분리·정규화·필터·집계는 Spark SQL 표현식으로 수행한다.

## 실행 예시

```bash
cd AI/spark-pipeline
~/venv/bin/spark-submit \
  --master yarn \
  --deploy-mode client \
  --num-executors 1 \
  --executor-cores 2 \
  --executor-memory 4g \
  --driver-memory 2g \
  --conf spark.executor.pyspark.memory=1g \
  --conf spark.executorEnv.PYSPARK_PYTHON=/home/ubuntu/venv/bin/python \
  run_pipeline.py \
  --input 'hdfs://localhost:9000/classet/gdelt/raw/date=2024-12-03/*.zip' \
  --output 'hdfs://localhost:9000/classet/gdelt' \
  --intervals intervals/demo-2024-11-12.json \
  --report output/interval-quality.json \
  --run-id sample-20241203
```

개발용 `local[2]` 실행에서는 같은 인자와 함께 `python -m classet_spark.cli --master 'local[2]'`를 사용할 수 있다.

### burst 기준선 이어 쓰기

burst 판정은 테마별 최근 `--baseline-days`(기본 28)일 기준선이 필요하지만, 한 실행은 보통 하루~며칠만 읽는다. 이전 실행이 남긴 `daily_theme_counts` Parquet 경로를 `--baseline-theme-counts`로 넘기면 그 집계를 기준선 역사로 합쳐 이번 실행 날짜만 판정한다.

```bash
  --baseline-theme-counts 
    'hdfs://localhost:9000/classet/gdelt/pilot/run_id=kst-20241124/daily_theme_counts' 
    'hdfs://localhost:9000/classet/gdelt/pilot/run_id=kst-20241125/daily_theme_counts'
```

- 이번 실행에 있는 날짜의 저장 행은 버린다. 같은 날을 다시 돌려도 이중 계산이 없다.
- 저장 집계에 없는 날은 0건이 아니라 결손으로 남아 `baselineDays`가 줄어든다. `baselineAdequacy`가 `INSUFFICIENT`면 burst를 판정하지 않은 것이고 없는 것이 아니다.
- 출력 `daily_theme_counts`·`theme_burst_observations`는 이번 실행 날짜만 담는다. 실행 결과 JSON의 `themeCountBaseline`에 사용한 경로와 역사 행 수·날짜 범위가 기록된다.
- 기준선 집계는 필터 전 dedup 기사 전체에서 만든 것이어야 한다. 후보만 남긴 입력으로 만든 집계를 넘기면 모집단이 달라져 판정이 왜곡된다. 이를 막기 위해 `daily_theme_counts`의 모든 행에 생성 규칙(`aggregationVersion`·`parserVersion`·`filterRuleVersion`·`population`)이 함께 저장되고, 로더는 이 값이 현재 코드와 다르면 `BASELINE_THEME_COUNTS_INCOMPATIBLE`로 거부한다. 이 컬럼이 없는 예전 출력은 `--baseline-allow-unversioned`를 명시할 때만 받아들이며 결과 JSON에 `UNVERSIONED_ALLOWED`로 남는다.
- 기간이 겹치는 여러 실행의 집계를 함께 넘겨도 된다. 완전히 같은 행은 하나로 합쳐 중앙값·MAD가 중복 가중되지 않게 하고, 같은 키(`eventDate`·`stream`·`theme`·`koreaScope`)에 값이 다른 행이 있으면 `BASELINE_THEME_COUNTS_CONFLICT`로 거부한다.
Windows에서 Hadoop `winutils`가 없는 경우 `--skip-data-write`로 변환·구간 보고서까지만 검증할 수 있다. Parquet/HDFS 저장 완료 판정은 Linux 데이터 서버에서 수행한다.

### BigQuery 입력

`--input-format bigquery-jsonl`을 주면 ZIP 대신 BigQuery `gkg_partitioned` 상세 export(JSONL, `.gz` 가능)를 읽는다. 어댑터(`classet_spark/bigquery_input.py`)는 13개 컬럼(`GKGRECORDID, DATE, SourceCollectionIdentifier, SourceCommonName, DocumentIdentifier, Themes, V2Themes, V2Locations, V2Persons, V2Organizations, V2Tone, TranslationInfo, Extras`)을 GKG 2.1 위치에 놓은 27필드 탭 구분 `rawLine`으로 되돌려 놓기만 하고, 이후 `normalize_gkg`·정책·집계는 ZIP 경로와 같은 코드가 그대로 돈다. 결과 JSON에는 `inputFormat`이 기록된다.

- 이 export는 취득 사전 필터를 통과한 **상세 행만** 담는다(하루의 약 3%). 모집단이 아니므로 여기서 만든 `daily_theme_counts`를 burst 기준선으로 쓰면 안 된다. 모집단 집계는 `tools/sql/bigquery_population_daily_theme_counts.sql`(설계만, 미실행)처럼 BigQuery 쪽에서 직접 만들고 `tools/compare_daily_theme_counts.py`로 Spark 집계와 키별로 대조한다.
- `stream` 가정: ZIP 경로는 파일명의 `.translation.`으로 스트림을 정하지만 export에는 파일명이 없다. 어댑터는 `TranslationInfo`가 비어 있지 않으면 `<파일명>.translation.jsonl`, 아니면 `<파일명>.english.jsonl`을 `sourceArchive`로 합성해 같은 규칙이 적용되게 한다.
- 값 안의 탭·줄바꿈은 공백으로 바꾼다. 키가 13개가 아니거나 JSON이 아닌 줄은 `BIGQUERY_SCHEMA:*`, 압축 해제·디코딩 실패는 `BIGQUERY_FILE:*`로 quarantine에 남고 실행은 멈추지 않는다.
- `tests/test_bigquery_input.py`는 같은 레코드를 JSONL과 ZIP으로 각각 흘려 정책 컬럼이 필드 단위로 같은지 확인하고, 로컬에 2024-12-03 export와 `20241202150000` 슬롯 ZIP 두 개가 있으면 실제 슬롯 비교도 수행한다(ZIP 경로의 취득 게이트 통과 행이 export에 모두 있는지, 공통 URL의 정책 컬럼이 같은지). 환경 변수 `CLASSET_BQ_SLOT_REPORT`에 경로를 주면 건수 요약 JSON을 남긴다.

## Job0: GDELT 다운로드·HDFS 적재

GDELT 다운로드는 Spark executor에서 하지 않는다. `classet-gdelt-hdfs-ingest`는 KST 하루를 UTC 전날 15:00부터 당일 15:00 **직전**까지의 15분 슬롯 96개로 바꾸고, English·Translingual GKG를 모두 받아 총 192개 ZIP을 만든다. 다운로드는 기본 동시 4개(1~16 조절 가능)로 제한 병렬 처리하며, HTTPS·ZIP CRC·SHA-256 manifest를 확인한다. 하루치 ZIP과 manifest는 고유 HDFS staging 경로로 한 번에 올린 뒤 `date=YYYY-MM-DD` 경로로 rename한다. 따라서 완료된 대상 경로는 partial input을 뜻하지 않는다.

먼저 네트워크나 HDFS 변경 없이 입력 범위를 확인한다.

```bash
~/venv/bin/classet-gdelt-hdfs-ingest \
  --date 2024-12-03 \
  --cache-dir /var/tmp/classet-gdelt-cache \
  --dry-run
```

데이터 서버에서 실제 적재할 때는 server-local cache(저장소 밖)를 지정한다. 기존 날짜 파티션을 덮어쓰지 않으며, 이미 존재하면 실패한다. 새 버전을 만들려면 원본을 지우지 말고 담당자가 HDFS 대상과 manifest를 검토해야 한다.

```bash
~/venv/bin/classet-gdelt-hdfs-ingest \
  --date 2024-12-03 \
  --cache-dir /var/tmp/classet-gdelt-cache \
  --download-workers 4 \
  --hdfs-root /classet/gdelt/raw
```

기본값 4는 GDELT에 과도한 동시 요청을 보내지 않는 보수적 값이다. 서버 네트워크와 403/429 비율을 확인한 뒤에만 `--download-workers`를 올린다. `1`은 장애 재현용 직렬 모드다.

완료 JSON의 `durationsSeconds.downloadAndVerify`와 `durationsSeconds.hdfsUpload`으로 외부 다운로드·검증과 HDFS 적재 시간을 분리해 기록한다. 두 값을 함께 남겨야 worker 수나 HDFS 설정을 조정할 근거가 된다.

`--download-only`는 HDFS를 건드리지 않고 실제 HTTPS 다운로드·ZIP 검사·local manifest 생성까지만 수행한다. 이는 HDFS 권한을 받기 전 네트워크 검증에만 사용하며, Spark 입력으로 사용하면 안 된다.

### 상세 export 입력과 burst

`--input-format bigquery-jsonl` 입력은 획득 게이트를 통과한 약 3%의 상세 행이므로 그 행으로 만든 `daily_theme_counts`는 그날 뉴스 모집단이 아니다. 이 경로의 집계는 `population=DETAIL_EXPORT_ROWS`로 저장되어 `--baseline-theme-counts` 로더가 `BASELINE_THEME_COUNTS_INCOMPATIBLE:population`으로 거부한다. burst는 별도로 만든 전체 모집단의 현재일 집계를 `--population-theme-counts`(Parquet 또는 JSONL, `population=DEDUP_ARTICLES_BEFORE_FILTER` 표기 필수)로 넘길 때만 계산하고, 넘기지 않으면 계산하지 않은 채 결과 JSON에 `burstEvaluation: SKIPPED_DETAIL_INPUT`으로 남긴다. 상세 입력에 `--baseline-theme-counts`만 주면 `POPULATION_THEME_COUNTS_REQUIRED_FOR_DETAIL_INPUT`으로 실패한다.

### 슬롯 상태와 결손 처리

15분 슬롯 하나(스트림별 ZIP 하나)는 다음 다섯 상태 중 하나로 기록된다.

| 상태 | 의미 | 기본 동작 | `--allow-missing-slots` |
| --- | --- | --- | --- |
| `DOWNLOADED` | HTTPS로 받아 ZIP CRC를 통과 | 정상 | 정상 |
| `CACHED` | cache의 검증된 ZIP 재사용 | 정상 | 정상 |
| `SOURCE_MISSING` | GDELT가 404/410 응답. 재시도하지 않음 | 하루 중단 | 기록 후 건너뜀 |
| `LISTED_MISSING` | master file list에 없는 슬롯. 요청 자체를 보내지 않음 | 하루 중단 | 기록 후 건너뜀 |
| `FETCH_FAILED` | 네트워크 오류·5xx·403/429·손상 ZIP이 `--retries`만큼 반복 | 하루 중단 | **하루 중단** |

기본값은 지금까지와 같은 all-or-nothing이다. 어떤 종류의 실패든 하루 전체가 중단되고 HDFS에는 아무것도 올라가지 않는다. `--allow-missing-slots`는 **원본 결손**(GDELT가 그 슬롯을 발행하지 않은 경우)만 허용한다. 네트워크 실패(`FETCH_FAILED`)는 이 옵션이 있어도 항상 하루를 중단시킨다. 네트워크 장애를 원본 결손으로 잘못 기록하면 나중에 복구할 수 없기 때문이다. 결손을 허용해 적재하면 manifest에 `complete: false`, `expectedSlotCount`, `missingSlots`(stream·observedAt·filename·status·httpStatus)가 남으므로 downstream Job이 결손 여부를 판단할 수 있다.

`--masterfilelist`는 GDELT master file list(`https://data.gdeltproject.org/gdeltv2/masterfilelist.txt`, `masterfilelist-translation.txt`, 또는 미리 받아둔 로컬 파일)를 한 개 이상 지정한다. 지정하면 각 슬롯을 목록과 대조해 없는 슬롯은 `LISTED_MISSING`으로 기록하고 요청하지 않으며, 받은 ZIP은 목록의 MD5와 비교한다(`md5_matches`). 목록은 약 100MB이므로 줄 단위로 스트리밍 파싱하고 GKG ZIP 항목만 유지한다. 목록 없이 실행하면 `listed`·`md5_listed`·`md5_matches`는 `null`이다.

### ledger 파일

- `<cache-dir>/date=YYYY-MM-DD/ingest-ledger.json` (`schemaVersion: gdelt-ingest-ledger.v1`): 하루의 슬롯별 기록(status·httpStatus·attempts·size_bytes·sha256·md5 대조·elapsed), 상태 집계 `slotStatusCounts`, `durationsSeconds`, `hdfsDestination`, `outcome`(`COMPLETE`/`PARTIAL`/`ABORTED`). `FETCH_FAILED`로 하루가 중단돼도 그때까지 관측한 슬롯을 기록한 뒤 오류를 다시 던지므로 재시작 위치를 복구할 수 있다.
- `<cache-dir>/date=YYYY-MM-DD/ingest-manifest.json`: HDFS로 함께 올라가는 파일. 기존 키를 유지하고 `complete`·`expectedSlotCount`·`missingSlots`·`masterfilelistSources`가 추가됐다.

ledger와 manifest에는 오류 메시지 본문을 남기지 않는다. 오류는 `code`(`SOURCE_MISSING`/`FETCH_FAILED`/`HDFS_FAILED` 등)·예외 클래스명·HTTP status만 기록한다. 완료 JSON에도 `slotStatusCounts`와 `ledger` 경로가 추가된다.

### 기간 적재: `classet-gdelt-ingest-range`

여러 날을 이어서 적재할 때는 Job0를 직접 반복하지 말고 `classet-gdelt-ingest-range`를 사용한다. 날짜는 **순차** 처리한다(Job0가 하루 안에서 이미 병렬화하므로 날짜 병렬화는 GDELT 요청만 늘린다). 각 날짜마다 먼저 `hdfs dfs -test -e <hdfs-root>/date=<day>/ingest-manifest.json`으로 이미 적재된 날인지 확인해 `SKIPPED_EXISTING`으로 넘기고(`--download-only`/`--dry-run`에서는 이 확인을 생략), 아니면 Job0를 실행한다. 기존 파티션은 절대 덮어쓰지 않는다.

```bash
~/venv/bin/classet-gdelt-ingest-range \
  --start 2024-11-25 --end 2024-12-08 \
  --cache-dir /var/tmp/classet-gdelt-cache \
  --hdfs-root /classet/gdelt/pilot/raw \
  --ledger-dir /var/tmp/classet-gdelt-ledger \
  --masterfilelist /var/tmp/masterfilelist.txt /var/tmp/masterfilelist-translation.txt \
  --allow-missing-slots \
  --download-workers 4
```

- `<ledger-dir>/range-ledger.json` (`schemaVersion: gdelt-ingest-range-ledger.v1`)은 **매 날짜 처리 후** 다시 쓴다. 중간에 죽어도 `requestedRange`, 날짜별 `status`(`PUBLISHED_TO_HDFS`/`DOWNLOADED`/`DRY_RUN`/`SKIPPED_EXISTING`/`FAILED`)·`startedAt`/`completedAt`(UTC)·`durationsSeconds`·`archiveCount`·`bytes`·`slotStatusCounts`·`error`(code·클래스명·httpStatus)·`ledgerPath`, 합계 `totals`, 그리고 아직 끝나지 않은 첫 날짜 `nextDate`가 남는다. 같은 명령을 다시 실행하면 적재된 날은 건너뛰므로 그대로 재시작해도 된다.
- 기본값은 `FETCH_FAILED`나 HDFS 오류로 하루가 실패하면 즉시 멈춘다(`stopReason: FAILED_DAY`, exit code 1). `--continue-on-error`는 실패한 날을 `FAILED`로 기록하고 다음 날로 넘어가며, 실패가 하나라도 있으면 exit code는 1이다.
- `--max-days N`은 이미 적재돼 건너뛴 날을 제외하고 최대 N일만 처리한다(`stopReason: MAX_DAYS_REACHED`). 밤사이 처리량을 제한할 때 쓴다.
- `--masterfilelist`는 기간 전체에서 한 번만 읽어 모든 날짜에 공유한다.
- 그 외 인자(`--streams`, `--base-url`, `--hdfs-command`, `--retries`, `--timeout-seconds`, `--pause-seconds`, `--download-workers`, `--download-only`, `--dry-run`)는 Job0와 같은 의미로 각 날짜에 그대로 전달된다.

고정된 소규모 로컬 표본은 `--policy-diff-report output/policy-diff.json`을 함께 지정해 Python 참조와 Spark의 제목·URL·테마·후보 정책 필드를 행별 비교한다. 이 옵션은 전체 역사 데이터가 아니라 회귀 표본 전용이다.

## 구간 검증 해석

- `PASS`: 명시한 기대 사건이 최소 기사 수 이상 검출됨
- `FAIL`: 기대 사건 누락 또는 후보 0건
- `REVIEW_REQUIRED`: 기대 사건을 아직 정하지 않은 구간. 상위 후보를 사람이 검토해야 함

후보가 있다는 사실만으로 품질 통과 처리하지 않는다. 기준선·일반 구간은 오탐 검토가 필요하고, 사건 구간은 `expectedEvents`를 고정한 뒤 recall을 확인한다.
