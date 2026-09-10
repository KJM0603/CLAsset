# Spark 탐지 MVP 검토 — `AI/spark-pipeline`

검토 2026-09-09. 대상: `classet_spark/*` (1,064줄), 테스트 2개, 실데이터 실행 `AI/output/gdelt-real-interval-quality-v4.json`(run `real-4x15m-v4`, 8 아카이브·12,406행·20초·`dataWriteSkipped=True`). 검증용으로 `20241111000000.gkg.csv.zip` 원본 841행을 직접 파싱해 수치를 확인했다.

---

## 1. 판정

| 영역 | 판정 | 한 줄 |
| --- | --- | --- |
| 아키텍처 | **양호** | v5 §5·§10 그대로: `binaryFile`+`mapPartitions`는 ZIP 해제까지만, 이후 전부 Spark SQL. 격리·feature_snapshot·일별 3표·`koreaScope` 3값·pilot 라벨·버전 필드 모두 있음 |
| 파서 정확성 | **양호** | GKG 2.1 컬럼 인덱스(V2Themes 8, V2Locations 10, Persons 12, Orgs 14, Tone 15, TranslationInfo 25, Extras 26) 정확. 12,406행 중 격리 0 |
| 필터 품질 | **불량 — 버그 2개** | `TAX_` 마커 오해로 경제 관문이 사실상 해제됨. HTML 엔티티 미해제로 비영어 제목 전부 매칭 불가 |
| 정밀도 | **불량** | 기준선·일반 구간 후보 상위가 연예·관광·해외 지역경제. `DIRECT_KOREA` 6점 티어가 쓰레기 통 |
| 그물 2(급증) | **미검증** | 실데이터에서 `burstCount=0`. 표본이 주 1회 15분 파일이라 기준선 일수가 최대 3일 → 절대 발화 불가 |
| 계획 대비 누락 | 예정 범위 | Python–Spark diff 도구, 벤치마크, Job0 체크포인트, Parquet/HDFS/YARN 실행 — 9/13~18 항목이라 아직 실패는 아님. 단 diff는 v5 "제거 불가" 목록 |

한 문장: **엔진은 맞게 만들었고, 규칙 상수 두 줄이 결과를 망치고 있다.**

---

## 2. 버그 (즉시 수정)

### B1. `TAX_`는 세금이 아니다 — 경제 관문이 열려 있다

`candidate_policy.ECONOMY_THEME_MARKERS`에 `"TAX_"`가 들어 있다. GDELT GKG에서 `TAX_`는 **taxonomy** 접두사다: `TAX_FNCACT_PRESIDENT`(직업·역할), `TAX_ETHNICITY_KOREAN`, `TAX_WORLDLANGUAGES_KOREAN`, `TAX_RELIGION_*`, `TAX_POLITICAL_PARTY_*`. 세금 정책 테마는 `ECON_TAXATION`이다.

실측(2024-11-11 00:00 영어 파일 841행): `TAX_` 포함 **630행(75%)**, `ECON_` 포함 100행(12%), `TAX_`만 있고 `ECON_` 없는 행 **531행**. 즉 한국 신호가 있는 기사의 3/4가 경제 기사가 아닌데도 `theme_economy=True`로 `DIRECT_KOREA`에 들어간다. 보고서의 nate.com 연예, tynews.com.cn 관광, ltn.com.tw 영화 흥행 기사가 전부 이 경로다.

```python
# candidate_policy.py — 수정
ECONOMY_THEME_MARKERS = (
    "ECON_", "EPU_ECONOMY", "EPU_POLICY_", "WB_698_TRADE",
    "WB_1206_MACROECONOMIC", "WB_1208_MACROECONOMIC", "WB_2670_JOBS",
    "WB_1235_INFLATION", "WB_1230_EXCHANGE_RATES", "WB_1240_INTEREST_RATES",
    # "TAX_" 제거 — GDELT taxonomy 접두사. 세금은 ECON_TAXATION이 ECON_에 포함됨
    # "FINANCIAL" 제거 검토 — 단독 토큰이 아니라 다른 테마의 부분문자열로도 매칭됨
)
```

