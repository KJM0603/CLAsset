# 2017년 1년 백테스트 E2E rehearsal 실행 계획 (2026-09-16)

작성일: 2026-09-16
상위 계획: [장기 이슈 카탈로그 계획 4판](MONTHLY_ISSUE_CATALOG_PLAN_2026-09-16.md)
상태: **실행 전 계획. 봉인 holdout·비용 임계값·registry snapshot 동결 전에는 BigQuery export와 GMS 호출을 시작하지 않는다.**

## 0. 한 줄 결론

2017년 한 해를 대상으로 **BigQuery → HDFS → Spark → 제한된 GMS 표본 → delivery → Back import → 새 백테스트 결과 → 화면**을 연결한다. BigQuery와 Spark는 1년 전체를 처리하지만 GMS는 사전에 고정한 30개 후보만 처리하고, 게시 0건일 때만 사전에 고정한 예비 30개까지 확장한다. 이 실행은 1년 전체 뉴스 카탈로그 완성이 아니라 **처리 가능성·시간·비용·화면 연결을 재현하는 rehearsal**이다.

## 1. 범위와 버전

| 항목 | 값 |
| --- | --- |
| 백테스트 기간 | `2017-01-01` ~ `2017-12-31` |
| 뉴스 관측일 기준 | KST calendar day |
| burst warm-up | `2016-12-04` ~ `2016-12-31`의 population theme counts |
| BigQuery 프로젝트 | `project-791f0e83-0a18-4898-9f7` |
| 처리 단위 | BigQuery export와 Spark는 월별 12 shard, 후보 선택은 연간 통합 |
| GMS 모델 | `gpt-5-nano` |
| GMS 설정 | reasoning `low`, completion cap `4000` |
| GMS 1차 표본 | 후보 30개 |
| GMS 예비 표본 | 추가 30개. 1차 게시 0건일 때만 실행 |
| GMS campaign hard cap | 전체 검증 누적 `7,000` credits. 1차 run 상한은 `2,000` |
| AI 결과 버전 | `rehearsal-2017-<commit>-<policy-digest>` 형식 |
| registry | rehearsal 전체에서 하나의 immutable snapshot 사용 |
| reducer | 기본 `OFF`. 승인된 reducer 비교는 별도 run ID |
| Back 환경 | 운영 DB와 분리된 검증 환경 |
| 운영 ACTIVE 변경 | 금지 |

2017년을 선택한 이유는 세 가지다.

1. 사용자가 요청한 첫 1년 예시다.
2. 엔진 기본 지원 범위 `2015-03-01`~`2026-07-31` 안에 있어 금융 백테스트와 결합할 수 있다.
3. 과거 기사 원문 확보가 어려운 시기이므로 장기 백필의 현실적인 실패 경로를 일찍 확인할 수 있다.

## 2. 이번 실행이 답할 질문

| 질문 | 이번 실행의 답 |
| --- | --- |
| BigQuery에서 1년 데이터를 가져올 수 있는가 | 월별 export 12개, 전체 행·바이트·job ID·해시로 판정 |
| 단일 NodeManager Spark가 1년을 처리할 수 있는가 | 월별 wall time, 총 wall time, partition·executor·peak memory로 판정 |
| GMS 비용을 제한할 수 있는가 | 30개 + 조건부 30개는 2,000 run cap으로 판정. 통과 후에만 전체 7,000 안에서 품질 표본 확대 |
| 결과가 Back과 화면에 도달하는가 | 비합성 handoff import, 버전 고정 결과, 구간 이슈 목록·상세 화면으로 판정 |
| 2017년 뉴스 전체가 적절한가 | **이번 실행만으로는 확정하지 않음.** sealed holdout recall과 게시 결과 사람 검토만 보고 |
| 11년이 가능한가 | 1년 실측을 11년으로 단순 확정하지 않고 연도별 데이터량·원문 확보율을 넣어 조건부 추정 |

## 3. 비목표

- 2017년의 모든 주요 뉴스를 GMS로 완성하지 않는다.
- 연 9/12/18건 정책을 운영 기본값으로 확정하지 않는다.
- 2017년 실측을 11배 해 11년 비용·시간을 확정하지 않는다.
- 현재 없는 `IssueRanker` 또는 Back family dedup이 구현됐다고 가정하지 않는다.
- 특정 사건명·날짜 예외를 정책에 추가하지 않는다.
- 운영 issue dataset을 ACTIVE로 바꾸지 않는다.

