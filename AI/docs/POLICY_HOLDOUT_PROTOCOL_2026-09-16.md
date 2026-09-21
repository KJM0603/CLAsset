# 정책 평가셋 봉인 절차 (2026-09-16)

상태: **Phase 0 실행 절차**
목적: 개발자가 정답을 본 뒤 필터를 맞추는 자기충족 실험을 막는다.

## 1. 역할 분리

- 정책 개발자는 tuning set만 본다.
- 별도 검토자는 private holdout을 만들고 원문을 보관한다.
- 저장소에는 private holdout이 아니라 commitment JSON만 올린다.
- 정책·정규화·임계값을 동결한 뒤 holdout을 단 한 번 평가한다.
- 실패한 holdout에 맞춰 단어를 추가하지 않는다. 새 설계는 새 정책 버전과 새 holdout으로 평가한다.

## 2. private JSONL 형식

각 줄은 다음 필드를 가진 JSON 객체다.

| 필드 | 규칙 |
| --- | --- |
| `schemaVersion` | `policy-goldset-case.v1` |
| `caseId` | 파일 안에서 유일 |
| `observationDate` | `YYYY-MM-DD` |
| `observationCutoffAt` | 시간대가 포함된 ISO-8601 |
| `era` | 연도 또는 시대 구분 문자열 |
| `category` | taxonomy category ID |
| `title`, `url` | 평가 대상 기사 |
| `label` | `MUST_KEEP`, `FILTER_NEGATIVE`, `AI_NEGATIVE`, `MAY_KEEP` 중 하나 |
| `expectedBigQuery` | boolean |
| `expectedSparkCandidate` | boolean |
| `expectedAiDecision` | 기대 AI 판정 문자열 |
| `evidence[]` | `url`, `publishedAt` 포함. `publishedAt`은 반드시 관측 cutoff 이하 |
| `reviewers`, `reviewedAt` | 서로 다른 검토자 2명 이상의 배열과 시간대 포함 검토 시각 |

현재 계획의 최소 holdout은 2017·2026을 포함한 20건이다. 최근 지배구조만 넣지 않고 과거 coverage, 명백한 음성 사례, AI에서만 제거할 사례를 함께 넣는다.

## 3. 봉인

private 파일은 저장소 밖에 두고 `AI/spark-pipeline`에서 실행한다.

```powershell
.\.venv\Scripts\python.exe -m tools.seal_policy_holdout seal `
  --input D:\private\holdout.private.v1.jsonl `
  --output ..\docs\evidence\policy-holdout-v1.commitment.json
```

도구는 서로 다른 검토자 2명 이상과 20건 이상을 포함한 전체 사례를 검증한 뒤 다음 정보만 쓴다.

- SHA-256
- byte length
- case count
- 해시 알고리즘과 commitment schema version

제목, URL, label, category별 건수는 commitment에 들어가지 않는다. `holdout.private*.jsonl`은 `.gitignore`로 차단한다.

## 4. 공개 전 검증

정책과 §5.1 임계값이 동결되면, 원문 보관자가 아래 명령으로 파일이 바뀌지 않았음을 먼저 확인한다.

```powershell
.\.venv\Scripts\python.exe -m tools.seal_policy_holdout verify `
  --input D:\private\holdout.private.v1.jsonl `
  --commitment ..\docs\evidence\policy-holdout-v1.commitment.json
```

`verified: true`가 아니거나 hash·크기·사례 수가 하나라도 다르면 평가를 중단한다.

## 5. 통과와 실패

holdout은 recall만 보는 시험이 아니다. 다음을 동시에 적용한다.

1. `MUST_KEEP` 통과율 100%.
2. `FILTER_NEGATIVE` 통과율 25% 이하.
3. BigQuery 상세 잔존량이 현재 baseline의 2배 이하.
4. Spark candidate 수가 현재 baseline의 2배 이하.

하나라도 실패하면 `DESIGN_REVIEW_REQUIRED`다. 같은 holdout을 다시 시험하는 방식으로 수정하지 않는다.

## 6. 현재 구현 범위

- DRAFT taxonomy·lexicon 로더와 digest: `classet_spark/policy_registry.py`
- private holdout 검증·봉인: `classet_spark/policy_holdout.py`
- 봉인 CLI: `tools/seal_policy_holdout.py`
- 결합 게이트 계산: `classet_spark/policy_gate.py`

아직 하지 않은 것:

- DRAFT registry를 운영 BigQuery·Spark 필터에 연결
- 실제 tuning set과 private holdout 작성
- 실제 하루 전량 `SparkPass \\ BigQueryPass = 0` 측정
- GMS 호출

따라서 이 문서와 도구의 존재만으로 Phase 0이나 1이 통과한 것은 아니다.