`_marker_regex`가 `contains`이므로 `"FINANCIAL"`도 `TAX_FNCACT_FINANCIAL_ADVISOR` 같은 것에 걸린다. 마커는 **테마 배열 원소의 접두사 매칭**으로 바꾸는 게 맞다: `F.exists(themes, lambda t: t.startswith(...))`.

### B2. HTML 엔티티를 풀지 않는다 — 비영어 제목이 전부 죽는다

Python 참조 `clean_title()`은 `html.unescape`를 하지만 Spark `normalize_gkg()`의 `title`은 태그만 제거한다. 보고서 상위 후보 제목이 `&#xC911;&#xAD6D;...`로 나오는 이유다. 영어 파일에서도 841행 중 40행(4.8%), Translingual은 대다수다.

영향은 세 겹이다. (1) 한국어·중국어 제목에 `계엄`, `금리` 같은 용어 매칭이 **0건**이 된다 — `intervals` 파일의 `"계엄"` 기대 용어는 지금 구조에서 절대 맞을 수 없다(PASS는 영어 `martial law`로 난 것). (2) `cluster_candidates`의 `title_key`가 `xc911 xad6d ...` 형태가 되어 실제 중복이 묶이지 않는다. (3) Python–Spark diff에서 제목이 전부 불일치한다.

Spark에 네이티브 unescape가 없으므로 **제목 한 컬럼에만 UDF를 허용**한다. "UDF 금지"는 필터·집계에 대한 원칙이고, 행당 한 번의 짧은 문자열 변환은 비용이 미미하다. 문서에 예외로 명시한다.

```python
# parse_filter.py
from html import unescape
_unescape = F.udf(lambda s: unescape(s) if s else s, T.StringType())
title = F.trim(F.regexp_replace(_unescape(F.regexp_replace(
    F.regexp_extract(extras, r"(?is)<PAGE_TITLE>(.*?)</PAGE_TITLE>", 1),
    r"<[^>]+>", " ")), r"\s+", " "))
```

`pandas_udf`로 바꾸면 더 빠르지만 pyarrow 의존이 생긴다. 33일 규모에서는 일반 UDF로 충분하다.

---

## 3. 정밀도 문제 (발표 전 수정 권고)

### P1. `DIRECT_KOREA`의 약한 티어가 후보를 지배한다

현재 규칙: `direct_signal = title_korea | (scope != "GLOBAL")`, `direct_reason = direct_signal & (explicit_economy | theme_economy)`. B1을 고쳐도 남는 문제가 둘 있다.

첫째, `KOREAN_SOURCE`(nate.com·한국 매체 도메인·`srclc:kor`)는 그 매체의 **모든** 기사에 붙는다. 연예·스포츠 기사가 `ECON_*` 테마 하나(GDELT는 "매출", "가격"만 나와도 붙인다)로 통과한다. 둘째, `DIRECT_GEO`는 `V2Locations` **어디에든** `#KS#`·`#KN#`가 있으면 참이다. 우크라이나 미사일 기사가 "북한군 파병" 한 줄로 `KN`을 얻어 `DIRECT_KOREA + CONTEXT_WATCH` 15점을 받았다. 실측: 841행 중 KS/KN 언급 16행, **첫 위치**가 KS/KN인 행은 5행.

권고:

```python
# 한국 신호 강도를 나눈다
strong_korea = title_korea | first_location_is_ks        # 제목 언급 또는 첫 위치가 한국
weak_korea   = scope != "GLOBAL"                          # 어디든 KS/KN, 한국 매체, 한국어

direct_reason = (strong_korea & (explicit_economy | theme_economy)) \
              | (weak_korea & explicit_economy)           # 약한 신호는 제목 경제 단어 필수
```