## 4. 실행 전 필요한 코드·자료

현재 하루 E2E는 완료됐지만 1년 rehearsal에 필요한 아래 항목은 아직 완성된 운영 경로가 아니다.

| # | 작업 | 산출물 | 완료 조건 |
| --- | --- | --- | --- |
| P0-1 | 사건 taxonomy와 어휘 registry 초안 | `market-event-taxonomy.v1.json`, `market-lexicon.v1.json` | 금리·환율·무역·지배구조·재정·시장규제·거시·에너지·보건·지정학 포함 |
| P0-2 | tuning + sealed holdout | tuning 20~30건, 2017을 포함한 sealed holdout 20건 이상 | 별도 검토자가 contemporaneous 근거로 holdout을 만들고 manifest hash만 먼저 공개. 정책 recall 분모는 GDELT 원본 존재 확인 사례로 고정 |
| P0-3 | 정책·정규화 동등 테스트 | Python/Spark/SQL fixture + 실제 하루 전량 diff | holdout `MUST_KEEP` 보존 100%, `SparkPass \ BigQueryPass=0`, Unicode·한글 경계·HTML·URL·RE2 반례 통과 |
| P0-4 | 범용 월별 BigQuery exporter | query 생성기 + manifest writer | 날짜·KST 경계·schema·job ID·bytes·row count·SHA-256 자동 기록 |
| P0-5 | 연간 후보 sampler | 고정 seed sample manifest | 결과를 보기 전에 1차 30·예비 30을 모두 확정하고 hash 고정 |
| P0-6 | 1년 실행 보고서 도구 | Markdown/JSON report | 네 비용·시간 구간과 퍼널 수치, 중단 사유를 한 파일로 집계 |

P0-1~3이 없으면 1년 전체를 처리해도 지배구조 같은 사건이 앞단에서 누락됐는지 알 수 없다. tuning 100%는 성공 증거가 아니며, holdout 실패 후 같은 사례에 맞춰 어휘를 추가하지 않는다. P0-4가 없으면 월별 수동 쿼리·다운로드 과정에서 재현성과 과금 기록을 잃는다. P0-5가 없으면 결과를 본 뒤 유리한 후보를 고르는 선택 편향이 생긴다.

### 4.1 2026-09-17 구현 상태

| 항목 | 상태 | 근거 |
| --- | --- | --- |
| P0-1 | **초안 구현** | 10개 category와 지배구조 어휘를 포함한 DRAFT JSON, registry 검증·digest 코드. 운영 필터에는 미연결 |
| P0-2 | **도구 구현, 자료 미작성** | private JSONL의 시점·근거 검증, SHA-256 commitment 생성·재검증. 실제 holdout은 별도 검토자가 작성해야 함 |
| P0-3 | **부분 검증 진행** | Python 참조 matcher, registry 기반 BigQuery SQL 생성기, Unicode·한글 경계·HTML·URL 반례 테스트를 구현했다. BigQuery 0B RE2 smoke는 diff 0이고 기존 하루 상세 export 측정도 완료했다. 다만 봉인 holdout, 실제 하루 전체 모집단의 `SparkPass \ BigQueryPass=0`, 서버 Spark 실행은 미완료이므로 통과 선언은 금지한다. 상세 근거는 `POLICY_REGISTRY_P0_3_VALIDATION_2026-09-17.md`에 있다. |
| P0-4 | **계획 생성기 구현, Cloud 실행 미검증** | KST 월 경계·UTC partition, 13컬럼 detail SELECT, 선택적 GCS `EXPORT DATA`, SQL/registry digest와 비용·job placeholder를 가진 immutable manifest를 생성한다. 기본 모드는 `PLAN_ONLY_NO_QUERY_SUBMISSION`; DRAFT registry는 적용하지 않는다. 실제 BigQuery dry-run, bucket location, GCS export는 아직 실행하지 않았다. |
| P0-5~6 | **미구현** | Phase 0 자료와 baseline 동결 후 진행 |

봉인 운영 절차는 `AI/docs/POLICY_HOLDOUT_PROTOCOL_2026-09-16.md`를 따른다. DRAFT registry를 운영 경로에 연결하거나 GMS를 호출하는 것은 이 상태표의 완료를 의미하지 않는다.

