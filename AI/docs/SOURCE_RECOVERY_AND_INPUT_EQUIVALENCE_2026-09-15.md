# 원문 확보율·처리 단가·BigQuery 입력 동등성 실측 — 2026-09-15

브랜치: `feat/S15P21A607-136-entire-data`  
상태: 측정 기록. GMS 호출 0회, 서버·HDFS 변경 없음, 결제 없음. 정책 변경이나 범위 승인이 아니다.

검토안 v2 §12의 2-b(과거 기사 원문 확보율)와 §13의 미검증 가설 몇 개를 로컬에서 실측했다. 이 PC에서 한 측정은 서버와 네트워크·CPU가 다르므로 그 한계를 각 절에 적었다. 결과 JSON은 버전 관리 밖 `AI/output/source-recovery-20260915/`에 있고, 스크립트는 저장소에 있다.

## 1. 과거 기사 원문 확보율 (실사이트)

스크립트: [probe_source_recovery.py](../data-pipeline/tools/probe_source_recovery.py). 과거 검증의 interval-quality 보고서에서 연도별 후보 URL 40건씩 160건을 구간·목록별 round-robin으로 뽑아, 운영 코드의 `source_from_candidate`(수집 → trafilatura 본문 250자 이상 → HTML 메타의 명시적 게시 시각)를 그대로 실행했다. 2017~2022 표본은 과거 검증 당시 English만 받았던 후보라 English 전용이고, 2024 표본만 두 스트림이 섞여 있다.

| 연도 | 통과 | 수집 실패 | 본문 부족 | 게시시각 미확인 |
| --- | ---: | ---: | ---: | ---: |
| 2017 | 6 (15.0%) | 28 | 4 | 2 |
| 2019 | 7 (17.5%) | 29 | 2 | 2 |
| 2022 | 12 (30.0%) | 18 | 1 | 9 |
| 2024 | 27 (67.5%) | 5 | 1 | 7 |

수집 실패의 원인은 "사라짐"보다 "차단"이 많다.

| 연도 | 사라짐(404·410·DNS) | 차단(401·403·429·503) |
| --- | ---: | ---: |
| 2017 | 13 | 15 |
| 2019 | 6 | 21 |
| 2022 | 6 | 11 |
| 2024 | 3 | 2 |

2019년 차단 21건 중 13건은 reuters.com 401 하나다(표본 40건 중 로이터가 13건). 로이터는 2017년에도 전부 401, marketwatch는 401, openpr은 매년 403이다. 후보 선별 단계에서 차단이 확실한 도메인은 대표 출처 순위를 낮추거나 denylist에 넣어야 GMS 호출 전에 탈락하지 않는다.

## 2. Wayback 스냅샷으로 복구되는 비율

스크립트: [probe_wayback_recovery.py](../data-pipeline/tools/probe_wayback_recovery.py). 같은 160건 전부에 대해 availability API로 사건일에 가장 가까운 스냅샷을 찾고 `id_` 원본 바이트를 받아 1절과 같은 판정을 적용했다. 4개 동시 연결로 약 130건을 지나자 archive.org 연결 오류가 나기 시작해 2024년 14건이 측정되지 않았다. 운영에서는 초당 1건 수준으로 늦춰야 한다.

| 연도 | 실사이트만 | 실사이트 또는 Wayback, 게시시각 확인 | 본문까지만 확보(게시시각 미확인 포함) | 스냅샷 없음 |
| --- | ---: | ---: | ---: | ---: |
| 2017 | 15.0% | 22.5% | 52.5% | 22 |
| 2019 | 17.5% | 40.0% | 50.0% | 25 |
| 2022 | 30.0% | 45.0% | 60.0% | 21 |
| 2024 | 67.5% | 67.5% | 72.5% | 21 |

읽는 법:

