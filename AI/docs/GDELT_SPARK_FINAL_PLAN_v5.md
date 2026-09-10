# GDELT Spark 최종 실행계획 v5

작성: 2026-09-09  
검토 대상: `GDELT_PLAN_v3_REVIEW_and_v4.md`  
관련 문서: `DISTRIBUTED_PROCESSING_PLAN.md`, `NEWS_DETECTION_PLAN.md`, `GDELT_SPARK_EXECUTION_PLAN_v3.md`

## 1. 최종 결론

v4는 v3보다 실제 발표와 서비스 연결을 더 잘 고려했다. 특히 다음은 중요한 개선이다.

- 백테스트 엔진에 날짜 겹침 기반 `IssueMatcher`가 이미 있다는 점을 발견했다.
- 정식 DB 반입과 프론트 연결이 아직 없으므로 발표 데모 경로를 별도로 정해야 한다고 지적했다.
- 세 그물 아키텍처와 구현 일정의 불일치를 드러냈다.
- 7일만으로는 장기 기준선 급증 탐지를 검증하기 어렵다고 지적했다.
- 거대한 단일 집계 키를 분리하려 했다.
- 발표 전 골드셋 규모를 현실적으로 줄였다.

그러나 그대로 채택하기에는 다음 오류가 남는다.

1. 같은 물리 디스크의 HDFS 밖 복사본을 백업이라고 부른다.
2. 엔진의 날짜 매처가 `relatedAssets`를 사용한다고 잘못 이해했다.
3. 백엔드에 콜금리와 환율 변화 데이터가 이미 있다고 가정한다.
4. 33일·두 스트림 처리를 실측 전 필수 일정으로 고정한다.
5. `geo × theme` 및 전체 entity 집계가 여전히 카디널리티를 폭발시킨다.
6. 4주 기준으로 계산한 z점수를 생산 기준처럼 보일 위험이 있다.
7. 404 세 번을 자동 성공으로 처리하면 실제 데이터 누락을 정상 완료로 숨긴다.
8. 발표 전 자동 다국어 연결 평가까지 넣어 범위가 다시 커졌다.

v5는 v4의 좋은 발견을 유지하면서 위 여덟 문제만 수정한 최종 실행안이다.

---

## 2. 확정하는 시스템 경계

### 사건 탐지

가격과 독립적으로 실행한다.

```text
GDELT → Spark 파싱 → 세 그물 → 군집 → AI 검증 → event_catalog
```

### 백테스트 구간 연결

현재 엔진 기능은 인과 귀인이 아니라 날짜 겹침 매칭이다.

```text
변동 구간 + 게시된 이슈
  → 날짜 겹침 일수
  → 게시 점수
  → issueId
  → 최대 3건
```

이를 `period_issue_match`라고 부른다. `period_attribution`은 시황 기사, 시간 정합성, 시장 데이터까지 사용해 설명 후보 순위를 만드는 후속 기능이다.

### 데이터 계약 두 종류

#### 엔진 매칭 최소 계약

현재 `IssueMatcher`가 실제로 요구하는 필드다.

```text
issueId
eventStartDate
eventEndDate
score
```

#### 서비스 전달 계약

AI delivery가 검증하고 서비스가 상세 화면에 사용할 전체 이슈다.

```text
issueId, title, eventStartDate, eventEndDate,
confirmedFacts, sources, macroVariables,
affectedIndustries, relatedAssets,
possibleImpactPaths, uncertainties, verification
```

`relatedAssets`는 전체 전달 계약에는 필수지만 현재 엔진의 날짜 겹침 매처 입력은 아니다. 두 계약을 하나처럼 설명하지 않는다.

---

## 3. 발표 데모 경로

### 현재 확인된 상태

- 백엔드 DB migration은 V1~V3까지이며 경제 이슈 반입 테이블·importer는 아직 없다.
- Front에는 경제 이슈 표시 코드가 아직 없다.
- `receive-demo`는 전달 묶음 검증이지 DB 반입기가 아니다.
- AI 개발 미리보기는 `classet_data serve --port 8091`로 실행할 수 있다.
- 현재 작업공간과 실행 환경에는 GMS 키가 설정되어 있지 않다.

