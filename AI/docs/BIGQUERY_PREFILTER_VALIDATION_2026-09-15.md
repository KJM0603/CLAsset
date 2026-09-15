# BigQuery 사전 필터 실제 검증 — 2026-09-15

## 결론

**BigQuery에서 2024-12-01~14 UTC의 실제 GDELT 데이터를 조회했다. 5,168,514행 중 149,484행(2.8922%)을 남겼다.** 상세 행 기준 97.1078% 감소, 약 34.58분의 1이다. 쿼리 자체는 **10.565초**, 처리량/청구량 표시는 각각 **9.35GB**였다.

이는 상세 기사 행의 축소 효과다. 기사 본문 다운로드, 파일 export/전송, HDFS 적재, Spark 군집화, GMS 추출, 백테스트까지 10.565초에 완료했다는 뜻이 아니다. **11년 완주·서버 10배 가속·GMS 크레딧 절감은 아직 미검증이다.**

## 실제 실행 근거

- 프로젝트: `compact-market-387905`, 콘솔 표시 **샌드박스**, 리전 `US`.
- 원천: `gdelt-bq.gdeltv2.gkg_partitioned`.
- 실제 14일 작업 ID: `compact-market-387905:US.job_BTv_pWUObp8PrQe01b1E-54lcmbt`.
- 시작: 2026-09-15 14:52:18 KST, 종료: 14:52:29 KST, 콘솔 기간: 10초 565밀리초.
- 처리한 바이트: 9.35GB, 청구된 바이트: 9.35GB, 슬롯 밀리초: 627,558. `청구된 바이트`는 과금 산정용 처리량 표기이지 실제 원화 결제 금액이 아니다. 요금제/무료 할당량은 [공식 비용 문서](https://docs.cloud.google.com/bigquery/docs/best-practices-costs)를 따른다.
- 메타데이터 조회로 28개 컬럼 및 `_PARTITIONTIME`의 분할 컬럼 여부를 실제 확인했다. UI 자동 검증에서 예상 스캔량을 확인한 뒤 SELECT를 실행했다. `maximumBytesBilled`는 이번 UI 실행에서 별도 설정하지 않았으며, 유료 운영 실행 전의 필수 게이트로 남긴다.
- GMS 호출 **0회**. 결제 활성화, 계정 업그레이드, 영구 함수/데이터셋 생성, 서버/HDFS 변경은 하지 않았다. 함수와 결과는 임시 객체다.

## 실제 결과

| 항목 | 14일 실제 결과 |
| --- | ---: |
| 원천 행 | 5,168,514 |
| 정확한 URL 문자열 고유 수 | 5,168,514 |
| PAGE_TITLE이 비어 있는 행 | 18,082 |
| 보강 후 해독/URL 정규화 불확실 행 | 9,740 |
| 어휘 조건 통과 행 | 141,124 |
| 불확실 행까지 보존한 상세 행 | 149,484 |
| 최종 상세 행 잔존율 | 2.8922% |
| `srclc` 언어 코드가 있는 행 | 3,313,469 |
| 전체 행의 V2Themes+V2Locations UTF-8 바이트 합 | 7,117,119,091 |

정확한 URL 문자열의 고유 수는 canonical URL dedup 결과가 아니다. 마지막 행은 필드 길이 합계이며 baseline 집계 결과, 압축 export 바이트, 별도 baseline 쿼리의 스캔 비용도 아니다. 이 실험은 baseline에 쓰이는 두 컬럼을 전체 행에서 읽었지만, 일별 테마/URL 통계나 28일 burst를 실제 생성하지 않았다.

날짜 조건은 `_PARTITIONTIME >= 2024-12-01` 및 `< 2024-12-15`와 DATE 정수의 같은 UTC 범위를 함께 사용했다. 이는 **UTC 14일**이지 KST 월/일별 운영 scope와 완전히 같은 입력 범위는 아니다. 날짜 분할 사용 근거는 [GDELT 공식 안내](https://blog.gdeltproject.org/announcing-partitioned-gdelt-bigquery-tables/)다.

## 실제로 발견하고 수정한 문제

### 1. 불확실 행을 전부 남기면 약 3%가 아니었다

첫 하루 실험(2024-12-04)은 제목에 `&`, `<`, `>`가 있거나 제목 없는 URL에 `%`가 있으면 모두 불확실로 간주했다. 431,776행 중 어휘 조건은 12,287행을 남겼지만, 불확실 236,423행까지 보존하자 **246,548행(57.1009%)**이 남았다.

> **수정 이유** Python의 HTML unescape/태그 제거와 SQL의 원문 매칭은 다르다. 원문과 NFKC본만 검색하면 `&#101;conomy`, `<b>eco</b>nomy` 등을 놓친다. 반대로 모든 HTML 표기를 무조건 보존하면 실제 축소 효과가 거의 사라졌다. 따라서 디코딩을 실제로 보강해야 했다.

임시 JavaScript UDF로 흔한 named entity와 정상 숫자 문자 참조를 **한 번만** 해독한다. 지원하지 않는 named entity, 특수/잘못된 숫자 참조는 불확실로 표시해 남긴다. NFKC → 태그 제거 → 공백 정리를 적용하며 제목 없는 percent-encoded/공백·제어문자 URL은 보존한다.

중간 하루 재측정은 불확실 행 791개, 최종 15,196행(3.5194%)이었다. 이 중간 실행은 URL에서 추출한 도메인을 사용했으므로 최종 정책 동등성 근거로 쓰지 않는다. 위 14일 실행은 다음 출처 필드 수정까지 반영했다.

### 2. 출처 판단은 URL 도메인이 아니라 SourceCommonName을 사용한다

현재 Python 측정과 Spark 정규화는 GKG 네 번째 필드인 `SourceCommonName`을 domain으로 사용한다. 최종 SQL도 해당 컬럼을 사용하도록 바꿨다.

> **수정 이유** URL의 host를 새로 계산하면 원천의 출처 필드와 달라질 수 있어 획득 단계에서 기존 후보를 잃을 수 있다. 또한 현재 Spark는 도메인 단순 `endswith`, Python은 정확한 도메인 또는 `.` 접미사를 사용한다. 실험 SQL은 더 넓은 **현행 Spark 접미사 집합**을 남기고, 그 정책 차이를 숨기거나 이 실험 안에서 운영 정책을 고치지 않았다.

### 3. 동일 정책 신호의 항등식이 아닌 실제 SQL 엔진 회귀를 추가했다

현재 경제 어휘 75개, WATCH 어휘 27개, 한국 매체 22개 및 경계 반례 14개, 총 **138개 입력**을 실제 BigQuery에서 검사했다. Python의 실제 `classify_candidate`와 `economy_or_korea_watch`로 기대값을 확인했다.

| 회귀 항목 | 실제 BigQuery 결과 |
| --- | ---: |
| 전체 사례 | 138 |
| Python 상세 게이트 통과 | 136 |
| SQL 상세 게이트 통과 | 137 |
| Python 통과인데 SQL 탈락 | 0 |
| 누락 key 목록 | 빈 목록 |

추가 1개는 `notkbs.co.kr` 반례다. Python에서는 한국 매체가 아니지만 현행 Spark의 넓은 접미사 규칙과 SQL에서는 보존된다. 숫자/hex entity, 태그를 지우면 이어지는 단어, 전각 문자, Unicode 공백, URL slug/percent, 빈 제목, `srclc:kor`, 중첩 entity 및 잘못된 숫자 참조도 검사했다. `economy&amp;#120;`을 반복 해독하면 `economyx`가 되어 Python에서 통과했던 어휘가 사라질 수 있으므로 **single-pass**가 중요하다.

> **수정 이유** 서로 다른 정규식·디코딩 엔진에서도 같은 입력이 보존되는지 실제 SQL 실행으로 확인해야 한다. 다만 138개 유한 회귀의 성공은 **14일 모든 행에서 Python/SQL 상위집합을 대조했다는 증명이나 실제 사건 recall 검증이 아니다.** 이를 다음 게이트로 남긴다.

## 재현 도구 및 로컬 검증

- [SQL 생성기](../spark-pipeline/tools/bigquery_prefilter_probe.py): 실제 정책 어휘에서 조건을 생성하며 1~14일 UTC 범위만 허용한다. 실행/인증/네트워크 접근은 하지 않고 SQL을 stdout에 출력한다.
- [생성기 테스트](../spark-pipeline/tests/test_bigquery_prefilter_probe.py): 날짜 상한, 실제 어휘 사용, RE2 경계, 실제 Python 기대값, 임시 함수/입력 제한을 확인한다.
- UI 실험 SQL을 재현 도구로 정리한 것이며 **생성기의 SQL 문자열과 UI 작업 SQL은 서식·CTE 구성까지 byte-for-byte 같은 파일은 아니다**. 실제 실행 근거는 위 작업 ID와 결과이며, 생성기 파일 hash를 실행 쿼리 hash인 것처럼 쓰지 않는다.
- 현재 정책 SHA-256: `204faaaccb9b6b696a177ed940792a07a583342357f0c80407c420262aea7b5b`.
- 사전 필터·도구·새 생성기 테스트 **25개 및 subtest 3개 통과**.
- 별도로 실제 로컬 Spark 테스트 **13개 통과, 434.90초**. `.tools/temurin17/jdk-17.0.20.1+1`의 JDK와 `.venv` PySpark를 사용했다. 기존의 “Java 부재로 실행 불가능” 판단은 PATH만 확인한 오류였으며 철회한다. 작업 복사본의 합성 fixture 테스트이며 서버/14일 실제 데이터의 전체 Spark 동등성 실험은 아니다. 프로세스 exit code는 0이고 테스트 종료 뒤 Windows `Access denied` 출력이 있었으므로 테스트 통과와 종료 메시지를 구분한다.

실행 위치: `AI/spark-pipeline`.

```text
python -m tools.bigquery_prefilter_probe --start 2024-12-01 --end 2024-12-15
python -m tools.bigquery_prefilter_probe --fixtures
python -m pytest tests/test_bigquery_prefilter_probe.py tests/test_prefilter_policy.py tests/test_prefilter_tools.py -q
```

## 남은 통과 조건과 다음 작업

**상세 필터의 실제 SQL 축소 효과는 확인했다. 운영 경로 적용은 아직 승인하지 않는다.**

1. 14일 ZIP/BigQuery 원천 coverage와 입력 행 digest를 대응시키고, 모든 대응 행의 Python 게이트 통과 집합이 SQL 집합에 포함되는지 검사한다. 번역 언어 코드가 많이 있다는 사실만으로 양 스트림의 슬롯 coverage가 완전하다고 선언하지 않는다.
2. 현재 획득 필터를 바로 운영에 넣으면 안 된다. **전체 scope 정규화·대표 선택 → 모집단 집계/상세 분리 → 상세 필터** 순서와 대표 점수·원본 위치를 보존하는 dedup 경로를 구현/대조한다.
3. 전체 모집단 일별 테마/고유 URL 통계와 28일 baseline을 별도로 생성하고, 필요한 컬럼의 별도 dry-run 비용을 합산한다. 이번 9.35GB는 그 운영 경로의 총비용이 아니다.
4. 실제 상세 export 포맷, GCS/전송/HDFS 바이트·시간, Spark 입력 어댑터·후보/점수/intake 동등성을 측정한다. 이번에 HDFS에 14일 뉴스를 적재한 것은 아니다.
5. 별도로 GMS 출력 스키마/프롬프트·호출 수를 줄인 비용/품질 실험을 수행한다. **상세 행 수 34.58배 감소가 GMS 비용 34.58배 감소를 뜻하지 않는다.** GMS는 이미 선별된 사건에 호출하기 때문이다.
6. 연도별 필요한 컬럼의 dry-run으로 11년 스캔량을 확인하고 무료 할당량·유료 비용 상한·`maximumBytesBilled`를 정한다. 단일 2024년 14일 표본을 역사 전체의 비율/가격/시간으로 확정하지 않는다.

운영 정책·CLI·서버 작업을 바꾸지 않았고, 이번 도구는 검증 SQL 생성용으로만 추가했다. Windows computer-use 스킬에 따라 인증은 사용자에게 인계했으며, 로그인 이후 공개 데이터 검증만 수행했다.
