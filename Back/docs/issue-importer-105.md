# S15P21A607-105 · 경제 이슈 반입기와 V6·V7

API v8 9.5(이슈 데이터 반입·활성화 계약), `AI/docs/HANDOFF_CONTRACT.md`, `AI/docs/ISSUE_ERD_MINIMUM_REQUIREMENTS.md`를 구현했다.
데이터 서버가 만든 버전형 묶음을 서비스 DB에 넣고 활성 버전을 관리한다. 7.5 구간 매칭과 9.3 상세 조회 API도 같은 버전 고정 계약으로 연결했다.

## 1. 테이블 (V6__economic_issue.sql)

| 테이블 | 역할 | 핵심 제약 |
| --- | --- | --- |
| `issue_dataset_version` | 반입된 버전, 상태(IMPORTED/ACTIVE/SUPERSEDED), coverage, 해시, manifest 원문 JSONB | `(dataset_kind, dataset_version)` UNIQUE, 종류별 ACTIVE 1개(부분 유니크 인덱스) |
| `economic_issue` | 버전별 이슈. 사건 기간·score·게시 상태·추출기 버전은 컬럼, 배열 7개(`confirmed_facts`·`sources`·`macro_variables`·`affected_industries`·`related_assets`·`possible_impact_paths`·`uncertainties`)는 각각 JSONB 컬럼 | PK `(dataset_version_id, issue_id)`, 날짜·score CHECK, 버전+기간 인덱스 |
| `issue_import_attempt` | 반입·활성화 명령 시도 감사. 본 작업과 별도 트랜잭션 | manifest 파싱 전 실패는 버전 NULL. 상태 IMPORTED/NOOP/ACTIVATED/FAILED |

출처는 API v8 9.5대로 별도 테이블 없이 같은 이슈 행의 `sources` JSONB 배열에 보존한다(반입 검증·감사용, API·화면 비노출). `confirmed_facts`의 `sourceIds`는 그 배열 안에서 검증한다.
`result` 테이블 구조는 바꾸지 않았다. V4의 `result.issue_data_version`(문자열)이 `issue_dataset_version.dataset_version`을 가리키며, 길이만 V7(`V7__result_issue_version_length.sql`)에서 100→160자로 넓혀 전달 스키마 `datasetVersion` 패턴(최대 160자)과 맞췄다. `economic_issue.score`는 자릿수 제한 없는 `NUMERIC`으로 전달값을 그대로 보존한다(반올림하면 정렬 동률 판정이 바뀔 수 있음).

자산군은 반입 시 전달 표기 `EQUITY`를 API 표기 `STOCK`으로 바꿔 저장한다. 입력에 `STOCK`이 오면 스키마 위반으로 거절한다.

## 2. 실행

일반 API 서버와 같은 JAR을 `issue-import` 프로필로 한 번 실행한다. 웹 서버·보안 필터 체인 없이 러너만 돌고 종료한다.
성공 exit 0, 실패 exit 1. 실패 원인은 로그와 `issue_import_attempt.outcome_code`에 남는다.

```bash
# 반입 (적재만, 활성화 안 함)
java -jar app.jar --spring.profiles.active=prod,issue-import --issue-import.path=/data/issues/issues-2026.09.17-1

# 활성화 (별도 명령)
java -jar app.jar --spring.profiles.active=prod,issue-import --issue-import.activate-version=issues-2026.09.17-1

# 반입 직후 활성화까지 한 번에
java -jar app.jar --spring.profiles.active=prod,issue-import --issue-import.path=/data/issues/issues-2026.09.17-1 --issue-import.activate-after-import=true
```

