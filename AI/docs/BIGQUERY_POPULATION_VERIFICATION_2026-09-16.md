# BigQuery 모집단 집계 실검증 — 2026-09-16

## 결론과 검증 범위

- 새 프로젝트 `project-791f0e83-0a18-4898-9f7`에서 실제 모집단 집계 SQL이 실행됐다.
- KST 2024-12-03 하루 집계는 25,272행, 6.479초, 처리/청구 스캔량 표시 1.64GB였다.
- 로컬에 있는 동일 15분 슬롯의 ZIP 원본을 Spark로 집계하고 SQL 결과와 비교했다.
  모든 키·건수 지문과 키별 평균값을 6자리로 반올림한 지문이 각각 일치했다.
- 하루 전체 Spark/SQL 동등성, 중복 대표 선택, 28일 baseline, 운영 반영은 **미완료**다.
  이 표본에는 URL 중복이 없어서 대표 선택 방식의 차이를 시험하지 못했다.

## 실행된 BigQuery 작업

위치 US, 대상 `gdelt-bq.gdeltv2.gkg_partitioned`.
현재 SQL 템플릿의 규칙을 사용하고 `@kst_day`를 리터럴 경계로 치환한 변형을 실행했다.

| 작업 | 범위/출력 | job ID |
| --- | --- | --- |
| 하루 집계 | `20241202150000 <= DATE < 20241203150000`, 25,272행 | `job_u2C54qvesaUUCIUBzg4i0byeGHvc` |
| 슬롯 건수 지문 | `20241202150000 <= DATE < 20241202151500`, 1행 | `job_aCoVpLI4UX8hwBkxsjxM5fLXwM1H` |
| 슬롯 평균값 포함 지문 | 같은 슬롯, 1행 | `job_-N2uL5Q02c7jchfYHK-lzVrSupAt` |

세 쿼리는 각각 무료 유효성 검사에서 예상 1.64GB로 표시된 뒤 실행했다.
슬롯 조건은 출력/계산 행을 줄이지만 스캔은 파티션 단위라 같은 컬럼의 하루 쿼리와
예상 스캔량이 같았다. 세 실행의 예상 합은 화면 반올림 값 기준 약 4.92GB다.
이는 현금 결제액이나 확정된 무료 체험 차감액이 아니다. 별도 청구/무료 한도 집계로 확인해야 한다.
CSV 내보내기를 두 번 시도했지만 다운로드 완료 이벤트와 새 로컬 파일을 확보하지 못했다.
따라서 전체 집계 CSV 확보를 완료로 기록하지 않으며, 작은 결과는 JSON 탭에서 직접 읽었다.

## 실제 ZIP 입력과 Spark 결과

입력은 필터 전 영어/번역 GKG ZIP 두 개다. 상세 3% export의 통계를 모집단으로 바꿔 부른 것이 아니다.

```text
tmp/gdelt-12day-input/20241202150000.gkg.csv.zip
tmp/gdelt-12day-input/20241202150000.translation.gkg.csv.zip
```

`tools/dump_population_theme_counts.py`를 `local[2]`로 실행했다.
운영의 기존 `normalize_gkg → deduplicate_articles → build_daily_tables`를 그대로 사용한다.
raw 6,548 / quarantine 0 / dedup 6,548 / theme key 6,739, 종료 코드 0.
로컬 출력: `AI/output/verify-population-20260916/spark-slot-20241202150000.jsonl`.

| 비교 항목 | Spark | BigQuery |
| --- | --- | --- |
| 집계 키 수 | 6,739 | 6,739 |
| 키별 uniqueUrlCount 합 | 125,648 | 125,648 |
| 키별 publisherCount 합 | 84,086 | 84,086 |
| avgTone NULL 키 수 | 0 | 0 |
| 키별 avgTone 합, 6자리 | -8157.658490 | -8157.658490 |

