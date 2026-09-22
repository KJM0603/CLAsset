# 경제 이슈 파일 전달 계약 v2

이 문서는 AI 데이터 파이프라인이 Spring 서비스에 전달하는 경제 이슈 파일 묶음의 내부 계약이다. Frontend API 자체나 백엔드의 전체 ERD·Flyway 번호를 정하지 않는다.

## 1. 전달 단위

`<issueDataVersion>/` 아래 정확히 세 파일을 전달한다.

| 파일 | 역할 |
| --- | --- |
| `manifest.json` | 버전, 생성시각, coverage, 파일 체크섬, 생산 정책, 공개 출처 목록 |
| `manifest.sha256` | `manifest.json` 원본 바이트의 SHA-256 |
| `issues.json` | 근거 연결을 보존한 공개 경제 이슈 payload |

문자 인코딩은 UTF-8, 날짜는 `YYYY-MM-DD`, 시각은 시간대를 포함한 ISO 8601이다. 실제 형식의 정본은 다음 JSON Schema다.

- `AI/data-pipeline/classet_data/manifest-schema-v2.json`
- `AI/data-pipeline/classet_data/issue-payload-schema-v2.json`

`manifest.schemaVersion`은 `classet-handoff.v2`, `issues.schemaVersion`은 `classet-issue-payload.v2`다. 현재 dataset kind는 `ECONOMIC_ISSUES`만 허용한다.

## 2. 이슈 payload v2

각 이슈는 다음 정보를 전달한다.

```json
{
  "issueId": 1,
  "title": "한국어 이슈 제목",
  "eventType": "MONETARY_POLICY",
  "eventStartDate": "2025-09-01",
  "eventEndDate": "2025-09-01",
  "eventScope": "DAILY",
  "score": 0.94,
  "confirmedFacts": [
    {
      "text": "출처로 검증된 한국어 사실 문장",
      "sourceIds": ["SRC-001"]
    }
  ],
  "sources": [
    {
      "sourceId": "SRC-001",
      "publisher": "example.com",
      "title": "원문 제목",
      "url": "https://example.com/article",
      "publishedAt": "2025-09-01T00:00:00Z",
      "sourceType": "PRESS"
    }
  ],
  "macroVariables": ["INTEREST_RATE"],
  "affectedIndustries": [],
  "relatedAssets": ["EQUITY", "BOND"],
  "possibleImpactPaths": [
    {
      "text": "금리 변화는 할인율을 통해 자산 가격에 영향을 줄 수 있습니다.",
      "relatedAssets": ["EQUITY", "BOND"]
    }
  ],
  "uncertainties": [],
  "verification": {
    "extractorVersion": "v2.8-pipeline.2",
    "semanticReviewPassed": true,
    "method": "AUTOMATED_EVIDENCE_CHECK",
    "publicationStatus": "PUBLISHED"
  }
}
```

### 필수 의미

- `eventType`, `eventScope`는 생산 단계에서 확정한다. 수신 측이 날짜나 제목으로 추론하지 않는다.
- `score`는 0~1이며 구간 매칭에서 겹침 일수가 같을 때 정렬에 사용한다. API에는 노출하지 않는다.
- `confirmedFacts[].sourceIds`는 같은 이슈의 `sources[].sourceId`만 참조한다.
- 기사 본문, 증거 인용문, 모델 원문, 로컬 경로는 전달하지 않는다.
- `macroVariables`는 API v6의 확장된 공식 코드 목록을 그대로 사용한다. `RISK_APPETITE`와 `RISK_OFF`, `FINANCIAL_STABILITY`와 `CREDIT_RISK`처럼 비슷해 보이지만 의미가 다른 코드를 임의로 치환하지 않는다.
- 전달 자산군은 `EQUITY/BOND/GOLD/CASH`다. Spring이 API 응답을 만들 때 `EQUITY`를 `STOCK`으로 변환한다.
- `semanticReviewPassed`가 true이고 `publicationStatus`가 `PUBLISHED`인 이슈만 전달한다.
- `ranking`(선택)은 사건 규모다. `publisherCount`·`articleCount`·`burstEvidence`를 Spark 후보의 `selection.features`에서 그대로 옮긴다. `score`는 추출 신뢰도라 규모를 대신할 수 없다. 이 값이 없는 이슈는 Spring이 옛 정렬(겹침 일수 → 시작일 → ID)로 처리한다.
- `sources[].retrieval`(선택)은 원 출처가 사라져 웹 아카이브 사본으로 본문을 확보했다는 표시다(`method`, `archive`, `snapshotUrl`, `capturedAt`). 직접 수집과 구별되도록 보존한다.

## 3. Spring API projection 규칙

