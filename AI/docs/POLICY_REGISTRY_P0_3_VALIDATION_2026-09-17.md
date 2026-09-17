# 정책 registry P0-3 중간 검증 (2026-09-17)

상위 계획: [2017년 1년 백테스트 E2E rehearsal 실행 계획](ONE_YEAR_BACKTEST_REHEARSAL_PLAN_2026-09-16.md)
판정: **부분 통과. 운영 활성화와 P0-3 완료 선언은 금지한다.**

## 1. 이번 단계에서 검증한 것

이번 단계는 DRAFT registry가 Python 참조 구현과 BigQuery RE2에서 같은 방향으로 동작하는지, 그리고 이미 확보한 하루 상세 export에서 후보량이 어느 정도인지 확인했다. GMS 호출과 운영 필터 변경은 하지 않았다.

추가된 구현은 다음과 같다.

- `classet_spark/registry_matcher.py`: 단일 HTML entity decode, NFKC, 태그 제거, 공백 정규화, 영문 경계 규칙을 가진 Python 참조 matcher
- `tools/registry_equivalence_probe.py`: 같은 registry snapshot에서 BigQuery fixture/day SQL 생성
- `tools/measure_registry_export.py`: 기존 BigQuery 상세 JSONL에서 registry 조건부 잔존량 측정
- registry에 누락되어 있던 영문 금리 별칭 `interest rate` 추가

registry snapshot SHA-256은 `9222b92c4dd1c6b5d976c2f741f8acd1d8b8d9c329490251aa528920cde08809`다.

## 2. BigQuery RE2 실제 실행

프로젝트 `project-791f0e83-0a18-4898-9f7`에서 상수 fixture만 사용하는 0B 쿼리를 실행했다.

| 항목 | 결과 |
| --- | --- |
| BigQuery job | `job_1ySLbq439fDseOcs62zTH17dojZE` (US) |
| 처리 바이트 | 0B |
| fixture | NFKC 전각 영문, Unicode NEL 공백, HTML 태그, 한글 조사 접미, 영문 경계 음성, 스포츠 음성 |
| fixture 행 | 6 |
| mismatch | 0 |
| mismatch keys | `[]` |

이 결과는 RE2 문법과 핵심 정규화 반례가 실제 BigQuery에서 동작했다는 증거다. **전체 registry SQL이나 GDELT 하루 전량의 Python/Spark 동등성을 증명하지는 않는다.** 생성된 전체 fixture/day SQL은 후속 실행 대상으로 남긴다.

## 3. 기존 하루 상세 export 측정

입력은 `gdelt-detail-2024-12-03.jsonl.gz`이며 SHA-256은 `58d26cab0f418aafc6d592cd5a6c45c1a2fccc8149b56d641d33279ad508b789`다.

| 항목 | 결과 |
| --- | ---: |
| 입력 행 | 11,791 |
| registry 일치 행 | 518 |
| 조건부 잔존율 | 4.3932% |
| PAGE_TITLE 누락 | 46 |
| URL slug fallback 사용 | 25 |

범주별 일치 행은 금리·유동성 157, 지정학 115, 무역·수출 111, 거시 76, 에너지 43, 재정·세제 18, 시장규제·스트레스 2다. 이 날에는 지배구조 일치 행이 없었다.

중요한 한계: 이 11,791행은 GDELT 전체가 아니라 **기존 BigQuery 상세 사전필터를 이미 통과한 모집단**이다. 따라서 4.3932%를 GDELT 원본 잔존율이나 11년 비용 절감률로 사용하면 안 된다. 기존 2.89% 상세 잔존율과 단순 곱셈해도 안 된다. 두 단계의 포함관계와 동일 입력 diff를 먼저 확인해야 한다.

## 4. 자동 테스트

- P0-1~3 관련 테스트: 19 passed
- Spark/Java 의존 테스트 4개를 제외한 전체 회귀: 89 passed, 9 subtests passed
- 제외 사유: 로컬 Java/Spark 실행 환경 미구성. 서버 검증으로 대체하기 전까지 Spark 통과로 기록하지 않는다.

## 5. 아직 통과하지 않은 게이트

P0-3 완료에는 다음이 모두 남아 있다.

1. 별도 검토자가 만든 sealed holdout `MUST_KEEP` 100% 및 결합 비용 gate 통과
2. 동일한 하루 전체 모집단에서 `SparkPass \ BigQueryPass = 0`
3. 전체 registry fixture SQL의 BigQuery 실행 결과 diff 0
4. 서버 Spark가 같은 registry SHA와 관측일 규칙으로 동일 결과를 생성

따라서 DRAFT registry를 운영 BigQuery export, Spark candidate policy 또는 GMS 입력 게이트에 연결하지 않는다.

## 6. 다음 단계

다음 구현 단계는 P0-4 월별 BigQuery exporter다. 단, P0-3 미완료 상태에서 2017년 12개월 export를 실행하지 않는다. 먼저 exporter를 **dry-run/no-write 기본값**으로 만들고 다음 정보를 manifest에 고정한다.

- KST 시작·종료 경계와 UTC partition 범위
- project, location, registry SHA, query SHA
- dry-run bytes와 사용자 승인용 비용 추정
- 실제 실행 시 job ID, bytes processed/billed, row count, object SHA-256
- 월별 재실행 시 덮어쓰기 금지와 resume 규칙

P0-4 도구 구현과 fixture 테스트는 GMS 0, BigQuery 실제 스캔 0으로 진행할 수 있다. 실제 export는 P0-2~3 게이트가 닫힌 뒤 별도 승인된 run plan으로 실행한다.