## 5. 산출물 디렉터리

예시 run ID를 `rehearsal-2017-r1`로 둔다. 실제 run ID에는 commit과 policy digest를 기록한다.

```text
AI/output/rehearsal-2017-r1/
  run-plan.json
  goldset/
  bigquery/
    dry-run.json
    jobs.jsonl
    month=2017-01/ ... month=2017-12/
    population-warmup/
    export-manifest.json
  spark/
    month=2017-01/ ... month=2017-12/
    intake-export/
    spark-run-manifest.json
  candidates/
    annual-population.jsonl
    sample-manifest.json
    sample-manifest.sha256
  gms/
    campaign/
    batch-01/
    batch-02-reserve/
  delivery/
  back/
  final-report.json
  final-report.md
```

서버의 HDFS 경로는 운영 경로와 분리한다.

```text
hdfs:///classet/gdelt/experiments/rehearsal-2017-r1/
```

## 6. Gate 0 — 실행 동결과 비용 승인

### 6.1 고정할 값

`run-plan.json`에 다음을 기록하고 SHA-256을 만든다.

- Git commit SHA와 dirty 여부.
- taxonomy·lexicon·goldset version과 digest.
- sealed holdout manifest hash와 보관자. 기대값은 정책 동결 전 개발자에게 공개하지 않음.
- 변경 전 정책의 고정 population BigQuery 잔존율·Spark candidate 수 baseline.
- `FILTER_NEGATIVE <=25%`, BigQuery/Spark 팽창 `<=2.0x` 임계값.
- BigQuery 프로젝트·쿼리 template digest·KST 범위.
- GMS model·effort·completion cap·단가·campaign 경로·상한.
- 1차·예비 sample seed와 후보 수.
- HDFS·local·GCS 경로.
- 실행자·시작 승인자·Back 검증 환경.

실행 중 commit, 사전, seed, budget cap을 바꾸면 같은 run으로 이어가지 않고 새 run ID를 만든다.

### 6.2 비용 상한

| 비용 | 상한 규칙 |
| --- | --- |
| BigQuery | 먼저 1년 detail·population 두 쿼리를 dry-run. 실제 실행의 maximum bytes billed는 해당 dry-run 합계에 사전 합의한 여유분만 더해 고정 |
| GCS | export 예상 크기와 보관 기한 기록. rehearsal 검증 후 별도 승인 없이는 장기 보관하지 않음 |
| GMS | campaign 누적 hard cap 7,000, 1차 실행 cap 2,000. 1차 gate를 통과하기 전에는 나머지 5,000을 사용하지 않음 |
| 서버 | 단일 NodeManager에서 월 shard 한 개씩 순차 실행. 동시 Spark job 금지 |

`$300` 체험 크레딧은 무제한 승인이 아니다. BigQuery 보고에는 `total_bytes_processed`, `total_bytes_billed`, 무료 할당 적용 여부, 체험 잔액 차감을 분리한다.

### 6.3 Gate 0 통과 조건

- P0-1~6이 코드 리뷰와 테스트를 통과한다.
- 하나의 immutable registry snapshot이 2017 전체 run에 고정된다.
- tuning과 holdout이 분리되고 holdout hash·비용 임계값이 정책 수정 전에 동결된다.
- dry-run 예상 bytes와 비용이 기록된다.
- GMS dashboard 시작 잔액과 확인 시각이 기록된다.
- 검증 Backend/DB가 운영과 분리됐음을 담당자가 확인한다.

하나라도 없으면 유료 실행을 시작하지 않는다.

## 7. Gate 1 — BigQuery 1개월 canary

전체 1년 전에 `2017-01` 한 달만 실행한다.

### 7.1 두 데이터 경로

1. **detail export:** 현재 13컬럼 `bigquery-jsonl` 계약에 맞는 필터 통과 기사 행.
2. **population counts:** burst 기준선용 전체 모집단의 날짜·theme별 canonical URL 고유 수.

detail 잔존율이 작더라도 population query는 전체 모집단 컬럼을 읽을 수 있으므로 비용을 따로 기록한다.

### 7.2 export 방식

브라우저 CSV 다운로드를 사용하지 않는다. BigQuery 결과를 월별 gzip JSONL로 GCS에 export한 뒤 서버가 파일을 받아 HDFS 실험 경로에 적재한다. GCS bucket과 BigQuery dataset/export 위치는 GDELT 공개 테이블과 호환되는 위치로 사전 확인한다.