### 9월 12일 결정 게이트

다음 세 항목을 팀에 확인한다.

- GMS 실호출 키를 발표 전 제공할 수 있는가?
- 백엔드가 경제 이슈 importer와 조회 API를 기능 동결 전에 구현하는가?
- Front가 경제 이슈 응답을 표시하는가?

### 데모 A: 정식 연결

세 항목이 모두 확정되면 다음 경로를 사용한다.

```text
Spark 결과 → AI 검증 → delivery bundle → Back importer → API → Front
```

### 데모 B: AI 파이프라인 미리보기

하나라도 확정되지 않으면 8091 미리보기를 사용한다.

```text
Spark 결과 → 후보·군집 파일 → 검증 fixture 또는 캐시 → AI 8091 미리보기
```

이 경우 발표에서 다음을 명확히 구분한다.

- Spark 후보·군집은 실제 처리 결과
- 실제 GMS 호출 여부
- fixture가 사용된 화면은 제품 통합 완료 증거가 아님
- Back·Front 연결은 미완료

키가 없으면 실호출 성공이나 실제 AI 정확도를 주장하지 않는다.

---

## 4. 저장과 복구 정책

### HDFS 계층

```text
raw/               월별 원본 ZIP, 순환 보관
feature_snapshot/  필터 전 최소 필드, 기본 TTL 90일
daily_counts/      급증 탐지용 집계
candidates/        후보와 선택 이유
clusters/          군집과 대표 기사
event_catalog/     AI 검증 사건
manifests/         URL·크기·체크섬·상태
quarantine/        손상·스키마 오류 행
```

### 복구 등급

#### A. 반드시 별도 복사할 작은 결과

- manifest 요약과 체크섬
- 스키마·규칙·모델 버전
- 골드셋
- benchmark metrics
- `event_catalog`
- delivery bundle
- 발표에 사용한 후보·군집 요약

이를 `release_bundle`로 묶어 체크섬을 만든다. 데이터 서버 HDFS 밖에 export copy를 만들고, 기존 수동 반입 절차를 통해 개발자 PC 또는 인프라가 승인한 두 번째 호스트에도 한 벌을 보관한다.

같은 서버의 `/home/ubuntu` 복사본은 HDFS 오조작 복구에는 도움되지만 디스크·인스턴스 장애에는 독립적이지 않다. 따라서 이를 `local recovery copy`라고 부르고 단독으로 백업 완료를 주장하지 않는다.

#### B. 다시 계산 가능한 큰 결과

- `feature_snapshot`
- 전체 `daily_counts`
- 전체 `candidates`
- 전체 `clusters`

기본적으로 같은 디스크에 중복 복사하지 않는다. 외부 저장소가 승인되기 전에는 manifest와 버전 코드로 재생성한다.

### 10년 slim 보관

실측 전에는 승인하지 않는다. 다음을 모두 만족할 때만 검토한다.

```text
peakHdfsUsage <= usableHdfs * 0.70
projected10ySnapshot <= usableHdfs * 0.40
independentBackupTarget == CONFIRMED
restoreTest == PASSED
```

조건을 만족하지 않으면 90일 TTL과 평가 기간 pin을 유지한다.

---

## 5. Spark 집계 구조

v4의 `(date, geoCountry, theme)` 전수 집계는 한 기사에 여러 장소와 여러 테마가 있을 때 장소×테마 카테시안 곱을 만든다. 전체 사람·기관 집계도 필터 후에 줄이는 것으로는 shuffle 폭발을 막지 못한다.

발표 전에는 다음 세 표만 만든다.

### `daily_totals`

```text
(date, stream, sourceLanguage)
  → articleCount, uniqueUrlCount, publisherCount
```

### `daily_theme_counts`

```text
(date, stream, theme)
  → uniqueUrlCount, publisherCount, avgTone
```

### `daily_geo_counts`

