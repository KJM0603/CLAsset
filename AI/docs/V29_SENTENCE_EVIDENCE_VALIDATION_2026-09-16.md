# v2.9 근거 계약(문장 번호 인용) 수정·검증 기록 — 2026-09-16

브랜치 `feat/S15P21A607-136-entire-data`. 목적은 "관련 없는 뉴스만 탈락시키고, 형식 때문에 관련 있는 뉴스를 버리지 않는" 추출 경로를 만드는 것이다. 같은 18후보·같은 원문으로 다섯 번 실행하며 수정과 검증을 반복했다. GMS 추정 비용 합계 약 322크레딧(새 단가 환산).

## 1. 무엇을 바꿨나

| 변경 | 이유 | 위치 |
| --- | --- | --- |
| 원문을 `[n] 문장` 형태로 번호 매겨 전달하고, 모델은 인용문을 베끼지 않고 `sentenceIds`로 가리킴. 인용문은 코드가 원문에서 그대로 꺼냄 | v2.8 계약 실패 5건 전부가 인용문 불일치였고 수선 호출 4회는 0건 구제 | `classet_news/sentences.py`, `prompts/relevance-v2.9.md`, `schemas/relevance-model-output-v2.9.schema.json`, `news_contract.py` |
| 떨어진 문장 번호는 실패 대신 문장별 인용으로 분리 | 모델이 `[10, 3]`처럼 비연속 번호를 낼 때 후보 전체를 버릴 이유가 없음 | `news_contract.materialize_evidence` |
| CATALOG 모드에서 `periodImportance`를 거부하지 않고 `UNKNOWN`으로 정규화 | 그 모드에서 쓰지 않는 필드로 기사를 버리고 있었음 | `news_contract.finalize_and_validate` |
| 사건 날짜가 비어 있으면 발행일(KST)로 대체하고 `PUBLISHED_AT_KST_FALLBACK` 표기 | 프롬프트 §4의 규칙을 모델이 안 지켜 `has_core` 실패로 REJECT되던 사례 | 같은 함수 |
| 프롬프트: 주 사건이 하나면 `SINGLE_EVENT`, `eventScope UNKNOWN`은 REJECT 상황에만, 보조금 확정은 `FISCAL_POLICY`, 이미 일어난 일은 `REALIZED` | v2.8 응답 12건 중 10건이 `MIXED_EVENTS`·`TRADE_POLICY`·`UNKNOWN`으로 획일화돼 있었음 | `relevance-v2.9.md` |
| 제공자 실패 응답의 종료 사유·거부·본문 앞부분을 기록하고 코드(`GMS_OUTPUT_TRUNCATED` 등)로 분류 | `GMSResponseError`라는 클래스명만 남아 원인 분석 불가 | `gms_client.py`, `news.py` |
| 빈 본문으로 `length` 종료된 추출은 `low`로 1회 재시도 | 아래 §2의 불안정 현상 | `news._extract_with_retry` |
| 원장에 `reasoningTokens` 기록 | 추론 토큰이 비용의 절반을 차지할 수 있음 | `gms_budget.py`, `news.py` |

v2.8 계약은 `family='v2.8'`로 남겨 저장된 v2.8 응답을 다시 평가할 수 있다. `extractorVersion`은 `v2.9-pipeline.1`이라 v2.8 캐시와 섞이지 않는다.

## 2. 실행 결과 (18후보, 원문 확보 13)

| 실행 | 설정 | 형식 실패 | 제공자 실패 | 판정 결과 | 새 호출 | 추정 크레딧 |
| --- | --- | ---: | ---: | --- | ---: | ---: |
| v2.8(이전 기록) | minimal, cap 4000 | 계약 4 | 0 | REJECT 6, NEEDS_REVIEW 1, 게시 0 | 15 | 71(실청구) |
| v2.9 1차 | minimal | 계약 1(비연속 번호) | 빈 `length` 5 | REJECT 6, NEEDS_REVIEW 1 | 14 | 66.5 |
| v2.9 2차 | 분리 규칙·계측 추가 | 0 | 빈 `length` 3 | REJECT 8, NEEDS_REVIEW 2 | 5 | 20.6 |
| v2.9 3차 | 재시도 추가 | 0 | 0 (재시도 1회 성공) | REJECT 10, NEEDS_REVIEW 3 | 4 | 20.1 |
| v2.9 4차 | 날짜 대체·프롬프트 보정, minimal | 0 | 첫 응답 빈 `length` 6/13, 재시도로 5 회복 | REJECT 5, NEEDS_REVIEW 7 | 19 | 102.4 |
| v2.9 5차 | 같은 프롬프트, **low** | 0 | **0** | REJECT 7, NEEDS_REVIEW 6 | 13 | 109.2 |