각 월 manifest에 다음을 기록한다.

- query job ID, SQL SHA-256, UTC partition 범위와 KST 의미 범위.
- processed/billed bytes, elapsed time, output row count.
- object 이름·크기·SHA-256.
- detail schema 13컬럼 검증 결과.
- population 집계 schema와 날짜 coverage.

### 7.3 canary 통과 조건

- gzip 무결성 및 SHA-256 일치.
- detail의 날짜가 2017-01 KST 범위 안에 있음.
- gold fixture별 GDELT 원본 존재 여부가 먼저 확정되고, 원천 결손을 정책 누락으로 계산하지 않음.
- quarantine이 없거나 모든 격리 사유가 설명됨.
- population 일자 coverage가 warm-up을 포함해 기대 범위와 일치.
- 정책과 임계값을 freeze한 뒤 공개한 sealed holdout의 `MUST_KEEP` 누락 0.
- `FILTER_NEGATIVE` 통과율 25% 이하.
- BigQuery detail 잔존율과 Spark candidate 수가 동일 population의 변경 전 정책 대비 각각 2배 이하.
- 실제 하루 전량에서 `SparkPass \ BigQueryPass = 0`; BigQuery-only 행은 수와 원인을 보고.
- 실제 billed bytes가 dry-run 상한을 넘지 않음.

실패 시 나머지 11개월을 실행하지 않는다. 같은 holdout에 단어를 추가해 재시험하지 않고 새 policy version·새 holdout으로 설계를 다시 연다.

## 8. Gate 2 — BigQuery 12개월 export

canary와 동일한 query digest로 `2017-02`~`2017-12`를 순차 실행한다. 월 하나가 실패하면 그 달 이후를 자동으로 계속하지 않는다.

완료 조건:

- 12개월 detail manifest와 2016-12-04부터의 population baseline이 존재한다.
- 중복 object·누락 월·겹치는 날짜 범위가 없다.
- 월별 row count 합과 연간 manifest 합이 일치한다.
- 모든 GCP job ID와 실제 billed bytes가 기록된다.
- 재실행은 기존 object SHA와 job 결과를 확인해 `NOOP` 또는 새 run ID로 처리한다.

BigQuery 단계가 끝나면 아직 GMS 호출은 0이어야 한다.

## 9. Gate 3 — HDFS·Spark 월별 처리

### 9.1 실행 방식

- HDFS에는 월별 immutable 디렉터리로 올린다.
- Spark는 `--input-format bigquery-jsonl`을 사용한다.
- 현재 서버는 NodeManager 1개·executor 1개이므로 진정한 수평 분산 성능을 주장하지 않는다.
- 월 shard를 하나씩 처리하고, 이전 population counts를 `--baseline-theme-counts`로 제공한다.
- detail 입력의 burst 평가는 해당 월의 `--population-theme-counts`를 사용한다.
- 첫 달은 `--skip-data-write` 진단을 먼저 통과한 뒤 실제 intake export를 쓴다.

명령 구조 예시:

```bash
python -m classet_spark.cli \
  --input <hdfs 월별 detail jsonl.gz> \
  --input-format bigquery-jsonl \
  --output <hdfs rehearsal 출력> \
  --run-id <고정 run-id-month> \
  --master yarn \
  --baseline-theme-counts <이전 28일 counts> \
  --population-theme-counts <현재 월 population counts> \
  --intake-export <월별 intake export>
```

실제 명령은 dry-run manifest가 확정한 경로를 주입해 생성하며 사람이 경로를 손으로 바꾸지 않는다.

### 9.2 기록할 성능 수치

- YARN application ID와 exit code.
- executor·core·memory·input partition·shuffle task 수.
- 월별 raw → dedup → candidate → cluster 수.
- quarantine count와 이유.
- Spark session startup, read/normalize, candidate, cluster, export, 전체 wall time.
- driver/executor peak memory와 CPU.
- HDFS input/output bytes.

하루 E2E의 Spark 88초를 365배 한 약 8.9시간은 **초기 선형 가설**일 뿐이다. 월별 파일 수·partition·shuffle·baseline join이 달라 실제 완료 예상 시각은 1월 canary 후 다시 계산한다.

### 9.3 연간 통합과 메모리 gate