```text
(date, stream, geoCountry)
  → uniqueUrlCount, publisherCount, avgTone
```

한국 관련 테마 급증은 모든 국가×테마를 만들지 않고 다음 중 하나로 제한한다.

- 기사에 한국 위치가 있으면 `isKoreaArticle=true`로 표시한 뒤 `(date, stream, theme, isKoreaArticle)` 집계
- 사전에 검증된 소수 watch region에 대해서만 별도 집계

`persons`와 `organizations`의 전수 일별 집계는 발표 이후로 미룬다. 발표 전에는 그물 1 후보 또는 burst 후보 내부에서만 엔티티 빈도를 계산한다.

---

## 6. 그물 2 급증 탐지의 발표 범위

### 생산 기준

- 8주 이상 기준창
- 요일 효과 보정
- unique URL과 publisher 수
- 전체 수집량 대비 비율
- MAD가 0인 희귀 태그 별도 처리
- 시대·스트림별 보정

### 발표용 pilot

33일 창을 처리하더라도 계엄 이전 기준은 약 4주뿐이다. 따라서 결과를 생산 임계값이나 일반 성능으로 부르지 않는다.

필드에 다음을 기록한다.

```text
burstMethod=PILOT_ROBUST_BASELINE
baselineDays=<실제 일수>
baselineAdequacy=LOW|MEDIUM|HIGH
thresholdVersion=pilot-v1
```

MAD가 0이면 거대한 z점수를 만들지 않는다. 다음 조건을 함께 표시한다.

- 기준창 중앙값
- 당일 unique URL 수
- 당일 publisher 수
- 기준 대비 배수 또는 절대 증가량
- `zeroVarianceBaseline=true`

발표에서는 "생산용 z점수"가 아니라 "시장과 무관한 보도 급증 pilot"이라고 표현한다.

---

## 7. 처리 기간 결정 게이트

### 필수 범위

- English·Translingual 24시간 표본
- 7일 처리와 재실행 멱등성
- 계엄 전후를 포함하는 최소 사건 창

### 33일 확장 범위

`2024-11-04 ~ 2024-12-06`은 좋은 평가 후보지만 실측 전 필수 완료로 고정하지 않는다. 24시간과 7일 결과가 나온 뒤 다음 조건을 만족하면 진행한다.

```text
projected33DayPeakUsage <= usableHdfs * 0.70
projectedDownloadAndParseFinish <= 2026-09-17
unresolvedArchiveRate <= agreedWaiverLimit
noCriticalParserDefect == true
```

조건을 통과하지 못하면 `2024-11-25 ~ 2024-12-06`의 12일 창으로 줄인다. 짧은 창은 급증 구조를 보여주는 pilot일 뿐, 8주 기준 성능을 검증하지 않는다.

예상 아카이브 수와 40GB 같은 값은 계획값으로만 기록한다. 실제 master 목록의 파일 수·바이트 합으로 갱신한다.

---

## 8. 아카이브 상태와 삭제 게이트

### 상태

```text
DISCOVERED
DOWNLOADED
CHECKSUM_VERIFIED
PARSED
QUARANTINED
NOT_LISTED_UPSTREAM
DOWNLOAD_FAILED_RETRYABLE
CHECKSUM_FAILED
WAIVED_UPSTREAM_MISSING
COMMITTED
```

### 원칙

- 404 세 번을 자동 성공으로 바꾸지 않는다.
- master에 없는 예상 시각은 `NOT_LISTED_UPSTREAM`으로 기록한다.
- master에는 있는데 계속 내려받지 못하면 실패로 유지한다.
- 월 또는 평가 창 완료를 위해 누락을 허용하려면 사람이 `WAIVED_UPSTREAM_MISSING`으로 승인하고 누락 목록·사유·비율을 결과에 남긴다.
- 체크섬 불일치는 자동 면제하지 않는다.

### 완료 조건

```text
미해결 상태 = 0
성공 + 승인된 waiver = 기대 아카이브 전체
inputRows = parsedRows + quarantineRows
atomic commit 완료
```

