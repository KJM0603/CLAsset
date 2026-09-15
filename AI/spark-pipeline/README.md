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
Windows에서 Hadoop `winutils`가 없는 경우 `--skip-data-write`로 변환·구간 보고서까지만 검증할 수 있다. Parquet/HDFS 저장 완료 판정은 Linux 데이터 서버에서 수행한다.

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

고정된 소규모 로컬 표본은 `--policy-diff-report output/policy-diff.json`을 함께 지정해 Python 참조와 Spark의 제목·URL·테마·후보 정책 필드를 행별 비교한다. 이 옵션은 전체 역사 데이터가 아니라 회귀 표본 전용이다.

## 구간 검증 해석

- `PASS`: 명시한 기대 사건이 최소 기사 수 이상 검출됨
- `FAIL`: 기대 사건 누락 또는 후보 0건
- `REVIEW_REQUIRED`: 기대 사건을 아직 정하지 않은 구간. 상위 후보를 사람이 검토해야 함

후보가 있다는 사실만으로 품질 통과 처리하지 않는다. 기준선·일반 구간은 오탐 검토가 필요하고, 사건 구간은 `expectedEvents`를 고정한 뒤 recall을 확인한다.
