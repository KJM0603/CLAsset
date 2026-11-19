# AI/tools

한 달치 파이프라인을 BigQuery 부터 발행 스냅샷까지 한 번에 돌린다.

```bash
bash AI/tools/run-month.sh 2020-06            # BigQuery -> Spark -> intake (크레딧 0)
RUN_GMS=1 bash AI/tools/run-month.sh 2020-06  # 위 + GMS 추출까지
```

각 단계는 멱등하다. 중간에 죽어도 같은 명령을 다시 실행하면 이미 끝난 단계는
건너뛴다. 단계별 소요시간은 `$BASE/timings.json` 에 쌓인다.

GMS 단계는 `GMS_CAMPAIGN_DIR` 하나에 `active.lock` 을 잡고 돈다. 같은 캠페인을
쓰는 실행 두 개를 동시에 올리면 뒤의 것은 호출 0건(`GMS_BUDGET_EXCEEDED`)으로
지나가고 빈 스냅샷을 남긴다. 여러 달은 반드시 순차로 돌린다.

## 여러 달을 한 묶음으로 (export)

서비스는 종류당 한 버전만 활성화하고 통째로 교체하므로 새 묶음은 이전 기간을
전부 담은 누적 버전이어야 한다. 월별 `gms/drafts.json` 을 합쳐 기존
`export-issues` 에 넣는다. 크레딧은 들지 않는다.

```bash
cd ~/classet-data
D=""; for k in $(seq 0 98); do m=$(date -d "2018-05-01 +$k month" +%Y-%m); D="$D rehearsal-$m/gms/drafts.json"; done
PY=/home/ubuntu/venv/bin/python
export PYTHONPATH=~/S15P21A607/AI/data-pipeline:~/S15P21A607/AI/news-pipeline

$PY -m classet_data.merge_drafts --draft $D --version issues-2026.07.31-1 \
    --output merged/issues-2026.07.31-1.draft.json --expect-months 2018-05 2026-07
$PY -m classet_data.delivery export-issues --draft merged/issues-2026.07.31-1.draft.json \
    --destination outgoing --start 2018-05-01 --end 2026-07-31 --discovery GDELT
$PY -m classet_data.delivery validate --bundle outgoing/issues-2026.07.31-1
```

- `--expect-months` 에 든 달이 하나라도 없으면 병합이 실패한다. Spring 은 `coverage`
  안의 구간을 `COVERED` 로 응답하므로 빠진 달은 "뉴스가 없던 달"로 잘못 읽힌다.
  발행 0건인 달도 `drafts.json` 이 있으면 통과한다.
- 같은 `issueId` 가 두 달에 다른 내용으로 있으면 실패한다(`ISSUE_ID_CONTENT_CONFLICT`).
  한 달 안의 중복(같은 통신 기사가 URL 둘로 잡힌 경우)은 월별 발행기와 같이 첫
  사본을 남기고 보고서에 적는다.
- `--output` 이 이미 있으면 그 `generatedAt` 을 그대로 쓴다. 버전은 불변이라 재실행에
  새 시각이 붙으면 `IMMUTABLE_VERSION_CONFLICT` 가 난다. 내용을 고쳤으면 `-2` 처럼
  새 버전으로 낸다.
- 보고서(`*.report.json`)에 입력별 SHA-256, 중복·충돌·거절 이슈와 사유, 추출기
  버전 목록, `ranking` 보유 건수가 남는다. 발행 전 이 파일을 읽고 넘긴다.

## 기본값이 왜 이 값인가

기본값은 전부 실측에서 나왔다. 바꾸기 전에 근거를 같이 본다.

### `SPARK_MASTER=local[4]`

같은 달(2020-06, 305,026행)을 세 설정으로 돌렸다. 세 번 모두 산출물이
동일했다 — 군집 57,169 / 후보 80,002 / burst 38,127. 즉 의미는 같고 비용만
다르다.

| 설정 | Spark | 행/초 |
| --- | ---: | ---: |
| YARN 2코어 · 96파티션 | 940.5초 | 324 |
| YARN 2코어 · 24파티션 | 744.9초 | 409 |
| **local[4] · 24파티션** | **562.0초** | **543** |

데이터 호스트의 YARN NodeManager 가 15GB/4코어 머신 중 8GB/3 vcore 만
내주고, 그중 1 vcore 를 application master 가 가져간다. 그래서 executor 에
코어를 몇 개 요청하든 동시 실행 태스크가 2개를 넘지 못했다. `local[4]` 는
머신을 직접 쓰므로 클러스터 재설정 없이 이 상한을 벗어난다.

분산 실행이 필요해지면 `SPARK_MASTER=yarn` 으로 되돌린다. 그때는
`yarn.nodemanager.resource.{memory-mb,cpu-vcores}` 를 머신 실사양에 맞춰
올려야 위 상한이 풀린다.