waiver가 있는 결과는 `coverageComplete=false`이며 발표와 품질 지표에 누락률을 함께 표시한다.

---

## 9. 엔진·시장 데이터 연결

### 발표 전

현재 엔진의 날짜 겹침 기능만 계약 대조한다. AI 산출물에서 다음을 안정적으로 생성한다.

```text
issueId
eventStartDate
eventEndDate
score
```

전체 delivery 계약을 위해 `relatedAssets`와 영향 경로도 유지하지만 날짜 매처가 이를 이용한다고 설명하지 않는다.

### 발표 이후

시장 맥락 계약과 `period_attribution`을 추가한다. 현시점의 백엔드 코드는 CD91을 사용하며 팀 합의는 콜금리이므로 `callRateChangeBp`가 이미 존재한다고 가정하지 않는다.

초기 계약 후보는 상태를 함께 표시한다.

```text
intervalId/start/end             AVAILABLE
portfolio/asset interval return AVAILABLE
KODEX 200 독립 수익률           VERIFY
KTB 총수익률                    VERIFY
gold KRW return                 VERIFY
call rate change bp             PENDING_BACK_CHANGE
USD/KRW return                  OPTIONAL_FUTURE
```

백엔드가 실제 제공하기 전에는 fixture로만 개발한다.

---

## 10. YARN과 ZIP 파서 기준

### 시작 설정

```text
deploy mode          client
executors            1
executor cores       2
executor memory      4g
driver memory        1g
memory overhead      768m
shuffle partitions  8 / 16 / 24 비교
```

client 모드의 driver는 NodeManager 컨테이너 예산 밖에서 호스트 프로세스로 실행된다. 대신 Hadoop 데몬과 같은 15GB 호스트 메모리를 공유한다. executor Python 메모리 제한은 먼저 관측한 뒤 필요할 때 설정한다.

### ZIP 처리

24시간 표본에서 두 방식을 비교한다.

- `binaryFile + mapPartitions`
- 제어된 로컬 또는 HDFS staging 사전 압축 해제

비교 항목:

- executor peak memory
- 압축·해제 바이트
- wall time
- 실패 아카이브 격리 가능성
- staging peak usage

ZIP 멤버 수, 압축·해제 크기, CRC, 경로 탈출 방지 검사는 두 방식 모두 적용한다.

---

## 11. 골드셋과 군집 평가

### 발표 전 골드셋

- 목표: 긍정 8건, 음성 8건
- 최소: 긍정 6건, 음성 6건
- 날짜·사건명·기대 경로는 신뢰 가능한 출처로 확인
- `won`, 스포츠, 연예 등 오탐 함정 포함
- 규칙 작성자 외 팀원 검토가 가능하면 1회 수행
- 단일 검토라면 `singleReviewer=true`로 기록

정확한 사건 목록은 GDELT 표본을 보기 전에 성능 목표에 맞춰 고정하지 않는다. 후보 사건을 먼저 정하되, 공식 날짜와 실제 GDELT 수록 여부를 확인해 골드셋 버전으로 동결한다.

### 평가 단위

- recall@20은 사건 날짜 또는 정의된 사건 창별로 계산
- 그물 1 제거 ablation에서 그물 2의 추가 회수 건수 측정
- 전체 33일 상위 20처럼 의미가 모호한 기준은 사용하지 않는다.

### 다국어 군집

발표 전에는 언어별 군집을 유지한다. 자동 병합도 `relatedClusterIds` 생성도 필수 범위에서 제외한다. 따라서 pair precision 100쌍 라벨링도 발표 후로 미룬다.

---

## 12. 유일한 일정

