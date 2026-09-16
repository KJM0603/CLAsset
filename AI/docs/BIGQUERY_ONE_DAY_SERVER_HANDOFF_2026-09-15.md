# 서버 담당자 요청: BigQuery 하루치 입력 smoke test

## 개발 측 로컬 검증 완료 (리뷰 반영)

실제 전달 압축본을 로컬 **Spark 4.1.3 / Java 17 / `local[2]`**에서 `FAILFAST` JSON reader로 읽었다. 11,791행·13컬럼, DATE 결손/범위 밖 0행, 최소 `20241202150000` / 최대 `20241203144500`, 고유 URL 문자열 11,791 / GKGRECORDID 11,788을 모두 확인했다. DATE와 SourceCollectionIdentifier는 long, 나머지는 string으로 추론됐다. 시작 약 27.150초, 읽기·검증 약 18.809초였다. 다른 로컬 Spark 회귀 검증도 동시에 돌아간 단일 관측이라 서버 성능 예상값으로 쓰지 않는다.

압축본 input partition은 **1개**였다. `local[2]`에서 성공해도 원천 읽기 병렬화/수평 확장 증명이 아니다. 서버는 아래 절차대로 해제본의 실제 partition과 YARN task 배치를 별도로 회신한다. 프로세스 exit code는 0이지만 Windows 종료 뒤 `Access denied` 경고가 남았으며 검증 성공과 종료 환경 경고를 구분한다. **서버/HDFS에서는 아직 실행하지 않았다.**

> **수정 이유:** 인계 예시가 문법상 가능하다는 설명에 그치지 않고 실제 확보한 gzip의 스키마·행 수·날짜·고유 수를 Spark로 검사했다. 로컬 압축본 읽기와 서버 해제본/HDFS 읽기의 환경 차이 및 분산 검증 한계는 남긴다.

운영 정책 도메인 수정으로 `filterRuleVersion`이 `three-net-v5.3-domain-boundary`가 됐다. 이번 JSON reader 검증은 정책을 적용하지 않으므로 파일 기대값은 그대로다. 후속 후보/burst 검증은 **이전 v5.2 baseline을 섞지 말고 새 정책으로 재생성**한다. 이후 `bigquery-jsonl` 입력 어댑터는 구현됐고 서버 skip-data-write 성공 보고와 로컬 하루치 결과가 일치했다. 모집단 집계 SQL은 실험용이며 중복 대표 선택 불일치가 남아 운영 baseline에 아직 사용하지 않는다. 아래 읽기 요청은 최초 단계의 역사적 요청이다.

## 그대로 전달할 요청

> BigQuery의 KST 2024-12-03 하루치 상세 획득 게이트 결과를 gzip JSONL로 확보했습니다. 이번에는 **파일 수신 → HDFS pilot 경로 적재 → Spark JSON 읽기 검증**만 부탁드립니다. 기존 운영 데이터와 ACTIVE 버전은 변경하지 않고, GMS·기사 원문 수집·11년 쿼리·전체 백테스트는 실행하지 않습니다.
>
> 전달 파일은 `gdelt-detail-2024-12-03.jsonl.gz`이고 **7,011,059 bytes / 11,791행 / 13개 컬럼**입니다. SHA-256은 `58d26cab0f418aafc6d592cd5a6c45c1a2fccc8149b56d641d33279ad508b789`입니다. 수신 hash와 JSON 행 수, HDFS 경로, 전송/HDFS 업로드/Spark 시작·읽기·검증 각각의 소요 시간, YARN application ID와 로그를 회신해 주세요.
>
> 실제 NodeManager 수는 아직 현재 서버에서 재확인하지 않았으므로 `yarn node -list -all`, `hdfs dfsadmin -report`, `spark-submit --version`, `df -h / /var/tmp` 결과도 부탁드립니다. executor 수·코어·메모리, 실제 입력 partition 수와 task 배치도 기록해 주세요. 노드/방화벽/자원 설정 변경은 이번 요청에 포함하지 않습니다.

## 전달물과 책임 구분