`first_location_is_ks`는 `F.split(v2Locations, ";").getItem(0).rlike("#KS#")`. `KN`(북한)은 `DIRECT_KOREA`에서 빼고 그물 3(`GEOPOLITICAL_RISK`)에서만 다룬다 — 북한 뉴스가 한국 시장 이슈가 되는 경로는 지정학이지 국내 경제가 아니다.

### P2. `GLOBAL_TRANSMISSION`에 한국 전이 조건이 없다

현재 `global_reason = has_channel & explicit_economy`. 채널 단어("export", "supply chain", "inflation")가 제목에 있고 경제 단어가 있으면 어느 나라 기사든 통과한다. 보고서: 이집트 수입 박람회, 아제르바이잔 중앙은행 물가, 바베이도스 공급망, 뉴질랜드 무역 통계, 애리조나 메사 반도체 공장. 10년 규모에서 이 경로는 하루 수천 건이 된다.

v5 철학이 "후보는 넓게"이긴 하지만 "전이 가능성"의 최소 근거는 있어야 한다. 셋 중 하나를 요구한다:

```python
major_geo   = v2Locations.rlike(r"#(US|CH|JA|EI|GM|UK|IR|RS|UP|IS|SA)#")   # FIPS: 미·중·일·EU주요·중동·러
major_actor = organizations.rlike(r"(?i)federal reserve|european central bank|people's bank|bank of japan|opec|wto|imf|tsmc|nvidia|samsung|sk hynix")
trusted     = 기존 TRUSTED_DOMAINS
global_reason = has_channel & explicit_economy & (major_geo | major_actor | trusted)
```

FIPS 코드 주의: 중국은 `CH`, 일본은 `JA`, 독일 `GM`, 영국 `UK`, 아일랜드 `EI`(스위스는 `SZ`). 사전을 `themeDictionaryVersion`처럼 버전 관리한다.

### P3. `CONTEXT_WATCH`가 점수를 너무 받는다

"한국전쟁 학살 73년" 기사가 `war` 하나로 `CONTEXT_WATCH` +6, 채널 +3을 받아 실제 경제 기사보다 위에 있다. `CONTEXT_WATCH`는 게시 후보가 아니라 보관 상태(v5)이므로 순위 경쟁에 끼면 안 된다. `CONTEXT_WATCH`만 있는 후보는 점수 0으로 두고 별도 정렬하거나, `candidateReasons`에 `DIRECT_KOREA`/`GLOBAL_TRANSMISSION`이 없으면 `interval_quality`의 `topCandidates`에서 제외한다.

### P4. `canonicalUrl`이 Python 참조와 다르다

Spark: URL 전체 소문자화 + `#fragment` 제거 + 끝 `/` 제거. Python `canonicalize_url`: scheme·host만 소문자, **추적 파라미터 제거, 쿼리 정렬**, 경로 대소문자 유지. 결과 세 가지: `utm_source`가 남아 같은 기사가 다른 키가 되고(테스트가 이를 확인하고 있다 — `reuters.com/korea-markets?utm_source=test`가 그대로 남음), 경로 대소문자만 다른 URL이 잘못 합쳐지고, diff가 깨진다. Spark 쪽을 Python에 맞춘다:

```python
url_no_frag = F.regexp_replace("url", r"#.*$", "")
query = F.regexp_extract(url_no_frag, r"\?(.*)$", 1)
kept = F.filter(F.split(query, "&"), lambda kv: ~F.lower(F.split(kv, "=").getItem(0)).isin(*TRACKING_PARAMETERS))
sorted_query = F.array_join(F.array_sort(kept), "&")
scheme_host = F.lower(F.regexp_extract(url_no_frag, r"^(https?://[^/?#]+)", 1))
path = F.regexp_replace(F.regexp_replace(F.regexp_extract(url_no_frag, r"^https?://[^/?#]+([^?#]*)", 1), r"/{2,}", "/"), r"/$", "")
canonical_url = F.concat(scheme_host, F.when(F.length(path) > 0, path).otherwise("/"),
                         F.when(F.length(sorted_query) > 0, F.concat(F.lit("?"), sorted_query)).otherwise(""))
```

