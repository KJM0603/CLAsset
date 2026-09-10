# v5 검토와 v6 수정 (델타·최종 수정판)

작성 2026-09-09. 대상: `GDELT_SPARK_FINAL_PLAN_v5.md`. v6는 v5를 대체하지 않고 **아래 다섯 항목만 덧씌운다.** 나머지 v5 본문은 그대로 유효하다.

## 0. v5의 v4 반박에 대한 판정

여덟 개 전부 수용한다. 2번(엔진 매처가 `relatedAssets`를 쓴다는 오해)은 `Back/backtest-engine/src/main/java/com/classet/engine/core/IssueMatcher.java`로 확인했다: `match(intervalStart, intervalEnd, publishedIssues, limit)`는 겹침 일수 → `score()` → `issueId` 순으로만 정렬하고 자산군은 읽지 않는다. 게시 필터와 `issueDataVersion` 고정은 호출자 몫이라는 주석까지 v5 서술과 일치한다. 1번(같은 디스크 복사본은 백업이 아님), 3번(콜금리·환율은 백엔드에 아직 없음), 5·6·7·8번도 맞다.

v5의 저장 정책, 집계 구조, 상태 머신, 골드셋 범위, 완료 조건, 발표 자료 구성은 수정 없이 채택한다.

---

## D1. 33일 다운로드를 9/13에 백그라운드로 시작한다

v5 §7·§12는 9/15 게이트에서 GO가 나온 뒤 9/16~17에 33일을 "다운로드 + 파싱"한다. 그런데 게이트 조건에 `projectedDownloadAndParseFinish <= 9/17`이 들어 있어, 다운로드 속도가 느리면 게이트 자체가 NO-GO를 낸다. 다운로드는 결정을 기다릴 이유가 없다: 비용은 대역폭뿐이고 실패하면 지우면 된다.

**수정된 v6:** Job0 체크포인트가 도는 9/13 저녁부터 `2024-11-04 ~ 12-06` 영어 스트림을 선행 다운로드할 수 있다. 다만 "대역폭만 드니 무조건 시작"하지 않는다. 24시간 실측을 근거로 다음 preflight를 통과해야 한다.

```text
projectedDownloadBytes + currentHdfsUsage <= usableHdfs * 0.70
downloadConcurrency <= configuredLimit
checkpointAndChecksumEnabled == true
logAndProcessIdRecorded == true
safeCancelTested == true
```

7일 처리 대상인 11/04~10을 먼저 받고 이후 날짜를 이어받는다. 9/15 게이트는 **이미 받은 원본을 33일 범위로 계속 처리할지** 결정하며 `projectedParseFinish <= 9/17`을 사용한다. Translingual 확장은 24시간 실측 용량과 영어 선행 다운로드 진행률을 보고 9/14에 결정한다. 선행 다운로드 실패 파일은 임의 삭제하지 않고 상태·체크섬을 남긴다.

## D2. 축소 순서를 바꾼다 — 날짜보다 스트림을 먼저 뺀다

v5 §12 제거 순서 1번은 "33일 → 12일". 12일 창(11/25~12/06)은 계엄 이전 기준선이 8일이라 그물 2 pilot이 사실상 무의미해진다. 그물 2의 발표 가치는 기준선 길이에서 나오고, Translingual은 커버리지 보강이지 급증 탐지의 필수 입력이 아니다.

**v6 제거 순서:** (1) 확장 창에서 Translingual 제외, 영어 33일 유지 → (2) 그물 3 최소 규칙을 문서·fixture로 → (3) 실제 GMS 호출을 fixture로 → (4) 그때도 안 되면 33일을 12일로. 24시간·7일 필수 범위에는 두 스트림을 유지한다(실측표와 파서 검증은 두 스트림이 필요).

영어 33일만 처리한 결과에는 `streamScope=ENGLISH_ONLY`를 기록하고 한국어권 커버리지 또는 두 스트림 전체의 재현율로 발표하지 않는다. 두 스트림 24시간·7일 결과와 영어 장기창 결과는 같은 성능 표에 합쳐 하나의 수치처럼 비교하지 않는다.