- Wayback은 차단된 기사를 실제로 살린다. 복구된 본문 대부분이 실사이트에서 401·403·404였던 건이다(2017년 12건, 2019년 11건, 2022년 7건). 로이터 401도 스냅샷으로 열린다.
- 현재 검증 기준으로는 복구분의 절반 이상이 다시 탈락한다. 2017년 복구 본문 18건 중 13건이 HTML에서 명시적 게시 시각을 찾지 못한다. 옛 페이지는 메타태그가 없거나 스냅샷에서 스크립트가 잘려 있다.
- 세 번째 열은 **본문 확보율**이지 **시점 검증 통과율**이 아니다. 스냅샷 시각이 사건일 7일 이내인 경우가 복구 본문 55건 중 52건이지만, GDELT가 당시 그 URL을 관측했다는 사실과 며칠 뒤 스냅샷이 있다는 사실은 스냅샷 본문 전체가 사건 당시 그대로였다는 증거가 아니다. 기사는 원래 게시 시각을 유지한 채 이후에 수정·보강될 수 있으므로, 이 본문을 사건 시점 자료로 쓰면 미래 정보가 섞일 수 있다. "GDELT 관측 시각을 발행 상한으로, 스냅샷 시각으로 재확인"하는 규칙을 허용하면 두 번째 열이 올라가겠지만 그 폭은 이 실험으로 확정할 수 없고, 허용 여부 자체가 시점 적격성 기준을 바꾸는 정책 결정이다. 완화하더라도 GDELT 관측 시각에 가장 가까운 스냅샷을 우선하고 관측 이후 스냅샷은 별도 표시하는 편이 안전하다.
- 이 표본의 천장: 스냅샷 자체가 없는 URL이 연도마다 21~25건이라, 이 160건에서는 Wayback과 규칙 완화를 모두 적용해도 2017~2019년 URL 단위 본문 확보율이 50~60%를 넘지 못한다. 표본은 English 중심의 상위 후보 40건이며 무작위·모집단 가중 표본이 아니므로 전체 과거 카탈로그의 상한으로 읽지 않는다. 후보 하나에 출처 2~3개를 시도하는 군집 단위 확보율과 GMS 게시 성공률은 14일 파일럿과 초기 연도 표본에서 따로 재야 한다.

결정 항목(검토안 v2 §14에 반영): Wayback 스냅샷을 출처로 허용할지, 게시 시각에 "GDELT 관측 시각 + 스냅샷 상한" 규칙을 허용할지, 둘 다 거부하면 2020년 이전 카탈로그가 후보의 15~30%로만 채워진다는 점을 시연 범위에 어떻게 반영할지.

## 3. 사전 필터의 CPU 단가 (이 PC 단일 코어)

스크립트: [probe_prefilter_cpu.py](../spark-pipeline/tools/probe_prefilter_cpu.py), [probe_prefilter_cpu_alternation.py](../spark-pipeline/tools/probe_prefilter_cpu_alternation.py). 로컬 표본 ZIP 24개, 유효 행 61,842건. 정책 코드 버전은 측정 당시 `three-net-v5.2-policy-regime`이며 이후 도메인 경계 수정(v5.3)은 처리율에 영향이 없는 변경이다.

| 단계 | 처리율 | 비고 |
| --- | ---: | --- |
| 압축 해제·필드 분리만 | 5,154행/초 | |
| + 현재 정책 분류·사전 필터 | 411행/초 | 어휘 252개를 행마다 정규식 252번 검색 |
| 같은 작업, 정규식 사전 컴파일 | 541행/초 | 1.3배. 컴파일이 아니라 검색 횟수가 병목 |
| 어휘 목록별 통합 정규식 1개 | 2,163행/초 | 5.3배. 잔존 행 1,451건으로 동일 |

원본 7.01TB를 12-03 하루(1.68GB, 435,661행)로 환산하면 약 18억 행이다. 현재 정책의 Python 경로는 약 51코어·일, 통합 정규식이면 약 10코어·일이다. 데이터 서버(t3.xlarge, 4 vCPU, 기본 성능 vCPU당 40%)의 코어는 이 데스크톱보다 느리고, 며칠간 전력 사용 시 CPU 크레딧 소진 또는 Unlimited 초과 과금이 발생한다(인프라 문서 02 참조). Spark 경로는 SQL 표현식이라 별도 수치(서버 16분/일)를 쓴다.

## 4. GDELT 다운로드 대역폭 (이 PC, 대리 측정)

스크립트: [probe_gdelt_bandwidth.py](../spark-pipeline/tools/probe_gdelt_bandwidth.py). 2024-11-26 KST의 서로 다른 슬롯 12개씩.

| 동시 연결 | 용량 | 소요 | 속도 |
| ---: | ---: | ---: | ---: |
| 1 | 131MB | 87초 | 1.51MB/s |
| 4 | 130MB | 63초 | 2.07MB/s |
| 8 | 118MB | 62초 | 1.89MB/s |