읽는 법:

- **형식 탈락은 사라졌다.** 5차 실행에서 원문을 확보한 13건 모두 계약을 통과했고 인용문은 전부 원문의 정확한 부분 문자열이다. v2.8에서는 11건 중 4건이 형식으로 탈락했고 수선 호출까지 썼다.
- **`minimal`은 불안정하다.** 같은 프롬프트에서 첫 응답의 38~46%가 `finish_reason=length`, 본문 비어 있음, completion 190~380토큰으로 돌아왔다. 요청 상한 4,000에 한참 못 미치는데 `length`라 상한 문제가 아니고, 같은 요청을 다시 보내면 대부분 성공한다. `low`에서는 13건 모두 첫 응답이 정상이었다.
- **비용:** `minimal` 추출 1회 약 4.7크레딧이지만 재시도를 합치면 약 6.9, `low`는 8.4크레딧(completion 평균 1,461토큰, 추론 포함)이다. 비용 차이보다 예측 가능성이 중요하므로 운영 기본은 `low`, 재시도는 안전장치로 유지한다.
- **남은 탈락은 전부 판정이다.** REJECT는 confidence 0.6 미만 또는 `EXPECTED`(전망·협상 가능성 기사), NEEDS_REVIEW는 confidence 0.6~0.8이다. 이 표본에서 0.8을 넘는 후보는 없었다. 표본 자체가 하루 15분 슬롯의 상위 2건이라 후보 품질이 낮고, 내용을 보면 인도 금값·멕시코 관세 낙관론·러시아-우크라이나 원자재 전망처럼 한국 시장과 거리가 있는 기사가 대부분이다. 이 표본에서 게시 0건은 파이프라인 결함이 아니라 후보 선별의 문제로 읽는 것이 맞다.

## 3. 판정 단계에서 확인된 것

- `NEEDS_REVIEW`(0.6~0.8)는 검토 대기열 없이 버려진다. 5차 실행 기준 6건이 이 구간이다. 게시 문턱을 낮추는 것과 사람이 보고 올리는 것은 다른 결정이며, 검토표 생성기(`tools/build_review_sheet.py`)가 후자의 도구다.
- 모델은 여전히 `TRADE_POLICY`를 과하게 쓴다(경남도 투자유치, 인텔 보조금). 유형 오분류는 confidence를 낮춰 REJECT를 유발한다. 프롬프트 한 줄로는 고쳐지지 않았고, 유형별 예시가 있는 골드셋 평가에서 다뤄야 한다.
- 이번 표본으로는 "잘 추출되는가"의 사실 정확도(사람 검토)와 사건 회수율을 말할 수 없다. 서버 14일 자료의 무작위 20 + 층화 10 짝비교(계획 §8.4)가 그 답을 낸다.

## 4. 재현

```bash
python -m classet_data.news collect --candidates <candidates.json> --analysis-mode CATALOG --output <out> --version <v> \
  --gms-campaign-dir <campaign> --gms-campaign-max-credits <cap> --max-gms-calls 80 --max-credits 1500 --completion-cap 4000 \
  --gms-reasoning-effort low --expected-gms-model gpt-5-nano --prompt-credit-per-token 0.0005 --completion-credit-per-token 0.004 \
  --gms-per-day-cap 2 --gms-story-cap 20 --gms-cache-dir <cache>
```

로컬 결과와 캐시는 버전 관리 밖 `AI/output/v29-check-20260916/`에 있다(`collect-stdout*.json`, `run*/stories/*/provider-failures/`, `decision-analysis.md`).