### `SHUFFLE_PARTITIONS=24`

AQE 가 켜져 있어도 96 파티션 stage 는 병합되지 않고 96 태스크로 돌았다.
코어가 2개면 48 웨이브다. 24 로 줄여 같은 결과를 20.8% 빠르게 얻었다.

### `ARCHIVE_FALLBACK=` (기본 끔)

**켜지 않는다.** 켤 이유였던 "후보 200건 중 109건(55%) 본문 미확보"는 상한을
intake 선정 시점에 매기던 시절의 수치다. `e109bdb` 이후 상한은 본문이 확보된
기사에만 붙으므로, 본문을 못 가져온 기사는 자리를 비우지 않고 뒤 순위가 그
자리를 가져간다.

2020-01 실측(`fallback-probe-2020-01/compare.json`, GMS 호출 없이 선정만 비교):

| | 폴백 켬 | 폴백 끔 |
| --- | ---: | ---: |
| 확정 | 20건 | 20건 |
| 아카이브 복구 | 1건 | — |
| publisherCount 합 | 397 | **403** |
| 손대지 않은 풀 잔여 | 31건 | 30건 |

20건 중 19건이 같았다. 아카이브는 10건에서 시도해 1건만 살렸고
(`ARCHIVE_SNAPSHOT_MISSING` 5, `PUBLICATION_TIMESTAMP_UNVERIFIED` 4), 그 1건은
언론사 2곳짜리 유가 기사로 폴백을 끄면 들어왔을 언론사 8곳짜리 기사(코로나발
북중 교역 중단)를 밀어냈다. 대가는 GMS 단계 +240초(420 vs 180)다.

원문 사망률이 가장 높은 달에서 잰 결과이므로 최근 월의 이득은 이보다 작다.
선정 단계 비교이지 최종 게시 비교는 아니다. 켜려면 `ARCHIVE_FALLBACK=1` 을 준다.

켤 경우 아카이브 사본은 직접 수집보다 약한 근거이므로 두 가지가 따라붙는다.

- 촬영 시각이 분석 기준 시각보다 나중인 사본은 **거부한다.** 가용성 API 는
  "가장 가까운" 사본을 주므로 요청보다 나중 것이 올 수 있고, 그대로 쓰면
  백테스트가 당시 시장이 못 본 텍스트를 먹는다.
- 복구한 소스는 `retrieval`(아카이브·스냅샷 URL·촬영시각)을 달고 공개 이슈까지
  실려 나간다. 화면에서 직접 수집과 구별되지 않으면 독자가 근거를 판단할 수
  없다.

### `GMS_REASONING_EFFORT=low`, `GMS_COMPLETION_CAP=8000`

`minimal` + cap 3000 은 이미 실패한 조합이다. 추론 토큰이 상한을 먹어 응답이
비거나 잘린다. `low` + 8000 이 실측으로 통과한 조합이며 추론 토큰이
640~960 에 머문다.

## 한 달 소요 (2020년 실측)

| 단계 | 시간 |
| --- | ---: |
| BigQuery dry-run | 9초 |
| BigQuery → GCS export | 66초 |
| GCS → 서버 다운로드 | 22초 |
| Spark | 546초 |
| GMS 전 최종 선정 | 1초 |
| GMS | 180초 |
| **합계** | **약 14분** |

`ARCHIVE_FALLBACK=1` 로 켜면 GMS 가 420초로 늘어 약 17분이 된다. 늘어난 4분은
죽은 원문을 아카이브에서 되살려 모델까지 보내는 비용이고, 2020-01 실측에서
그 대가로 바뀐 것은 20건 중 1건뿐이었다(위 §`ARCHIVE_FALLBACK=`).

## 실행 환경에서 겪은 문제

모두 파이프라인 결함이 아니라 환경 문제였고 preflight 로 재발을 막았다.

| 증상 | 원인 | 조치 |
| --- | --- | --- |
| `spark-submit` exit 127 | PATH 의 래퍼에 pyspark 가 없음 | venv 의 `spark-submit` 을 직접 지정 |
| `classet_spark` 구버전 import | venv editable 설치가 다른 체크아웃을 가리킴 | `PYTHONPATH` 로 worktree 지정 |
| GMS `GMS_SETTINGS_UNAVAILABLE` | `.env` 는 gitignore 라 worktree 에 안 따라옴 | preflight 에서 `GMSSettings()` 로딩 검사 |
| Spark 1.4초 즉사 | YARN 인데 `HADOOP_CONF_DIR` 미설정 | YARN 마스터일 때만 설정·검사 |
| 입력 경로 `PATH_NOT_FOUND` | 기본 FS 가 HDFS 로 해석됨 | 입력·출력에 `file://` 명시 |