연결 수와 무관하게 2MB/s 근처에서 막히므로 이 PC 네트워크의 상한이다. 서버는 직렬로 5.6MB/s를 냈고 병렬 효과는 서버에서 재야 한다. 서버 측정 명령은 `classet-gdelt-hdfs-ingest --date <새 날짜> --cache-dir /var/tmp/classet-gdelt-cache --download-only --download-workers 4`(그리고 8)이며 결과 JSON의 `durationsSeconds.downloadAndVerify`와 ledger 바이트 합으로 MB/s가 나온다.

## 5. BigQuery 입력 어댑터와 슬롯 동등성

구현: [bigquery_input.py](../spark-pipeline/classet_spark/bigquery_input.py), CLI `--input-format bigquery-jsonl`, 테스트 [test_bigquery_input.py](../spark-pipeline/tests/test_bigquery_input.py). BigQuery 상세 export(13컬럼 JSONL)를 GKG 27필드 탭 구분 행으로 재구성해 기존 `normalize_gkg`와 정책 코드를 그대로 통과시킨다. 파일명이 없으므로 `TranslationInfo`가 비어 있지 않으면 Translingual로 본다.

실데이터 대조: 로컬의 KST 2024-12-03 export(11,791행)와 같은 UTC 슬롯 2024-12-02 15:00의 ZIP 두 개(English·Translingual)를 각각 파이프라인에 넣어 비교했다.

| 항목 | 값 |
| --- | ---: |
| ZIP 경로 dedup 후 행 | 6,548 |
| ZIP 경로 획득 게이트 통과 행 | 168 |
| BigQuery export의 해당 슬롯 행 | 180 |
| 게이트 통과 행 중 export에 없는 것 | 0 |
| 공통 180행의 정책 컬럼 불일치 | 0 |

비교한 컬럼은 `stream, eventDate, observedAt, domain, url, canonicalUrl, title, themes, koreaScope, sourceLanguage, tone, candidateReasons, candidateScore, transmissionChannels`다. 이 슬롯에서 SQL 사전 필터는 Spark 게이트의 상위집합이고(불확실 행 12건이 추가로 남음), 어댑터를 거친 행은 ZIP 경로와 같은 결과를 냈다. 이는 2024년 한 슬롯 6,548행의 관측이며 입력 동등성 위험이 해소됐다는 뜻이 아니다. 14일 전수, 초기 연도(PAGE_TITLE이 없는 2016·2018 행), 스트림별 대조가 남아 있다.

상세 입력 경로의 안전장치: `--input-format bigquery-jsonl`로 만든 `daily_theme_counts`는 `population=DETAIL_EXPORT_ROWS`로 저장되어 기준선 로더가 거부하고, burst는 `--population-theme-counts`로 전체 모집단 집계를 따로 넘길 때만 계산한다. 넘기지 않으면 `burstEvaluation: SKIPPED_DETAIL_INPUT`으로 기록된다.

모집단 집계 쪽은 [bigquery_population_daily_theme_counts.sql](../spark-pipeline/tools/sql/bigquery_population_daily_theme_counts.sql) 초안과 비교 도구 [compare_daily_theme_counts.py](../spark-pipeline/tools/compare_daily_theme_counts.py)를 두었고 실행하지 않았다. 대표 선택 순서(Spark는 candidateScore 우선)와 stream 유도 방식이 다르다는 점을 헤더에 적었으며, 12-03 하루를 BigQuery에서 실행해 서버의 Spark `daily_theme_counts`와 대조하는 것이 다음 게이트다.

## 6. 이 측정이 바꾸는 판단

- BigQuery 경로에서 입력 어댑터는 한 슬롯에서 ZIP 경로와 일치했다. 남은 검증은 14일·초기 연도·스트림별 입력 대조, 모집단 집계 SQL의 동등성, 그리고 결제 승인이다.
- 어떤 경로든 2020년 이전 카탈로그는 원문 확보율에 묶인다. 이 표본에서는 Wayback과 시점 규칙 결정 없이 후보 URL의 15~30%만 시점 검증을 통과했고, 군집 단위·전체 범위 수치는 아직 없다.
- Python 사전 필터를 서버에서 쓰려면 정규식 통합이 선행돼야 한다. 5배 차이는 서버에서 2주와 2개월의 차이다.