---

## 4. 검증 공백

### V1. 그물 2가 실데이터에서 한 번도 발화하지 않았다

표본이 11/04, 11/11, 11/25, 12/03 각 15분 파일 하나라 `daily_theme_counts`의 날짜가 4개뿐이다. `detect_theme_bursts`는 `baselineDays >= 7`을 요구하므로 `burstCount=0`은 구조적 필연이다. 지금 보고서의 `martial-law PASS`는 그물 1(제목 `martial law`)로 난 것이고, v5 §13 완료 조건 "그물 2가 그물 1에서 놓친 사건을 추가 회수한 사례 1개 이상"은 **미달**이다.

최소 검증 표본: 11/25~12/06 매일 **같은 UTC 시각 파일 하나**(12일 × 1파일)만 있어도 기준선 7일이 채워져 12/03의 `MARTIAL_LAW`류 테마 급증을 볼 수 있다. 다운로드 12파일(약 60MB). 33일 전체 전에 이걸 먼저 돌려 그물 2가 동작하는지 확인할 것. 급증 발화 시 `BURST_THEME` 후보에 **그물 1 미통과 기사**(제목에 경제 단어 없는 계엄 속보)가 포함되는지가 핵심 확인 항목이다.

### V2. Parquet·HDFS·YARN 미실행

`dataWriteSkipped=True` — Windows에서 돌렸다. `partitionBy("eventDate","stream")` 쓰기, `overwrite` 모드가 `run_id=` 하위에 국한되는지, YARN 자원 설정(README는 driver 2g, v5는 1g)이 실제로 뜨는지 전부 미확인. 데이터 서버에서 `--skip-data-write` 없이 1회 실행하고 `hdfs dfs -du -h`로 크기를 기록해야 v5 §7 용량 게이트 입력이 생긴다.

### V3. Python–Spark diff 도구가 없다

v5 §12 "제거하지 않는다" 목록의 항목. `candidate_policy.classify_candidate`가 Python 참조로 존재하므로 도구는 50줄이다: `feature_snapshot`에서 표본 N행 `collect` → 행마다 `classify_candidate` 실행 → `koreaScope`·`candidateReasons`·`candidateScore`·`transmissionChannels` 비교 → 불일치 유형별 집계. B2·P4를 고치면 제목·URL 불일치가 사라지고 규칙 불일치만 남는다. 지금 만들면 B1~P3 수정의 회귀 테스트가 된다.

또 하나: 원래 계획의 diff 기준은 `gdelt_probe.row_candidate()`였다. 세 그물로 규칙을 바꿨으니 전체 diff는 의미가 없지만, **`DIRECT_KOREA` 부분집합은 옛 규칙 결과를 포함해야 한다**(옛 규칙이 잡던 코스피·한은 기사를 새 규칙이 놓치면 퇴행). 이 포함 관계 검사 하나는 넣을 가치가 있다.

### V4. 벤치마크 하네스 없음

`verify/benchmark.py` 부재. 실행 시간은 CLI counters의 `startedAt/completedAt`만 있다. v5 §12 9/18 항목이라 지금은 미완이 정상이지만, `local[1]/[2]/[3]` 반복 3회·FIRST/REPEAT 표기·행 수·spill을 JSON lines로 남기는 스크립트를 9/17 전에 만들어야 한다.

---

## 5. 잘된 점 (유지)