전달 파일은 근거 추적 정보를 보존하고, Spring API는 화면용 형태로 projection한다.

| 전달 payload | API v6 응답 |
| --- | --- |
| `confirmedFacts[].{text,sourceIds}` | `confirmedFacts[]`에 `text`만 반환 |
| `possibleImpactPaths[].relatedAssets[]` | 자산별 `{type,text}` 항목으로 펼침 |
| `EQUITY` | `STOCK` |
| `verification` 전체 | `extractorVersion`, `semanticReviewPassed`만 반환 |
| `sources[].sourceType` | DB 감사용으로 보존하고 응답에서는 제외 |
| `score` | 정렬에만 사용하고 응답에서는 제외 |

다중 자산 impact path는 원래 path 순서를 유지하고, 각 path 안에서는 `EQUITY, BOND, GOLD, CASH` 순으로 펼친다. 이 규칙으로 같은 버전의 API 응답이 항상 같아야 한다.

## 4. 생성·검증·재수신

저장소 루트에서 테스트 fixture를 생성·검증할 수 있다.

```powershell
AI/.venv/Scripts/python.exe -m classet_data.delivery export-issues `
  --draft AI/fixtures/handoff/draft-issues.json `
  --destination AI/fixtures/handoff/bundles `
  --start 2025-09-01 --end 2025-09-03 `
  --discovery SYNTHETIC_FIXTURE --synthetic

AI/.venv/Scripts/python.exe -m classet_data.delivery validate `
  --bundle AI/fixtures/handoff/bundles/fixture-handoff.v2 `
  --allow-fixtures
```

검증 순서는 다음과 같다.

1. 전달 디렉터리에 정확히 세 파일만 있는지 검사한다.
2. manifest checksum과 `issues.json`의 크기·checksum을 검증한다.
3. manifest와 issue payload를 각각 JSON Schema로 검증한다.
4. issue ID 중복, 사건 날짜, 출처 URL·시각, fact-source 참조를 검증한다.
5. `issueDataVersion`, `generatedAt`, row count, source references가 manifest와 일치하는지 검증한다.
6. synthetic bundle은 운영 기본 검증에서 거절한다.

동일 버전·동일 바이트는 성공한 재시도로 처리한다. 동일 버전·다른 바이트는 `IMMUTABLE_VERSION_CONFLICT`로 거절한다. staging 검증 후 같은 파일시스템에서 원자적으로 이동하며 실패한 staging 파일은 정리한다.

## 5. 버전과 coverage

- `issueDataVersion`은 형식보다 불변성이 중요하다.
- 이전 버전 파일은 과거 Result 재현을 위해 덮어쓰거나 삭제하지 않는다.
- `coverage.complete=false`는 현재 생성기가 전체 기간의 모든 뉴스를 보장하지 않는다는 뜻이다.
- 서비스는 종류당 한 버전만 활성화하고 통째로 교체한다. 따라서 새 묶음은 이전 기간을 포함한 **누적 버전**이어야 하며, 월별 `drafts.json`을 `classet_data.merge_drafts`로 합친 뒤 `export-issues`에 넣는다. 병합은 필수 월이 하나라도 빠지면 실패한다. Spring은 `coverage` 안의 구간을 `COVERED`로 응답하므로, 빠진 달은 "뉴스가 없던 달"로 잘못 읽힌다.
- 체크섬은 바이트 변경 탐지 수단이지 작성자 인증 수단이 아니다. 전달 위치 인증과 권한은 별도 인프라 정책으로 처리한다.

## 6. 백엔드에 요구하는 최소 저장 정보

백엔드가 어떤 테이블명과 migration 번호를 선택하든 다음 정보는 손실 없이 저장돼야 한다.

- dataset: kind, version, 상태, 생성시각, coverage, row count, manifest/issues checksum, producer 정보
- issue scalar: version FK, issue ID, title, event type, 시작·종료일, scope, score, 게시 상태
- issue display/evidence: confirmed facts와 source IDs, macro variables, 산업, 관련 자산, impact paths, uncertainties
- source: source ID, publisher, title, URL, publishedAt, sourceType
- verification: extractorVersion, semanticReviewPassed, method, publicationStatus
- import audit: 성공·실패, 원인 코드, 재시도 시각

Result가 사용하는 `issueDataVersion`은 생성 시 활성 버전으로 고정하고, 그때 활성 버전이 없으면 최초 이슈 조회 시 한 번만 고정한다. 한 번 고정된 값은 새 데이터셋이 활성화되어도 변경하지 않는다.

테이블명·JSONB/정규화·FK·Flyway 번호는 백엔드가 결정한다. AI팀은 위 필드와 의미, 체크섬, 불변 버전을 보장한다.