| 옵션 | 기본 | 뜻 |
| --- | --- | --- |
| `issue-import.path` | 없음 | 묶음 디렉터리. `manifest.json`·`manifest.sha256`·`issues.json` 정확히 세 파일 |
| `issue-import.allow-synthetic` | `false` | `manifest.synthetic=true`(테스트 픽스처) 허용. 운영에서는 켜지 않는다 |
| `issue-import.activate-after-import` | `false` | 반입 성공 직후 그 버전을 활성화 |
| `issue-import.activate-version` | 없음 | 기존 반입 버전을 활성화 |

로컬에서 레포 픽스처로 확인할 때는 `local,issue-import` 프로필과 `--issue-import.allow-synthetic=true`를 쓴다.
Windows 체크아웃은 픽스처가 CRLF로 바뀌어 체크섬이 어긋날 수 있다. `.gitattributes`에 LF 고정을 넣었으니 `git add --renormalize AI/fixtures/handoff` 후 다시 체크아웃하거나, 테스트처럼 LF로 복사해 쓴다.

컨테이너 환경에서의 실행 절차(묶음 전달 위치, 실행 계정)는 인프라 반입 게이트(01 §7)와 함께 정한다.

## 3. 검증 순서와 결과 코드

`HandoffBundleValidator`가 순서대로 검사하고 첫 위반에서 멈춘다. 모든 검증을 통과한 뒤에만 DB 트랜잭션을 연다. issues.json은 `USE_BIG_DECIMAL_FOR_FLOATS`로 파싱해 `score`가 double을 거치지 않는다.

| 순서 | 검사 | 실패 코드 |
| --- | --- | --- |
| 1 | 디렉터리에 정확히 세 파일 | `BUNDLE_LAYOUT_INVALID` |
| 2 | `manifest.sha256` = SHA-256(`manifest.json`) | `MANIFEST_CHECKSUM_MISMATCH` |
| 3 | manifest JSON Schema v2 | `MANIFEST_SCHEMA_INVALID` |
| 4 | `synthetic`과 `coverage.discoveryMethod=SYNTHETIC_FIXTURE` 분류가 불일치하거나, 픽스처인데 허용 옵션 없음 | `SYNTHETIC_REJECTED` |
| 5 | `manifest.files[0]` 크기·해시 = `issues.json` | `ISSUES_CHECKSUM_MISMATCH` |
| 6 | issues JSON Schema v2 (enum·format·자산 코드 `EQUITY/BOND/GOLD/CASH` 포함) | `ISSUES_SCHEMA_INVALID` |
| 7 | `datasetVersion` = `issueDataVersion`, `generatedAt` 일치(같은 순간이면 Z·+09:00 등 표기 차이 허용), `rowCount` = 건수, `sourceReferences`가 중복 없이 이슈 출처와 ID·publisher·url·publishedAt·sourceType까지 일치 | `VERSION_MISMATCH` / `GENERATED_AT_MISMATCH` / `ROW_COUNT_MISMATCH` / `SOURCE_REFERENCE_MISMATCH` |
| 8 | `coverage.complete=true`이면 `discoveryMethod=GDELT`, coverage 순서, 모든 사건 기간이 coverage 안 | `COVERAGE_INVALID` / `EVENT_OUTSIDE_COVERAGE` |
| 9 | issueId 중복, 이슈 안 sourceId 중복, fact→source 참조 | `DUPLICATE_ISSUE_ID` / `FACT_SOURCE_REFERENCE_INVALID` |

적재 단계:

| 상황 | 결과 |
| --- | --- |
| 새 버전 | `IMPORTED` 상태로 저장. 시도 기록 `IMPORTED` |
| 같은 버전·같은 두 해시 | DB 변경 없음. 시도 기록 `NOOP`, exit 0. 동시 반입으로 유니크 제약에 걸려도 같은 판정 |
| 같은 버전·다른 해시 | `IMMUTABLE_VERSION_CONFLICT`. 새 내용은 새 버전으로 발행해야 한다 |
| 활성화 대상이 없음 | `VERSION_NOT_FOUND`. 활성화 결과도 `ACTIVATED`/`ALREADY_ACTIVE`/실패 코드로 기록 |