- ZIP 경계 설계와 안전장치 방향(멤버 수 1 검사, BadZipFile 격리, md5). 압축 해제 크기 상한과 경로 탈출 검사만 추가하면 v5 §10 완성.
- `normalize_gkg`의 격리 규칙(필드 수 <27, 날짜, URL 스킴)과 `rawLine` 보존 — 원인 분석 가능.
- 일별 3표의 키가 v6 델타·v5 최종안과 정확히 일치: `(eventDate, stream, theme, koreaScope)`, geo는 테마와 곱하지 않음.
- 급증 pilot의 정직한 라벨(`PILOT_ROBUST_BASELINE`, `baselineDays`, `baselineAdequacy`, `zeroVarianceBaseline`, `thresholdVersion`). 강건 z 공식 `0.6745·(x−med)/MAD`도 맞다.
- `interval_quality`의 세 상태(PASS/FAIL/REVIEW_REQUIRED)와 "후보가 있다는 것만으로 통과시키지 않는다"는 README 문장.
- `candidate_policy`가 Spark 무의존이라 로컬 pytest 가능. `won` 과거형, "Star Wars", "Chip Chick" 같은 오탐 테스트를 이미 넣은 것.
- 실행 20초/12,406행 — 규모 대비 오버헤드 문제 없음.

---

## 6. 사소한 것

- `README` spark-submit `--driver-memory 2g` vs v5 §10 `1g`. 호스트 15.7GB에 Hadoop 데몬 5개(각 1GB)와 공유하므로 1g로 시작하고 OOM 시 올린다.
- `eventDate`는 GDELT UTC 날짜다. 계엄(12/3 22:30 KST = 13:30 UTC)은 12/3로 잡히지만, KST 자정 이후 사건은 하루 밀린다. `period_issue_match`용 `marketDate`는 백엔드 거래일 달력으로 계산한다는 v5 결정과 맞으니 지금은 두되, `feature_snapshot`에 `observedAtKst` 컬럼 하나 추가해 두면 나중이 편하다.
- `detect_theme_bursts`의 자기조인 2회는 33일 규모에선 문제없지만 10년에선 비등가 조인이 무겁다. 발표 후 `Window.rowsBetween(-28,-1)` + 날짜 밀도화로 교체.
- 급증 판정에 `uniqueUrlCount` 절대치만 쓰고 `daily_totals` 대비 비율 보정이 없다. v5 §6 "생산 기준"에 있는 항목이라 pilot에선 생략 가능하되 README에 명시.
- 테스트 fixture의 `themes="ECON_STOCKMARKET,1;POLITICAL_TURMOIL,2"` — 실제 GDELT V2Themes는 `THEME,offset` 형식이라 맞다.
- `git status`에 `AI/data-pipeline` 전 파일이 `M`으로 떠 있다. `.gitattributes` 변경으로 인한 EOL 재정규화로 보인다. MR 전에 `git diff --stat`로 실제 내용 변경이 없는지 확인하고, EOL만 바뀐 파일은 별도 커밋으로 분리해야 리뷰가 가능하다.

---

## 7. 수정 순서 (오늘~9/11)

1. B1 `TAX_`·`FINANCIAL` 제거, 마커를 접두사 매칭으로 — 10분. 재실행해 `DIRECT_KOREA` 후보 수 변화를 기록(발표 슬라이드 재료: "규칙 v4→v5로 후보 422→N, 상위 20 정밀도 x→y").
2. B2 제목 unescape UDF — 10분. `"계엄"` 기대 용어가 실제로 매칭되는지 확인.
3. P4 canonicalUrl을 Python과 일치 — 30분. 기존 테스트의 `utm_source` 잔존 단언을 반대로 수정.
4. V3 diff 도구 — 1시간. 1~3의 회귀 테스트로 즉시 사용.
5. P1·P2·P3 규칙 강화 — 반나절. `FILTER_RULE_VERSION`을 `three-net-v5`로 올리고 v4와 나란히 보고서 생성.
6. V1 12일 표본(11/25~12/06 × 1파일/일) 다운로드 → 그물 2 발화 확인.
7. V2 데이터 서버에서 `--skip-data-write` 없이 1회, HDFS 용량 기록.

1~4는 9/10 안에 끝나는 양이고, 이게 끝나야 실측표의 "후보 감축률"이 의미 있는 숫자가 된다. 지금 97%는 쓰레기를 포함한 감축률이다.
