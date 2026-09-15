# BigQuery 하루치 상세 export 실험 — 2026-09-15

## 최종 판정

**하루치 상세 결과의 export 및 로컬 수신 검증 통과.** 최초 조회를 재실행하지 않고 기존 작업의 결과를 REST로 읽어 gzip JSONL 파일을 생성한 뒤 로컬에 확보했다. 서버/HDFS 적재와 Spark 입력/정책 동등성은 아직 검증하지 않았다.

| 로컬 검증 항목 | 결과 |
| --- | --- |
| 파일 | `AI/output/bigquery-export-20260915/gdelt-detail-2024-12-03.jsonl.gz` (gitignored) |
| JSONL 파서 기준 행 수 | 11,791 |
| 모든 행의 컬럼 | 동일한 13개 컬럼, 순서 포함 일치 |
| 압축 전 UTF-8 JSONL | 30,977,766 bytes |
| gzip 파일 | 7,011,059 bytes (약 7.01MB) |
| DATE 최소/최대 | `20241202150000` / `20241203144500` |
| 모든 DATE 경계 | 요청한 UTC 반개구간 내에 포함 |
| 고유 GKGRECORDID | 11,788 — ID만으로 행 유일성을 가정하면 안 됨 |
| 고유 DocumentIdentifier | 11,791 — 전달 문자열 기준, 정규화 URL dedup 결과가 아님 |
| SHA-256 | `58d26cab0f418aafc6d592cd5a6c45c1a2fccc8149b56d641d33279ad508b789` |

Cloud Shell 출력과 로컬 파일 SHA-256이 일치했다. 로컬에서 gzip 전체 해제 및 JSON 파싱으로 끝까지 확인했다. 조회 시간 8.297초와 별개로 **REST 읽기/압축/로컬 전송의 개별 소요 시간은 측정하지 않았으므로 처리량 수치를 만들지 않는다.**

> **수정 이유 — 실제 전송까지 통과:** 다운로드 이벤트가 timeout이어도 다운로드 파일은 생성될 수 있었다. 브라우저 이벤트 유무만으로 다운로드 실패를 확정하지 않고 파일시스템의 실제 생성 파일, 파싱 행 수, 원격/로컬 hash를 판정 근거로 삼았다. 이 하루 표본의 파일 크기는 11년 전체 크기나 모집단 baseline 크기를 확정하지 않는다.

## 범위와 실행 결과

결제 없는 샌드박스 `compact-market-387905`에서 **KST 2024-12-03 하루**의 상세 획득 게이트 결과를 실제 조회했다. 11년 실행, GMS 호출, 서버/HDFS 적재, 결제 활성화는 하지 않았다.

| 항목 | 실제 확인값 |
| --- | --- |
| 원천 | `gdelt-bq.gdeltv2.gkg_partitioned` (US) |
| UTC 경계 | 2024-12-02 15:00:00 이상, 2024-12-03 15:00:00 미만 |
| 파티션 경계 | 2024-12-02 이상, 2024-12-04 미만 |
| DATE 경계 | `20241202150000 <= DATE < 20241203150000` |
| 작업 ID | `compact-market-387905:US.job_ta6U4-4DihxoA0MdXjviB21E_5mE` |
| 실행 시간 | 8.297초 |
| 처리/청구 바이트 표시 | 각각 2.05GB (UI 반올림값; 현금 청구액이 아님) |
| 슬롯 밀리초 | 60,611 |
| 결과 | 11,791행, 13개 평면 컬럼 |

컬럼은 `GKGRECORDID`, `DATE`, `SourceCollectionIdentifier`, `SourceCommonName`, `DocumentIdentifier`, `Themes`, `V2Themes`, `V2Locations`, `V2Persons`, `V2Organizations`, `V2Tone`, `TranslationInfo`, `Extras`다. `Extras`는 원본 전체 XML이 아니라 **원본 `<PAGE_TITLE>...</PAGE_TITLE>` 부분만** 보존했다. 제목 판정을 위한 디코딩과 전달용 원본 제목을 구분했다.

> **이 실험을 추가한 이유:** 조회 속도나 잔존율만으로 서버에 옮길 수 있다고 판단할 수 없다. 실제 파일 저장 제한, 파일 크기, 모든 행의 수신 여부를 확인해야 한다. 한편 이 결과는 기사 본문이나 완성된 이슈가 아닌 GDELT 메타데이터와 URL이다.