## D3. 9/18 벤치마크를 둘로 쪼갠다

v5 §12의 9/18 하루에 Python w1·Spark local 1/2/3·YARN × FIRST/REPEAT × 3회(약 15~24회 실행) + 33일 Python w1(3,168 아카이브 × 약 2초 ≈ 2시간) + release bundle + 리허설이 들어 있다. 하루에 안 된다.

**수정된 v6:** 설정 비교(×3회 반복)는 **7일 창**으로 9/17 밤~9/18 오전에 돌린다. 반복 측정한 7일 중앙값과 범위만 성능 헤드라인으로 사용한다. 33일은 Spark 1회와 시간이 허용되면 Python w1 1회를 실행하되 `EXPLORATORY_SINGLE_RUN`으로 표시하고, 완료 가능성과 전체 규모 처리 증거로만 쓴다. 단회 결과로 속도 향상 배수를 확정하지 않는다. Python 33일 실행시간은 실측 전 `약 2시간`으로 예약하지 않으며 9/18 bundle·리허설을 방해하면 생략한다.

## D4. 데모 B의 이음새를 명시한다 — Spark 결과가 8091에 나오게 하는 어댑터

v5 §3 데모 B는 "Spark 결과 → 후보·군집 파일 → fixture 또는 캐시 → 8091"이라고 쓰지만, 8091 서버(`classet_data/server.py`)는 `/internal/pipeline/latest`와 `/internal/issues/query`만 있고 **파이프라인 실행 결과(issue-snapshot)를 읽는다.** Parquet를 직접 보여주지 않는다. Spark 후보가 화면에 나오려면 기존 `news.collect(output, version, candidates=[...])` 경로로 들어가야 한다. 이 함수는 이미 `candidates=` 인자로 외부 후보 목록을 받는다(`coverage=EXPLICIT_CANDIDATE_SAMPLE`).

**문제 수정:** `collect()`는 캐시를 보기 전에 `GMSSettings()`와 `GMSClient`를 생성한다. 키가 없으면 `EXTRACTION_UNAVAILABLE`로 끝난다. 또한 prediction 이후에도 의미 검토, 제목 번역, 제목 검토 캐시가 각각 필요하고, 캐시 키에는 원문 내용·프롬프트·스키마·모델이 들어간다. prediction fixture 하나를 미리 넣는 방식은 작동하지 않으며, 여러 생산 캐시를 fixture로 채우는 방식은 출처를 오인하게 만든다.

**최종 데모 B:** 두 화면을 분리한다.

1. 실제 Spark 결과: `clusters/` Parquet를 `spark-news-preview.json`으로 변환하고 8091에 `/internal/spark-news/latest`와 후보·군집 요약 화면을 추가한다. 이 화면은 실제 `candidateReasons`, 대표 기사, 군집 크기, 스트림, 규칙 버전을 보여주며 `AI 검증 전`이라고 표시한다.
2. AI 검증 화면: GMS 키가 있으면 군집 대표를 외부 후보 계약으로 변환해 `collect(candidates=..., prepared_sources=...)`에 전달한다. 키가 없으면 기존 검증 fixture 화면을 사용하되 `modelMode=FIXTURE`, `sparkLinked=false`를 표시한다.

fixture를 production cache 디렉터리에 주입하지 않는다. Spark→AI 실제 연결을 주장하려면 GMS 키로 대표 기사 실호출이 성공했거나, 명시적인 test double을 주입하는 별도 fixture 모드와 테스트가 있어야 한다. `약 50줄`은 목표치일 뿐 완료 조건으로 사용하지 않는다.

## D5. 집계 키를 확정하고, 대체된 문서 절을 표시한다

v5 §5는 한국 테마 급증을 "`(date, stream, theme, isKoreaArticle)` 또는 watch region 별도 집계" 중 하나로 남겼다. 발표 전 구현은 하나여야 한다.

**수정된 v6:** `daily_theme_counts`의 키는 `(date, stream, theme, koreaScope)`로 확정한다.

