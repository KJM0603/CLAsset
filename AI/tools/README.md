# AI/tools

한 달치 파이프라인을 BigQuery 부터 발행 스냅샷까지 한 번에 돌린다.

```bash
bash AI/tools/run-month.sh 2020-06            # BigQuery -> Spark -> intake (크레딧 0)
RUN_GMS=1 bash AI/tools/run-month.sh 2020-06  # 위 + GMS 추출까지
```

각 단계는 멱등하다. 중간에 죽어도 같은 명령을 다시 실행하면 이미 끝난 단계는
건너뛴다. 단계별 소요시간은 `$BASE/timings.json` 에 쌓인다.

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

### `ARCHIVE_FALLBACK=1`

과거 구간에서는 사실상 필수다. 2020년 12개월 실측에서 후보 200건 중
**109건(55%)이 본문을 못 가져와** GMS 에 도달조차 못 했다. 6년 전 기사라 원
출처가 404/403/410 을 주거나 페이지를 내렸기 때문이고, 추출 임계값을 아무리
낮춰도 여기가 막히면 발행 건수는 오르지 않는다.

아카이브 사본은 직접 수집보다 약한 근거이므로 두 가지가 따라붙는다.

- 촬영 시각이 분석 기준 시각보다 나중인 사본은 **거부한다.** 가용성 API 는
  "가장 가까운" 사본을 주므로 요청보다 나중 것이 올 수 있고, 그대로 쓰면
  백테스트가 당시 시장이 못 본 텍스트를 먹는다.
- 복구한 소스는 `retrieval`(아카이브·스냅샷 URL·촬영시각)을 달고 공개 이슈까지
  실려 나간다. 화면에서 직접 수집과 구별되지 않으면 독자가 근거를 판단할 수
  없다.

끄려면 `ARCHIVE_FALLBACK= bash AI/tools/run-month.sh ...` 로 빈 값을 준다.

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
| Python intake | 1초 |
| GMS (아카이브 폴백 포함) | 420초 |
| **합계** | **약 17분** |

아카이브 폴백을 끄면 GMS 가 180초로 줄어 약 14분이다. 늘어난 4분은 본문이
복구된 기사가 실제로 모델까지 가는 비용이다.

## 실행 환경에서 겪은 문제

모두 파이프라인 결함이 아니라 환경 문제였고 preflight 로 재발을 막았다.

| 증상 | 원인 | 조치 |
| --- | --- | --- |
| `spark-submit` exit 127 | PATH 의 래퍼에 pyspark 가 없음 | venv 의 `spark-submit` 을 직접 지정 |
| `classet_spark` 구버전 import | venv editable 설치가 다른 체크아웃을 가리킴 | `PYTHONPATH` 로 worktree 지정 |
| GMS `GMS_SETTINGS_UNAVAILABLE` | `.env` 는 gitignore 라 worktree 에 안 따라옴 | preflight 에서 `GMSSettings()` 로딩 검사 |
| Spark 1.4초 즉사 | YARN 인데 `HADOOP_CONF_DIR` 미설정 | YARN 마스터일 때만 설정·검사 |
| 입력 경로 `PATH_NOT_FOUND` | 기본 FS 가 HDFS 로 해석됨 | 입력·출력에 `file://` 명시 |