두 합계는 테마별 중복 포함 membership 합이다. 서로 다른 기사 또는 매체 총수로 해석하지 않는다.
합계 비교만으로는 키별 동등성이 성립하지 않으므로 다음 두 전체 지문을 함께 대조했다.

## 전체 키 지문 정의 및 실제 값

키 `(eventDate, stream, theme, koreaScope)` 오름차순으로 정렬한다.
각 행을 `date|stream|theme|scope|uniqueUrlCount|publisherCount`로 직렬화하고
행 사이에 `~`를 넣은 UTF-8 문자열의 SHA-256을 구한다. 표본에서 구분자 충돌이 없음을 검사했다.

Spark와 BigQuery의 건수 지문:

```text
e0fafc9561c44fc695b7fef021b87d87ae5dde93a64f31bd448a9c63b95159b6
```

키별 평균값 검증은 각 행 끝에 `|ROUND(avgTone * 1000000)`의 정수값을 추가한다.
NULL은 `NULL` 문자열로 구분한다. 두 구현 모두 ties-away-from-zero 규칙으로 반올림한다.
정렬·건수·이 양자화 값 전체의 지문도 일치했다:

```text
5a7ed95d96edf26742809042522fe4214620e77397ff14b01f5630898d9f6742
```

이는 평균의 비트 단위 동일성이 아니라 키별 소수점 6자리 반올림 동등성이다.
동일 반올림 구간에 있으므로 이 표본의 평균 차이는 약 1e-6 미만 범위다.
지문 불일치가 나오는 후속 표본에서는 `compare_daily_theme_counts.py`로 실제 키별 diff를 확보한다.

## 코드 변경 및 이유

1. SQL에서 원문 `Themes`/`V2Themes`를 `original_themes`/`original_v2_themes`로 별칭 처리했다.
   BigQuery의 대소문자 무시 이름 해석에서 파싱된 배열 `themes`와 충돌하지 않도록 하기 위한 변경이다.
   실제로 실행된 변형도 이 별칭을 사용한다. 대표 선택이나 선별 정책을 고친 것은 아니다.
2. ZIP 모집단 집계 덤프 및 지문 함수를 추가했다. 합계만 맞아도 세부 키가 다른 문제를 막고
   서버에서 같은 실험을 재현하기 위한 진단 도구다. 덮어쓰기를 거부하며 운영 저장 경로를 사용하지 않는다.
3. 비교/생성/지문 테스트 18개 및 하위 검증 9개가 통과했다.
   이 테스트 수는 기존 data/news 예산 제어 테스트 수와 별개다.

## 다음 통과 조건

1. 전체 하루 원본 ZIP(서버에는 기존 적재분이 있을 수 있으므로 담당자 확인)을 같은 도구로 집계하고
   하루 SQL의 전체 키/건수/평균값과 대조한다. 빈 날·원천 결손은 별도 상태로 처리한다.
2. SQL은 `(DATE, GKGRECORDID)` 순서, Spark는 점수/관측/원본/행 순서로 중복 대표를 고른다.
   중복 URL이 있는 표본으로 차이를 측정하고 모집단 전용 중립 dedup과 버전 변경을 검증한다.
   아직 SQL의 버전 라벨만 믿고 운영 baseline에 넣으면 안 된다.
3. 하루 결과를 28일 baseline과 결합하기 전에 다중 날짜 실행과 하루 합계의 동등성,
   stream 가정, 원본 coverage 및 메타데이터 혼합 거부를 확인한다.
4. GMS 선별에서 계엄이 상위 2건 밖으로 밀리는 문제는 별도 골드셋으로 개선한다.
   이번 집계 일치는 선별 품질이나 완성 뉴스의 DB/UI 게시를 입증하지 않는다.

GMS 호출은 0회다. 서버/HDFS/서비스 DB/ACTIVE catalog는 변경하지 않았고 커밋/푸시도 하지 않았다.