| 날짜 | 작업 | 필수 완료 |
|---|---|---|
| 9/9~10 | 24시간 두 스트림 실측, 스키마·코드사전, 엔진 최소 계약 대조 | 실측표·스키마·계약표 |
| 9/11~12 | ZIP 파서, quarantine, 행 수 정합, 그물 1 이식 | 15분·24시간 Spark 처리 |
| 9/12 | GMS·Back importer·Front 여부 확인, 데모 A/B 확정 | 데모 결정 기록 |
| 9/13~14 | Job0 체크포인트, feature snapshot, 7일 처리·멱등성 | 7일 재실행 통과 |
| 9/15 | daily totals/theme/geo 집계, 그물 2 pilot, 33일 확장 게이트 | 확장 GO/NO-GO 기록 |
| 9/16~17 | 조건부 33일 또는 필수 12일, 그물 3 GKG 최소 규칙, 보수적 군집 | 후보·군집·골드셋 결과 |
| 9/18 | Python·Spark·YARN 벤치마크, release bundle, 데모 리허설 | 실측표·체크섬·리허설 |
| 9/19~21 | 기능 동결, 버그 수정·재측정·문서 | 신규 기능 없음 |
| 발표 후 | Events, 8주 burst, market attribution, 다국어 병합, 10년 처리 | 후속 백로그 |

일정이 밀리면 제거 순서는 다음과 같다.

1. 33일을 12일로 축소
2. 그물 3 최소 규칙을 문서·fixture로 제한
3. 실제 GMS 호출을 fixture 데모로 전환

다음은 제거하지 않는다.

- Spark ZIP 파싱
- Python–Spark diff
- 7일 멱등성
- 그물 2 pilot 후보 복원
- 벤치마크
- 데모 경로의 정직한 표기

---

## 13. 발표 전 완료 조건

- English·Translingual 24시간 실측값이 있다.
- ZIP 입력 행과 parsed·quarantine 행이 일치한다.
- Python–Spark 직접 규칙에 설명되지 않은 diff가 없다.
- 7일 재실행이 중복 결과를 만들지 않는다.
- daily 집계가 geo×theme·전체 entity 카디널리티를 만들지 않는다.
- 그물 2가 그물 1에서 놓친 실제 사건을 추가 회수한 사례가 하나 이상 있다.
- 모든 후보에 선택 이유와 원천·스키마·규칙 버전이 있다.
- 군집 후 AI 호출 최대·평균 비용을 계산할 수 있다.
- 정식 또는 8091 폴백 데모가 한 번 리허설됐다.
- `release_bundle`이 두 번째 저장 위치에 있고 체크섬이 일치한다. 두 번째 위치가 없으면 백업 미완료로 명시한다.
- 단일 노드 Spark 성능과 한계를 실측으로 설명할 수 있다.

10년 전체 처리, 실제 다중 노드 성능, Events 전 기간, 시장 귀인, 다국어 병합은 완료 조건이 아니다.

---

## 14. 발표 자료 세 장

### 1. 처리와 축소

- 실제 기간·스트림·아카이브·바이트·행 수
- Python 대비 Spark local/YARN 처리 시간
- 후보·군집 감축률
- 단일 노드와 캐시·CPU 크레딧 한계

### 2. 세 그물 결과

- 그물 1 규칙 후보
- 그물 2 burst pilot의 추가 회수 사례
- 그물 3은 구현된 범위만 표시
- 기준창 부족과 `baselineAdequacy` 명시

### 3. 서비스 연결 상태

- 실제 Spark 후보·군집
- AI 실호출 또는 fixture 여부
- 엔진 날짜 겹침 매칭 존재
- DB importer·Front 통합 완료 여부
- 발표 이후 `period_attribution` 계획

---

## 15. 한 문단 요약

발표 전에는 10년 완주보다 신뢰할 수 있는 축소 파이프라인을 증명한다. English와 Translingual GKG를 Spark로 안전하게 파싱하고, 가격과 독립된 규칙·급증·최소 감시 그물로 후보를 복원한 뒤 보수적으로 군집화한다. feature snapshot은 90일만 유지하고 10년 보관은 실측과 외부 백업 후 결정한다. 현재 엔진의 날짜 겹침 기능은 인과 귀인이 아닌 `period_issue_match`로 연결하며, 시장 귀인은 후속으로 둔다. 정식 서비스 연결이 준비되지 않으면 8091 미리보기를 사용하되 실제 Spark 결과, AI fixture, 미완료 통합을 명확히 구분한다.