12개월 intake export를 연간 후보 ledger로 합치되 월별 원본을 보존한다. 기존 intake reader는 전체 레코드를 list에 담고 정렬하므로 다음 순서를 지킨다.

1. 1월 레코드 수·파일 크기·Python RSS를 측정한다.
2. 12개월 예상 peak가 할당 메모리의 안전 범위를 넘으면 전량 load를 시도하지 않는다.
3. 그때만 외부 정렬 또는 월별 sorted stream merge를 구현한다.
4. 메모리 안에 들어오면 현재 정렬과 결과 digest가 같은지 확인한 뒤 사용한다.

### 9.4 Gate 3 통과 조건

- 12개월 Spark job이 모두 성공하고 월 coverage가 연속이다.
- sealed holdout `MUST_KEEP`가 상한 적용 전 candidate에 모두 존재한다.
- 정책 digest와 registry digest가 12개월 모두 같다.
- 월별 BigQuery/Spark 후보 수가 변경 전 정책 대비 2배 이내다.
- 연간 population·candidate·cluster 수와 wall time이 보고서에 합산된다.
- OOM·설명되지 않은 quarantine·부분 export가 없다.

### 9.5 2017 coverage 등급

Spark 완료와 별도로 2017을 다음처럼 등급화한다.

| 등급 | GDELT slot coverage | MUST_KEEP GDELT 존재율 | 원문 확보율 |
| --- | ---: | ---: | ---: |
| `FULL` | ≥99% | ≥90% | ≥60% |
| `LIMITED` | ≥95% | ≥75% | ≥30% |
| `UNSUPPORTED` | 위 기준 미달 | 위 기준 미달 | 위 기준 미달 |

세 열 중 하나라도 낮으면 전체 등급도 낮은 등급을 따른다. 현재 과거 표본에서 2017 원문 확보율이 약 15%였으므로 개선 없이 재현되면 이 rehearsal의 기술 E2E를 계속 측정할 수는 있어도, 2017을 **뉴스 설명 지원 연도**로 승인할 수 없다.

## 10. Gate 4 — GMS 표본 고정

GMS 호출 전에 `sample-manifest.json`과 hash를 만든다. 샘플은 결과를 보지 않고 다음 순서로 고정한다.

### 10.1 1차 30개

| 층 | 개수 | 선택법 |
| --- | ---: | --- |
| 2017 `MUST_KEEP` | 최대 8 | 사람이 미리 지정한 fixture. 분기·category 중복 최소화 |
| 일반 후보 | 16 | 분기별 4개, 연간 rank 상·중 구간을 고정 seed로 층화 추출 |
| hard negative | 6 | 유사 어휘지만 게시하면 안 되는 사례 |

`MUST_KEEP`가 8개보다 적으면 부족분은 일반 후보의 같은 고정 seed 순서로 채운다. 같은 storyKey·canonical URL은 한 번만 포함한다.

### 10.2 예비 30개

동일한 seed stream의 다음 30개를 실행 전에 고정한다. 1차 30개에서 게시 가능한 이슈가 0건일 때만 실행한다. 어떤 사건이 빠졌다는 결과를 본 뒤 수동으로 후보를 교체하지 않는다.

### 10.3 GMS 호출 전 dry-run

다음을 출력하고 사람이 확인한다.

- sample manifest hash.
- 실제 `GMS_MODEL`이 `gpt-5-nano`인지.
- reasoning `low`, completion cap `4000`인지.
- prompt/completion 단가가 대시보드 대조값 `0.0005`/`0.004`인지.
- 예상 최대 호출 수와 cap 기준 최대 예약 크레딧.
- campaign 누적 상한이 `7,000`, 1차 실행 상한이 `2,000`인지.
- cache 디렉터리·campaign 디렉터리가 이 rehearsal 전용인지.

하나라도 다르면 API 요청 전에 중단한다.

## 11. Gate 5 — 제한된 GMS 실행

### 11.1 실행 설정

```text
expected model: gpt-5-nano
reasoning effort: low
completion cap: 4000
campaign max credits: 7000
run max credits: 2000
primary candidates: 30
reserve candidates: 30 (primary published=0일 때만)
maximum calls: dry-run 계산값 이상이되 run 2000과 campaign 7000을 우회하지 않음
```

첫 5개 후보를 처리한 뒤 자동으로 멈춰 다음을 대조한다.

