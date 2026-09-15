# 반복 수집 실행기

`classet_data.incremental.tick`는 스케줄러가 한 번 호출할 수 있는 실행 함수입니다. OS 작업이나 예약 자동화를 생성하지 않습니다.

```python
from pathlib import Path
from classet_data.incremental import tick
result = tick(
    Path("output/incremental/september-2025"),
    start="2025-09-01", end="2025-09-30",
    news_start="2025-08-31T15:00:00Z", news_end="2025-09-30T15:00:00Z",
    batch_days=1, max_jobs=1, article_limit=5, extract=True,
)
```

금융 날짜는 한국 날짜이며 양끝을 포함합니다. 뉴스 시간은 반드시 시간대를 명시하고 UTC 15분 경계에 맞춥니다. 뉴스 종료 시각은 포함하지 않습니다. 예시 뉴스 범위는 한국 시간 9월 한 달입니다. 과거 범위를 명시적으로 고정하며 latest 조회로 과거 누락을 덮지 않습니다.

같은 인자로 재호출하면 금융 날짜와 뉴스 시각의 독립 체크포인트부터 이어집니다. 체크포인트는 원자적으로 교체하며 실패한 쪽의 위치는 진행하지 않습니다. 금융은 모든 날짜별 5개 KRX 응답과 ECOS 응답, 전송 오류 유무로 판정합니다. 가격 품질 및 productionReady=False와 전송 실패는 별개입니다. 완료도 COMPLETE_PREVIEW이며 검증된 금융 버전을 만들지 않습니다.

extract=False는 원본 수집 성공을 기록해도 EXTRACTION_PENDING으로 남깁니다. 같은 설정으로 extract=True를 호출해야 해당 뉴스 시각 처리를 재개합니다. 게시 0건과 추출하지 않은 상태를 구별합니다. 기사 다운로드/모델 실패가 있으면 같은 시각을 재시도합니다. 반복 실패는 자동으로 건너뛰지 않으므로 원인 수정이나 별도의 명시적 제외 정책이 필요합니다.

기존 pipeline.run은 금융과 뉴스를 함께 호출합니다. 한쪽이 완료되면 완료된 마지막 범위를 다시 호출하고 기존 원본 캐시를 활용합니다. 프로세스가 결과 저장 직전에 종료되면 동일 작업이 다시 실행될 수 있는 at-least-once 방식입니다. 결과 runId는 달라질 수 있지만 원본 캐시와 기존 뉴스 식별자를 재사용합니다. 거래일 없는 날도 응답 수집 성공과 거래일 검증을 구분합니다.

incremental.lock이 있으면 두 번째 작업은 실행하지 않습니다. 비정상 종료의 잠금은 자동 삭제하지 않습니다. 기록된 PID가 더 이상 실행 중이 아닌 것을 운영자가 확인한 후 해당 잠금만 제거해야 합니다. 설정 범위 변경은 기존 체크포인트를 덮지 않도록 거부하므로, 다음 고정 기간은 다른 출력 폴더를 사용합니다.

한 번에 최대 96개 작업, 금융 배치 최대 31일입니다. 기본은 한 작업입니다. 기사 후보는 아카이브당 article_limit개만 처리하므로 모든 시각 처리가 끝나도 전체 기사 수집을 뜻하지 않습니다. completeHistoricalCoverage는 항상 false입니다. 예약 실행 자체가 네트워크 제한, 인증 오류, 모델 검증 오류를 해결하지는 않습니다.

검증: `python -m unittest discover -s tests -p test_incremental.py` (실제 네트워크 호출 없이 주입 실행기로 재개·실패·잠금·추출 대기·중복 실행을 검사).

## 실제 명령행 실행

저장소 루트에서 PowerShell로 실행합니다. 다음은 최대낙폭 2025-09-25~26의 한국 날짜 전체를 포함하는 정확한 범위입니다.

```powershell
& AI/.venv/Scripts/python.exe -m classet_data.incremental --root AI/output/incremental/mdd-20250925-26 --start 2025-09-25 --end 2025-09-26 --news-start 2025-09-24T15:00:00Z --news-end 2025-09-26T15:00:00Z --max-jobs 2 --article-limit 3 --dry-run
```

`--dry-run`을 제거하면 실제 수집합니다. 같은 명령을 반복하면 체크포인트부터 이어집니다. `--collect-only`는 추출을 보류하므로 이후 이 옵션 없이 다시 실행해야 뉴스 시각이 진행됩니다. `--dry-run`은 기존 체크포인트와 잠금 여부를 읽지만 디렉터리 생성, 원본 수집, 모델 호출을 하지 않습니다. 인자가 잘못되면 종료 코드 2, 재시도 필요 상태는 1, 정상/대기/계획은 0입니다.