- 코드/실험 기록/이 요청서는 `feat/S15P21A607-136-entire-data` 브랜치의 커밋으로 전달한다. `dev`에 직접 반영하지 않는다.
- **데이터는 Git에 들어 있지 않다.** 로컬 파일 `AI/output/bigquery-export-20260915/gdelt-detail-2024-12-03.jsonl.gz`는 gitignored이므로 따로 첨부/승인된 파일 전송 경로로 전달해야 한다. 브랜치 pull만으로 생기지 않는다.
- 서버 담당자에게 GCP/GMS 비밀키, 계정 로그인이나 GCP 결제 활성화를 요청할 필요가 없다. 이미 확보한 파일로만 실험한다.
- 현재 `classet_spark.cli --input`은 ZIP `binaryFile` 입력이다. **이 `.jsonl.gz`를 그 옵션에 바로 넣지 않는다.** 아래 검증은 Spark JSON reader의 smoke test이며 운영 후보 정책 파이프라인이 아니다.
- 개발 측 후속 작업은 BigQuery 입력 어댑터, 원본 정책 경로와의 후보/점수/intake 대조 및 전체 모집단 baseline 생성/동등성 검증이다. 현재 `--baseline-theme-counts` Parquet 로더는 구현됐지만 이번 상세 파일은 전체 모집단 기준선이 아니다.

## 서버 수행 절차

아래 파일 경로와 HDFS pilot 경로는 담당자가 쓰기 가능한 **별도 실험 디렉터리**로 정한다. 운영 경로를 덮어쓰거나 재귀 삭제하지 않는다.

1. 파일을 수신하고 `sha256sum gdelt-detail-2024-12-03.jsonl.gz`와 `gzip -t gdelt-detail-2024-12-03.jsonl.gz`를 확인한다.
2. 별도 pilot 디렉터리에서 `gzip -dc gdelt-detail-2024-12-03.jsonl.gz > gdelt-detail-2024-12-03.jsonl`로 해제한다. **출력 파일이 없는 새 경로에서만** 실행한다. `wc -l`은 11,791, `wc -c`는 30,977,766이어야 한다. 압축본은 보관한다.
3. `hdfs dfs -mkdir -p <별도-pilot-경로>` 후 `hdfs dfs -put gdelt-detail-2024-12-03.jsonl <별도-pilot-경로>/`로 업로드한다. `-f`는 사용하지 않는다. 업로드 시간과 `hdfs dfs -ls`의 크기를 기록한다.
4. 서버에 설치된 PySpark를 기존 허용된 YARN 제출 설정으로 실행하고 아래 읽기 검증을 수행한다. `<HDFS-파일-경로>`는 3번의 파일 경로로 바꾼다. 새 패키지 설치나 운영 CLI 실행은 요구하지 않는다.

```python
from pyspark.sql import functions as F

df = spark.read.option("mode", "FAILFAST").json("<HDFS-파일-경로>").cache()
expected_columns = {
    "GKGRECORDID", "DATE", "SourceCollectionIdentifier", "SourceCommonName",
    "DocumentIdentifier", "Themes", "V2Themes", "V2Locations", "V2Persons",
    "V2Organizations", "V2Tone", "TranslationInfo", "Extras",
}
assert set(df.columns) == expected_columns
assert df.count() == 11791
assert df.filter(
    F.col("DATE").isNull() | (F.col("DATE") < 20241202150000)
    | (F.col("DATE") >= 20241203150000)
).count() == 0
df.printSchema()
print("input_partitions", df.rdd.getNumPartitions())
df.agg(F.min("DATE"), F.max("DATE"),
       F.countDistinct("DocumentIdentifier"), F.countDistinct("GKGRECORDID")).show()
df.unpersist()
```