- ledger 호출 수와 GMS dashboard 행 수.
- prompt/completion/cached token과 실청구 credits.
- 모델 이름과 응답 상태.
- length/invalid JSON/transport failure.

ledger와 실청구가 설명 없이 다르거나 같은 실패가 3회 연속이면 나머지를 실행하지 않는다.

### 11.2 완료 조건

- 1차 30개가 완료되거나 hard cap에서 정상 중단된다.
- 게시 0건이면 예비 30개의 hash와 잔여 budget을 확인한 후 한 번만 확장한다.
- 60개까지 게시 0건이면 후보를 다시 골라 비용을 쓰지 않고 **`NO_PUBLISHED_ISSUE` 실패**로 종료한다.
- 모든 성공·실패 응답의 usage와 purpose가 ledger에 남는다.
- 시작·종료 dashboard 잔액과 차감량이 기록된다.

### 11.3 2,000 이후 추가 5,000 해제 조건

다음 조건을 모두 만족할 때만 같은 campaign의 누적 상한 7,000 안에서 후속 품질 표본을 실행한다.

1. 2017 coverage가 `FULL` 또는 `LIMITED`이고 `UNSUPPORTED`가 아니다.
2. ledger 추정과 dashboard 실청구 차이가 1% 이내이거나 차이 전부가 설명·조정됐다.
3. 모델 불일치, 연속 시스템 실패, hash/manifest 불일치가 없다.
4. 1차 또는 예비 표본에서 게시 가능한 비합성 issue가 1건 이상 나왔다.
5. 추가 후보는 결과를 보기 전에 category별 최소 8~10개 목표와 고정 seed로 manifest·hash가 동결됐다.
6. 추가 실행의 예상 최대 호출 수와 예약 credits가 campaign 잔여 안에 있다.

나머지 5,000은 자동으로 전부 쓰는 예산이 아니라 **최대 허용량**이다. 위 조건이 충족돼도 필요한 표본이 채워지면 즉시 멈춘다. 2017이 `UNSUPPORTED`이면 남은 예산으로 원문이 없는 해를 억지로 채우지 않고, 다른 연도의 봉인된 품질 검증에 사용할지 별도 run plan으로 결정한다.

이번 단계의 품질 지표:

- 원문 확보율.
- 후보 중 `PUBLISH_CANDIDATE`·`NEEDS_REVIEW`·`REJECT`·계약 실패 분포.
- 고유 게시 family 수.
- 후보당·호출당·고유 게시 family당 credits.
- category별 탈락 이유.

30개 표본은 전체 단가와 계약 건강도를 보는 표본이다. category별 2~3개 결과로 해당 category의 품질을 합격/불합격 판정하지 않는다. category 품질 판정은 상위 계획 Phase 3에서 category당 최소 8~10개를 확보해 별도로 수행한다.

## 12. Gate 6 — 사람 검토와 delivery

### 12.1 사람 검토

게시된 모든 issue와 `MUST_KEEP`의 탈락 결과를 최소 2명이 검토한다.

- 사건 제목과 실제 원문의 일치.
- 사건일·발표일·시행일 구분.
- `eventType`, `primaryChannel`, `eventScope`.
- 확정 조치와 논의·전망의 구분.
- 인용 근거와 사실 설명.
- 한국 시장 전달 경로를 과장하지 않았는지.
- 동일 family 중복과 서로 다른 사건 과병합.

불일치는 조정 결과와 이유를 남긴다. 이 검토는 2017 전체 recall의 증명이 아니라 표본 품질 판정이다.

post-GMS family label이 충분한 경우 과병합 0과 pair recall 80%를 함께 계산한다. 표본이 부족하면 `INSUFFICIENT_EVIDENCE`로 남기며 성공으로 간주하지 않는다. pre-GMS reducer는 이번 기본 run에서 `OFF`이고, 비교가 필요하면 동일 sample manifest로 별도 run을 만든다.

### 12.2 delivery

사람 검토로 중대 오류가 없는 비합성 issue만 handoff에 포함한다.

```bash
python -m classet_data.delivery export \
  --draft <finalized drafts> \
  --destination <delivery dir> \
  --start 2017-01-01 \
  --end 2017-12-31 \
  --discovery GDELT

python -m classet_data.delivery validate --bundle <delivery dir>
```

완료 조건:

- delivery `VALID`, `synthetic=false`.
- manifest·issues version 일치.
- rowCount·coverage·hash 일치.
- 같은 issueId의 구조 충돌 없음.
- family 중복은 별도 보고. Back에 dedup이 있다고 가정하지 않음.

## 13. Gate 7 — Back import와 1년 화면 검증

### 13.1 검증 환경 원칙

현재 `BacktestService`는 새 결과를 만들 때 ACTIVE 경제 이슈 버전을 읽어 Result에 고정한다. 따라서 자동 구간 뉴스까지 보려면 단순 import만으로는 부족하다.

다음 중 하나를 사용한다.

1. **권고:** 운영 DB와 분리된 검증 DB에서 rehearsal 버전을 ACTIVE로 만들고 새 2017 백테스트를 실행한다.
2. Back이 명시적 `issueDataVersion`으로 rehearsal Result를 생성하는 기능을 추가한다면 그 경로를 사용한다.

운영 DB에서 임시 ACTIVE 전환 후 복구하는 방식은 사용하지 않는다.

### 13.2 순서

1. handoff를 `IMPORTED` 상태로 반입한다.
2. 버전 명시 상세 API로 각 issue가 조회되는지 확인한다.
3. 검증 DB에서 rehearsal version을 ACTIVE로 전환한다.
4. `2017-01-01`~`2017-12-31` 새 백테스트를 실행한다.
5. 생성된 Result의 `issueDataVersion`이 rehearsal version으로 고정됐는지 확인한다.
6. 최대 3개 구간 각각의 이슈 목록과 상세 화면을 확인한다.
7. 제목·날짜·사실·영향 경로·출처 링크를 확인한다.

### 13.3 화면 통과 조건

- Result가 2017 기간으로 성공 생성됨.
- Result의 금융·계산정책·이슈 버전이 모두 표시·고정됨.
- 적어도 1건의 게시 issue가 기대 구간에 겹치면 목록과 상세가 정상 노출됨.
- 게시 issue가 있지만 날짜 불일치로 아무 구간에도 나타나지 않으면 실패.
- 같은 family가 Top 3를 중복 점유하면 성공으로 숨기지 않고 correctness blocker로 기록.
- 게시 0건이면 빈 화면이 정상 동작해도 E2E 뉴스 노출 검증은 실패로 판정.

## 14. 최종 보고서

### 14.1 필수 표

| 구간 | 필수 수치 |
| --- | --- |
| BigQuery | job 수, processed/billed bytes, export rows/bytes, wall time, 체험 크레딧 차감 |
| 전송·HDFS | GCS→server 시간, HDFS upload 시간·bytes·hash |
| Spark | 12개월 wall time, 월별 raw/dedup/candidate/cluster, peak memory, application IDs |
| candidate | annual population, 1차/예비 manifest hash, goldset recall |
| GMS | 후보·호출·purpose별 tokens/credits, 실청구, 게시·탈락·실패 수 |
| catalog | registry snapshot, draft, published, unique family, 중복 family, delivery row count |
| coverage | GDELT slot, MUST_KEEP 존재율, 원문 확보율, 2017 `FULL/LIMITED/UNSUPPORTED` 등급 |
| Back | import outcome, activation 환경, Result ID, pinned versions |
| 화면 | 구간별 노출 issue ID, 상세 성공, 스크린샷 |

### 14.2 네 가지 최종 판정

1. **뉴스 적절성:** sealed holdout 보존과 게시 결과 사람 검토. 전체 2017 품질과 구간 설명력은 `미확정`으로 남긴다.
2. **처리 속도:** BigQuery·전송·Spark·AI·Back을 분리하고 전체 critical path를 합산한다.
3. **BigQuery 비용:** dry-run 대비 실제 billed bytes와 체험 크레딧 차감을 보고한다.
4. **GMS 비용:** dashboard 실청구, 후보당·게시 family당 비용, 11년 조건부 범위를 보고한다.

## 15. 성공·부분 성공·실패 정의

### 기술 rehearsal 성공

- 12개월 BigQuery·Spark coverage 완료.
- sealed holdout `MUST_KEEP`가 BigQuery·Spark에서 100% 보존되고 비용 팽창 게이트를 통과.
- GMS hard cap 준수 및 ledger/대시보드 대조 완료.
- 비합성 issue 1건 이상 delivery·import·Result 고정·화면 노출 성공.
- 중대 사실 오류와 설명되지 않은 비용 차이가 없음.