```text
koreaScope = DIRECT_GEO     # V2Locations에 FIPS KS 또는 KN
             KOREAN_SOURCE # srclc:kor 또는 검증된 한국 매체, 직접 위치 없음
             GLOBAL        # 나머지
```

단일 boolean만 쓰면 한국 로컬 기사가 문맥상 국가명을 생략한 경우를 `false`로 잃는다. 반대로 한국어 기사라는 이유만으로 한국 사건으로 확정하지 않도록 `KOREAN_SOURCE`를 `DIRECT_GEO`와 분리한다. watch region 집계는 발표 후로 둔다. 동일 URL이 중복되면 먼저 대표 행을 정한 뒤 `avgTone`을 계산한다.

문서 정합: `DISTRIBUTED_PROCESSING_PLAN.md`와 `NEWS_DETECTION_PLAN.md`는 본문이 초안 그대로라 v5와 충돌하는 절이 남아 있고, 머리말의 "충돌 시 v5 우선"은 실행·저장 정책만 가리킨다. 팀원이 그 문서를 먼저 읽으면 옛 결정을 따른다. 두 문서 상단에 아래 표를 추가한다.

| 문서 | 대체된 절 | 현재 기준 |
| --- | --- | --- |
| DISTRIBUTED_PROCESSING_PLAN §4 삭제 조건(리콜 포함) | 구조 게이트만 삭제 조건 | v5 §8 |
| 같은 문서 §5 `KOREAN_MARKET_REACTION` "보조, 나중에" | 그물 2는 매일 시장 독립 실행 | v5 §5·§6 |
| 같은 문서 §6~7 Job 구조·HDFS 계층(feature_snapshot 없음) | 계층 8종, Job0~5 | v5 §4, 탐지계획 §6 |
| 같은 문서 §11~12 단계·벤치마크(2020-03) | 9/9~18 유일 일정, 2024-11/12 창 | v5 §7·§12, v6 D1~D3 |
| NEWS_DETECTION_PLAN §6 `daily_counts` 7차원 키 | 3표 + `koreaScope` | v5 §5, 수정된 v6 D5 |
| 같은 문서 §9 `usdKrwReturnPct` | `OPTIONAL_FUTURE`, 콜금리 `PENDING_BACK_CHANGE` | v5 §9 |
| 같은 문서 §12 골드셋 30+30·2인 | 발표 전 8+8(최소 6+6) | v5 §11 |
| 같은 문서 §13 1차 5일·2차 5일 | v5 §12로 매핑 | v5 §12 |

---

## v6 일정 (v5 §12에 D1~D4만 반영)

| 날짜 | 변경 |
| --- | --- |
| 9/13 저녁 | **+ preflight 통과 시 33일 영어 선행 다운로드 시작** |
| 9/14 | + Translingual 확장 여부 결정(24시간 실측 근거) |
| 9/15 | 게이트 조건 `projectedParseFinish <= 9/17`로 변경 |
| 9/16~17 | + 실제 Spark 후보·군집 preview 어댑터와 8091 preview endpoint. 키가 있을 때만 `collect` 실연결 |
| 9/17 밤 | + 7일 창 설정 비교 벤치마크 배치 |
| 9/18 | 반복 7일 성능 헤드라인, 조건부 33일 단회, bundle, 리허설 |

제거 순서: Translingual 확장 제외 → 그물 3 fixture화 → GMS fixture화 → 12일 축소.

## 한 문단

v5의 구조·정책·범위는 그대로 간다. v6는 용량·체크포인트 preflight 뒤 33일 영어 원본을 선행 다운로드하고, 축소할 때 날짜보다 확장 스트림을 먼저 빼며, 반복 7일 성능과 조건부 33일 feasibility를 분리한다. Spark 후보·군집은 실제 preview로 보여주고, GMS 키가 없을 때 fixture를 생산 캐시에 위장 주입하지 않는다. 집계는 `koreaScope`로 로컬 문맥과 직접 지리를 구분하며, 옛 문서의 대체된 절을 명시한다. 이 수정판을 끝으로 문서 결정을 동결하고 24시간 두 스트림 실측에 들어간다.