JSON Schema는 `Back/src/main/resources/handoff/`의 사본으로 검증한다. 원본은 `AI/data-pipeline/classet_data/`이며 `HandoffSchemaSyncTest`가 두 파일이 같은지 지킨다. 원본이 바뀌면 사본을 갱신하고 이 테스트를 다시 통과시킨다.

## 4. 활성화 규칙

데이터셋 종류 단위 PostgreSQL advisory transaction lock(`pg_advisory_xact_lock(hashtext('issue-activation:ECONOMIC_ISSUES'))`)으로 활성 전환을 직렬화한다. 기존 ACTIVE가 없는 최초 활성화도 같은 잠금을 잡는다. 잠금을 얻은 뒤 한 트랜잭션에서 기존 ACTIVE를 SUPERSEDED로 바꾸고 대상을 ACTIVE로 올린다. 실패하면 둘 다 롤백돼 기존 활성이 남는다. 부분 유니크 인덱스는 잠금이 우회됐을 때의 최종 방어선이다.
이전 버전의 행은 삭제하지 않는다. 과거 Result가 `issue_data_version`으로 그 버전을 고정하고 있기 때문이다.
이미 활성인 버전을 다시 활성화하면 변경 없이 성공한다(`ALREADY_ACTIVE`). SUPERSEDED 버전도 다시 활성화할 수 있어 잘못된 활성화를 이전 버전으로 되돌릴 수 있다. `activate-after-import`와 `activate-version`을 함께 주면 시작 시 거절한다.

## 5. 다른 담당자에게

- **6.2 실행 서비스(유선경, 78)**: Result 생성 시 `IssueDatasetVersionRepository.findActiveEconomicIssues()`로 활성 버전을 읽어 원본과 비교 자식 Result 모두에 같은 `issue_data_version`을 넣는다(요구사항 문서 규칙 1). 활성 버전이 없으면 NULL로 두면 7.5 최초 조회 때 고정한다. 이렇게 하면 가족(원본+비교) 버전 불일치가 정상 경로에서 생기지 않는다.
- **7.5·9.3 조회**: `EconomicIssueRepository.findPublishedOverlapping(versionId, start, end)`가 구간 후보를 주고, 정렬·3건 제한은 엔진 `IssueMatcher`가 한다. `ResultIssueService`는 가족 Result의 버전을 한 번만 고정하고 `COVERED/PARTIAL/OUT_OF_RANGE`를 구분한다. `sources`·`sourceIds`는 응답에 넣지 않고 `confirmed_facts`는 `text`만 돌려준다.
- **인프라(서현식)**: 묶음 전달 위치와 컨테이너 실행 절차. `prod,issue-import` 프로필은 DB 접속값만 있으면 되고 포트를 열지 않는다(JWT 환경변수는 프로필 대체값으로 대신하므로 불필요).
- **AI/데이터(이정훈)**: 실데이터 묶음은 `synthetic=false`여야 하고, `sourceReferences`는 이슈 출처 집합과 정확히 같아야 한다(7번 검사). 다르면 `SOURCE_REFERENCE_MISMATCH`로 거절된다.

## 6. 테스트

- `HandoffSchemaSyncTest`: 스키마 사본 = AI 원본
- `IssueImportIntegrationTest`(Testcontainers): 정상 반입·STOCK 변환·배열 컬럼 보존, NOOP·충돌, 실패 10종 전체 롤백과 감사 기록, 활성화 전환·단일성·DB 방어선·SUPERSEDED 되돌리기·활성화 감사, 동시 활성화 직렬화, score 정밀도(double 초과 자릿수) 보존, 구간 겹침 조회
- `IssueImportCommandTest`: `prod,issue-import` 프로필로 JWT 환경변수 없이 웹 없이 기동해 픽스처 반입·활성화, 보안 필터 체인 미생성 확인
- `ClassetApplicationTest`: 테이블 18개