이는 제품 뉴스 정책 승인과 다르다. 상위 계획 Phase 3의 category당 8~10개 품질 평가와 최소 30개 구간의 눈가림 설명력 비교를 통과해야 제품 정책을 승인한다.

### 부분 성공

- BigQuery·Spark 1년은 완료했지만 GMS 게시 0건 또는 화면 자동 매칭 실패.
- 이 경우 처리 가능성과 앞단 비용은 증명되지만 뉴스 E2E는 미완료다.

### 실패

- dry-run 상한 초과 후 무단 실행.
- 월 coverage 누락·hash 불일치·정책 version 혼합.
- GMS model 불일치·hard cap 우회·원장 불일치.
- 운영 ACTIVE 변경.
- goldset `MUST_KEEP`가 앞단에서 누락됐는데도 전체 실행을 계속함.
- holdout 실패 후 같은 holdout에 맞춰 어휘를 추가함.
- 2017 coverage가 `UNSUPPORTED`인데 뉴스 지원 연도로 승인함.

## 16. 11년 확대 판단

1년 성공 후에도 바로 11년 전체를 실행하지 않는다. 다음 식으로 연도별 계획을 다시 만든다.

```text
연도별 BigQuery 비용 = 해당 연도 dry-run billed bytes 기반
연도별 Spark 시간 = 월별 input bytes·partition 대비 실제 처리율 기반
연도별 GMS 비용 = 후보 수 × 원문 확보율 × 실제 후보당 비용
최종 catalog 비용 = 고유 게시 family 목표와 실제 게시율 반영
```

한 production release에는 하나의 immutable registry snapshot만 사용한다. registry 변경 후 기존 연도 shard를 그대로 두고 새 연도만 다른 사전으로 처리하지 않는다. 영향받는 shard를 재실행·검증하거나, 서로 다른 registry release 사이의 연도 비교를 금지한다.

확대 순서:

```text
2017 rehearsal
→ 원문 확보가 쉬운 최근 1년 교차검증
→ 사건 밀도가 높은 2020 또는 2022 stress year
→ 연도별 shard 생산
→ 품질·비용 gate를 통과한 연도만 catalog release에 추가
```

2017이 실패하면 곧바로 지원 기간을 줄이지 않는다. 실패 지점이 BigQuery/Spark recall인지, 과거 원문 부족인지, GMS 품질·비용인지, Back matcher인지 분리한 뒤 해당 문제를 고친다. 정책 결함은 고치되, source coverage가 `UNSUPPORTED`로 남으면 금융 백테스트 기간과 뉴스 설명 지원 기간을 분리하거나 해당 연도를 제외한다. 비용뿐 아니라 데이터 coverage도 11년이 8년 등으로 줄어들 수 있는 공식 사유다.

## 부록 A. 현재 실측 기준선

| 항목 | 2024-12-03 하루 실측 | 이번 계획에서의 사용 |
| --- | ---: | --- |
| BigQuery detail | 11,791행, 2.05GB billed, 8.297초 | 2017-01 canary 예상 범위 참고. 상한으로 사용하지 않음 |
| HDFS upload | 2.42초 | 전송 경로 기준선 |
| Spark/YARN | 88초, 11,791→11,773→1,714→1,239 | 1년 선형 가설만 계산 |
| GMS+delivery | 23호출, 265.7초 | API 처리율 참고 |
| GMS 실청구 | 140.3575 credits | 단가·ledger 대조 기준 |
| 게시 | 2건 | 게시율 일반화 금지 |

## 부록 B. 담당 구분

| 역할 | 책임 |
| --- | --- |
| AI/데이터 코드 | registry·goldset·exporter·sampler·Spark/GMS report |
| GCP 실행자 | dry-run 승인, query/export job, billing 기록 |
| 데이터 서버 | GCS 수신, HDFS, Spark/YARN 실행·로그 |
| AI 검토자 2인 | goldset과 게시 결과 독립 검토·조정 |
| Back 담당 | 검증 DB import·ACTIVE·새 Result 생성·버전 확인 |
| Front 확인자 | 구간 목록·상세 화면·스크린샷 |

한 사람이 여러 역할을 맡을 수 있지만, 실행자와 결과 검토자가 같으면 보고서에 명시한다.