이 범위는 192개 15분 아카이브입니다. max-jobs 2는 한 번에 최대 2개 아카이브, article-limit 3은 아카이브당 최대 3개 후보입니다. 따라서 한 호출의 모델 처리 대상은 최대 6개 후보이며, 전부 새 입력일 때 후보당 최초 추출·최대 한 번의 재추출·사실 의미 검수·제목 번역·제목 의미 검수의 최대 5회 모델 호출이 발생하므로 한 호출의 상한은 30회입니다. 성공한 캐시가 있으면 그보다 적을 수 있습니다. 전체 192개 아카이브를 처리해도 후보 제한 때문에 뉴스 전체 확보를 의미하지 않습니다. `plan_for_interval("2025-09-25", "2025-09-26")` 도 같은 금융 날짜와 정확한 UTC 범위를 만듭니다.

금융 수집기는 주말을 건너뛰지 않고 요청 날짜마다 5개 KRX 데이터셋을 호출합니다. 체크포인트도 정확히 그 응답 영수증을 요구합니다. 휴장일의 빈 응답은 전송 성공일 수 있으나 거래일/가격 품질 검증 완료와는 다릅니다.

뉴스 범위가 먼저 완료되면 후속 금융 작업의 extract를 false로 강제해 추가 GMS 호출을 방지합니다. 완료 아카이브의 원본 캐시 읽기는 남습니다. MODEL_CONTRACT_INVALID, SEMANTIC_REVIEW_FAILED, KOREAN_TITLE_REQUIRED, TITLE_REVIEW_FAILED는 원본 결과를 검토 대상으로 남기는 종결 판정입니다. 해당 후보 때문에 같은 아카이브를 무한 재시도하지 않고 terminalReviewCount를 기록합니다. 다운로드·네트워크·GMS 오류는 재시도하며 실패한 뉴스 체크포인트를 유지합니다. 프롬프트 수정 후 검토 대상을 다시 처리하려면 별도 출력 범위를 생성하거나 명시적으로 재평가해야 합니다.

예약 전에는 위 명령의 실제 한 번 실행 성공, 가상환경 및 KRX/ECOS/GMS 설정, 네트워크 접근, 출력 폴더 쓰기 권한, 충분한 실행 간격과 비용 한도를 확인해야 합니다. OS 예약은 이 모듈에서 생성하지 않습니다. 호출 시점이 달라도 고정된 과거 날짜를 처리하므로 자동으로 오늘 날짜로 바뀌지 않습니다.

발행 시각 검증 불가(PUBLICATION_TIMESTAMP_UNVERIFIED), 기사 본문 없음(ARTICLE_BODY_UNAVAILABLE)은 원천 품질 누락으로 격리합니다. 체크포인트 sourceGaps에 아카이브 UTC 시각·sourceId·오류 코드를 중복 없이 보존하고 sourceGapCount를 제공합니다. 일시적 네트워크 실패처럼 무한 재시도하지 않습니다. 해당 누락이 있으면 모든 시각 처리 종료 상태는 COMPLETE_WITH_GAPS이며 completeHistoricalCoverage는 여전히 false입니다. 게시 성공으로 바꾸거나 시각을 추정하지 않습니다.

## GMS 비용 한도와 캐시 공유 (`classet_data.news collect`)

`python -m classet_data.news collect --candidates ... --analysis-mode CATALOG --output ... --version ...`에 다음 옵션을 붙일 수 있습니다.

- `--max-gms-calls N`, `--max-prompt-tokens N`, `--max-completion-tokens N`, `--max-credits X`: 하나라도 주면 호출 전 `GmsBudget` 가드가 동작합니다. GMS API는 청구 크레딧을 돌려주지 않으므로 크레딧은 토큰 추정치(prompt 0.004, completion 0.01875 크레딧/토큰, 캐시된 prompt도 정가)입니다.
- 가드는 매 호출 직전에 최악값(prompt 문자수/2 토큰 + `--completion-cap` 토큰, 기본 1500)을 예약하고 한도를 넘으면 요청 없이 `GMS_BUDGET_EXCEEDED`로 그 후보에서 멈춥니다. 응답 후 실제 `usage`로 정산하며, 예외·타임아웃은 청구될 수 있으므로 최악값을 그대로 지출로 남깁니다. 남은 스토리는 원문을 받지 않고 같은 코드로 기록하고 상태는 `BUDGET_STOPPED`, 이미 완료된 초안은 그대로 마무리합니다.
- `--completion-cap N`: 요청당 `max_completion_tokens`. 한도(`--max-*`)를 주면 기본 1500이 예약·요청에 쓰이고, 한도도 이 값도 주지 않으면 요청에 상한을 넣지 않아 기존 동작과 같습니다.
- `--gms-cache-dir DIR`: predictions/repairs/reviews/translations/title-reviews 캐시를 출력 디렉터리 대신 DIR에 두어 다른 `--version`/출력에서도 성공한 호출을 재사용합니다. diagnostics는 출력 디렉터리에 남습니다.
- 매 실행은 `output/gms-usage-ledger.json`(한도 스냅숏 + 호출별 prompt/completion/cached 토큰·추정 크레딧·cacheHit)을 기록하며, 결과 JSON의 `gmsCalls`/`gmsBudget`에도 같은 내용이 있습니다. 한도는 실제 청구 보증이 아니라 상한 추정입니다.