기대값: DATE 최소 `20241202150000`, 최대 `20241203144500`; 고유 URL 문자열 11,791; 고유 GKGRECORDID 11,788. **GKGRECORDID만으로 dedup하면 행 3개가 사라질 수 있으므로 임의 dedup하지 않는다.** JSONL reader 및 FAILFAST의 근거는 [Spark 공식 JSON 문서](https://spark.apache.org/docs/latest/sql-data-sources-json.html)다. 동일 reader/assertion을 로컬 압축본에서 검증했으며, 이 HDFS 예시는 서버에서 아직 실행하지 않았다.

## 회신 양식

```text
배포/체크아웃 commit:
수신 파일 경로 / byte / SHA-256:
전송 시간:
HDFS pilot 경로 / byte / 업로드 시간:
Spark / Java / Hadoop 버전:
YARN NodeManager 목록 / 할당 가능 자원:
YARN application ID / 실제 executor 수·core·memory:
Spark 시작 시간 / 최초 읽기·검증 시간 / input partitions:
행 수 / 컬럼 / DATE min-max / 고유 URL / 고유 GKGRECORDID:
task 배치 / 실패·OOM 여부 / 로그 위치:
동일 KST 날짜의 기존 GDELT ZIP 및 저장 baseline 경로(있다면):
```

## 이번에 결론 내리면 안 되는 것

### 후속 GMS 재실행 주의 — 2026-09-16

이 요청의 HDFS 읽기/skip-data-write 검증에는 GMS 호출이 없다. 그 성공을 유료 뉴스 재실행 승인으로 해석하지 않는다. [새 모델 소수 후보 실제 검증](GMS_NANO_SMALL_RUN_VERIFICATION_2026-09-16.md)은 0/3건이며 출력 설정 검증이 선행돼야 한다.

14일 추출 재실행 시 기본 실행 8회·추정 200크레딧, 하루 2후보·전체 20후보는 **소규모 시험용**이다. candidate 1개도 추출·검수·제목 번역·제목 검수로 여러 호출이 발생한다. 후보 수를 호출 수로 계산하지 않는다. 성공 캐시와 입력/모델/프롬프트/스키마가 동일할 때만 해당 모델 호출을 생략할 수 있다. 실패 호출은 성공 캐시가 아니며 새 모델은 구모델 캐시를 재사용하지 않는다. 그러므로 “14일 재실행은 캐시라 무료”라고 보장하지 않는다.

후속 유료 실행 명령에는 `--gms-campaign-dir`, `--gms-campaign-max-credits`, `--max-gms-calls`, `--max-credits`, `--completion-cap`, `--gms-per-day-cap`, `--gms-story-cap`, `--expected-gms-model`, `--gms-cache-dir`와 단가 인자를 명시한다. 숫자는 남은 대시보드 잔액·소수 실험 단가·캐시 미적중 호출 수로 승인한 값이어야 한다. 임의로 cap을 높여 재개하지 않는다.

`BUDGET_STOPPED`는 전체 추출 완료가 아니다. 완료 후보/잔여 후보/호출 수/캐시 적중/원장 잔액을 전달하고 확대를 중단한다. 정상 잠금과 중단 원장을 지우거나 새로운 campaign 디렉터리로 우회하지 않는다. 운영 모델이 expected model과 다르면 수집 전에 중단하며 API key는 전달·변경하지 않는다.

> 수정 이유: 기존 읽기 인계 문서만 보고 서버 담당자가 14일 유료 추출까지 기본 설정으로 시작하거나 성공 캐시 존재를 가정하면 예상과 달리 중간 중단·새 과금이 발생할 수 있다. 단계와 승인 범위를 명확히 분리했다.

이 파일은 기사 본문/완성된 이슈가 아닌 **선별 전 단계의 메타데이터·URL**이며, 28일 baseline이 없다. gzip 한 파일을 그대로 읽거나 약 31MB의 해제본을 읽는 작은 실험은 충분한 input partitions를 만들지 못할 수 있다. `repartition()` 후 task 증가만으로 원천 읽기의 수평 확장을 증명하지 않는다. 이번 smoke test를 10배 가속·11년 완료·GMS 예산 충족·원천 coverage/사건 recall의 증거로 사용하지 않는다. 동일 날짜의 기존 ZIP과도 원천/시간 경계가 대응하는지 먼저 확인해야 한다.

> **요청을 이렇게 제한한 이유:** 실제 파일 전달과 서버 JSON 입력 가능성부터 확인하면, 아직 없는 운영 어댑터를 배포했다고 오해하거나 상세 3%만으로 전체 모집단 burst 기준선을 계산하는 일을 막을 수 있다. 작은 입력의 읽기 성공과 충분한 작업량에서의 병렬/수평 확장 효과를 별도 검증으로 나눈다.