## 게이트와 해석 한계

앞선 실험과 같은 `uncertain OR economy OR (watch AND (korea OR korean_source))` 상세 게이트를 사용했다. HTML entity single-pass 처리, NFKC, 제목 없는 URL slug 대체 및 불확실한 입력의 fail-open 보존을 포함한다.

**운영 경로의 무손실 승인은 아니다.** 전체 scope URL 정규화·대표 선택 이전의 실험 게이트이며, 현재 필수인 dedup 선행 순서를 구현하지 않았다. 필터 전 모집단 테마 통계와 28일 baseline도 이번 파일에 없다. 현재 Spark ZIP 입력 경로가 이 CSV를 그대로 읽는 것도 아니다.

## 파일 저장 검증

하루치 전체를 로컬 CSV로 저장하려 하자 UI가 **11,791행 중 4,170행만 저장 가능**하다고 경고했다. 이를 하루치 전체 export 완료로 인정하지 않았다. 로컬 결과 다운로드는 10MB 제한이다. [공식 결과 저장 문서](https://docs.cloud.google.com/bigquery/docs/writing-results).

기존 임시 결과에서 `ROW_NUMBER() OVER(ORDER BY DATE, GKGRECORDID, DocumentIdentifier, TO_JSON_STRING(t))`로 첫 2,000행을 조회했다. 공개 원천을 다시 스캔하지 않았다. 작업 ID는 `compact-market-387905:US.job_FS4yTpT5yTzyEdxy1nBdYPeyf7bf`다. 2,000행에서는 잘림 경고가 없었으나 브라우저 다운로드 이벤트가 두 번 모두 확인되지 않았고, 로컬 Downloads에도 새 파일이 없었다. **파일 수신 완료·크기·SHA-256은 아직 확인되지 않았다.**

대안으로 전체 하루 결과의 Google Drive CSV 저장(메뉴 상한 1GB)을 요청했다. 시작 알림 뒤 **`Access Denied: BigQuery BigQuery: Permission denied while writing data.`**로 실패했다. 같은 로그인 계정의 Drive 화면에도 **저장공간 초과 및 새 파일 생성/업로드 불가**가 표시됐다. 용량 초과는 확인된 장애이지만, BigQuery의 포괄적인 권한 오류가 오직 용량 때문이라고 단정하지 않는다. 권한 변경·공간 구매·기존 파일 삭제는 하지 않았다. 완료 CSV 링크나 로컬 파일은 확보하지 못했다.

**이 시점의 판정은 하루치 조회 성공 / 전체 export 미통과였다.** 처음에는 Chrome 분할 다운로드 또는 Drive 여유 공간 확보를 다음 단계로 제시했으나, 사용자에게 데이터 다운로드 작업을 넘길 필요가 없는 REST 결과 읽기 경로를 추가했다. 이후 첫 2,000행의 로컬 JSON 다운로드도 45초 동안 이벤트가 확인되지 않았고 당시 Downloads에 새 결과 파일이 없었다. 이는 다운로드 메뉴 경로의 미통과이지, 모든 데이터 전송 수단이 불가능하다는 뜻은 아니었다. 최종 결과는 문서 맨 앞의 로컬 검증 표를 우선한다.

### 후속: Cloud Shell에서 기존 결과를 REST로 읽기

[Cloud Shell](https://shell.cloud.google.com/?project=compact-market-387905&pli=1&show=ide%2Cterminal)을 실제 열었고 처음에는 **“Cloud Shell 승인”** 창에서 멈췄다. 사용자에게 승인 절차를 요청했고 사용자가 완료했다고 알려준 뒤 같은 Cloud Shell의 현재 세션을 재연결했다. 로컬에는 PATH상의 `gcloud`/`bq`와 기본 위치의 ADC 파일이 확인되지 않았으므로, 브라우저 로그인만으로 로컬 REST 인증이 준비됐다고 간주하지 않았다.

- [다운로드 도구](../spark-pipeline/tools/download_bigquery_day_result.py)는 Python 표준 라이브러리와 Cloud Shell에 설치된 `gcloud`만 사용한다.
- 이미 실행한 전체 하루 작업의 `jobs.getQueryResults`를 `pageToken`으로 끝까지 읽는다. SQL 제출, 공개 원천 재스캔, GMS 호출, GCS/Drive 생성은 하지 않는다. [공식 REST 페이지네이션 계약](https://docs.cloud.google.com/bigquery/docs/reference/rest/v2/jobs/getQueryResults).
- 전달 형식은 UTF-8 **JSONL + gzip**이다. 13개 평면 컬럼, 정수 타입, NULL, 원본 제목을 보존한다. 현재 Spark ZIP 경로의 입력 어댑터가 자동으로 생기는 것은 아니다.
- 전체 11,791행, UTC 날짜 경계, 컬럼 목록을 확인하고 바이트 크기와 SHA-256을 출력한다. 일부 행만 받으면 완료 파일로 게시하지 않는다. 인증 토큰은 메모리에만 사용하고 출력하지 않는다.
- [도구 테스트](../spark-pipeline/tests/test_download_bigquery_day_result.py) 4개 통과: 다중 페이지 수신, 잘린 결과 거부, 하루 종료 경계 거부, 기존 파일 보존. **합성 입력의 로컬 테스트이며 실제 API 수신 성공을 뜻하지 않는다.**

승인 이후 도구를 Cloud Shell 홈에 업로드해 다음 명령을 실제 실행했다. Cloud Shell에서 11,791행 전체의 압축 파일과 hash가 생성됐고, 이후 로컬 readback까지 완료했다. 터미널 입력 재시도 과정에서 같은 명령이 두 번 전달됐는데, 두 번째 실행은 `FileExistsError`로 기존 결과를 보존했으며 공개 원천 조회는 실행하지 않았다.

```text
python3 download_bigquery_day_result.py --output gdelt-detail-2024-12-03.jsonl.gz
```

Cloud Shell 파일 다운로드 메뉴에서 대상 경로 변경이 실제 전송 경로에 반영되지 않아 `/home/zing6587` 폴더 ZIP이 로컬에 생성됐다. 생성 시각·크기와 요청 동작을 확인한 뒤, ZIP에서 **이번 결과 파일 하나만** 추출했다. 다른 항목은 추출/출력/저장소에 반영하지 않았다. 별도 결과 파일 hash 일치를 확인하고 이번에 잘못 생성된 `Downloads/zing6587.zip`만 삭제했다. 기존 사용자 파일이나 Cloud Shell 홈은 삭제하지 않았다. 원격 결과 파일은 `/home/zing6587/gdelt-detail-2024-12-03.jsonl.gz`에 남아 있으므로 동일 데이터의 재다운로드가 가능하다.

임시 결과가 만료됐다면 기존 작업을 읽을 수 없을 수 있다. 그 경우 무료 잔여량과 재실행 범위를 먼저 확인하고 하루 쿼리를 재실행해야 하며, 임의로 11년 쿼리를 실행하지 않는다.

> **수정 이유 — CSV 메뉴를 필수 경로로 취급하지 않음:** 10MB 메뉴 제한과 Drive 용량 문제를 해결하기 위해 기존 사용자 파일을 삭제하거나 결제를 켤 필요는 없다. 결과 읽기 API와 Cloud Shell을 대안으로 준비하고, 사용자가 필요한 최소 단계는 다운로드 대신 인증 승인으로 좁혔다. 실제 수신 검증은 계속 별도 미통과 게이트다.

> **수정 이유 — 조회 성공과 export 성공 분리:** 부분 CSV나 저장 시작 알림을 전체 파일 확보로 표현하면 전송량·시간 추정이 잘못된다. 실제 11,791행 파일의 수신을 별도 통과 조건으로 둔다.

## 다음 통과 조건

1. **완료:** 전체 gzip JSONL 확보 및 JSON 파서 기준 11,791행·13개 컬럼·UTC 날짜 경계, 바이트 크기 및 SHA-256 확인. CSV 자체는 필수 조건이 아니다.
2. 필터 전 모집단/28일 baseline 별도 생성과 비용 합산.
3. CSV 또는 Parquet 입력 어댑터를 구현하고 기존 ZIP 경로와 후보/점수/intake 대조.
4. 서버 전송/HDFS/Spark 실제 시간을 따로 측정. 8.297초는 다운로드나 전체 파이프라인 시간이 아니다.

이번 턴에서는 새 유료 자원·GMS 호출·서버 실행·커밋/푸시를 하지 않았다. Drive 스킬의 완료 파일/메타데이터 확인 규칙에 따라 저장 시작 알림을 성공으로 기록하지 않고 실제 실패와 남은 조건을 구분했다.
