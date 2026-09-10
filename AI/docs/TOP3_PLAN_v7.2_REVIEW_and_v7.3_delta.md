# v7.2 검토와 v7.3 델타

> **반영 완료:** 최종 실행 기준은 `BACKTEST_INTERVAL_NEWS_TOP3_FINAL_PLAN.md`다. 이 문서는 설계 변천 기록으로만 보관한다.

검토 2026-09-09. v7.2의 R1~R10은 전부 타당하며 채택한다. 아래 네 항목만 덧씌운다.

---

## D1. 시장 반응 계산도 Spring으로 — `marketReactionEvidence`를 저장하지 않는다

v7.2 R1은 AI가 `marketReactionEvidence.observations`(d1·d3·d5 누적수익률, `financialDataVersion` 포함)를 오프라인으로 저장하고 Spring이 구간에 맞춰 `marketTimeAlignment`를 계산하도록 했다. 방향은 맞지만 한 단계 더 가야 한다.

문제는 **버전 결합**이다. 이슈 묶음이 특정 `financialDataVersion`의 수익률을 품으면 `issueDataVersion`이 `financialDataVersion`에 종속된다. 금융 데이터가 재발행되면(백엔드 CD91→콜금리 교체가 바로 그 경우) 모든 이슈 묶음의 evidence가 낡은 값이 되고, Result가 고정한 두 버전이 어긋날 때 랭커가 어느 쪽을 믿을지 규칙이 필요해진다.

그런데 Spring은 이미 가격을 갖고 있다. 엔진이 `PriceProvider`·`TradingCalendar` SPI로 KODEX 200·KTB·금·현금 일별 시계열을 읽어 백테스트를 계산한다. 사건일 이후 1·3·5거래일 KODEX 200 누적수익률은 그 SPI로 조회 한 번이면 나오고, 구간당 이슈가 최대 수십 건이라 비용이 없다.

**v7.3:** AI는 시장 데이터를 **전혀** 카탈로그에 넣지 않는다. 이슈 고유 evidence는 `issueImportance`, `koreaConnection`/`transmissionStrength`, `sourceReliability`, `kstEventTime`, `firstTradableDate`, `relatedAssets` 여섯 개다. `IssueRanker`가 `PriceProvider`로 사건 후 반응을 계산해 `marketTimeAlignment`·`directionConsistency`를 만든다. 결과: `issueDataVersion`과 `financialDataVersion`이 독립이고, Result는 둘을 따로 고정하며, 금융 재발행이 이슈 묶음을 무효화하지 않는다.

R5의 `market_context.v1` 계약은 **폐기하지 않되 용도를 바꾼다**: 제품 경로가 아니라 Phase 1의 Python 참조 랭커·골드셋 평가용 export다. 따라서 CD91/콜금리 불일치는 평가 자료의 주석 사항이 되고 제품 의존성에서 빠진다. 다만 Python 참조와 Java의 diff 0건 조건은 유지되므로, export 파일의 수익률과 `PriceProvider`가 같은 값을 내야 한다 — 이 동일성 검사를 Phase 0 계약 승인 항목에 넣는다.

## D2. `issue_identity_registry`의 위치·소유·백업

R3의 registry는 AI 측에 생기는 **첫 영속 상태**다. 지금까지 AI 산출물은 전부 입력에서 재생성 가능했는데 registry는 그렇지 않다(ID 발급 이력은 재생성이 안 된다).

**v7.3:** registry는 Job3의 단일 작성자 파일(SQLite 또는 JSON lines)로 두고, v5 §4 복구 등급 **A(반드시 별도 복사)**에 넣는다. release bundle에 registry 스냅샷과 체크섬을 포함하고, 이슈 묶음 manifest에 `identityRegistryVersion`을 기록한다. 병렬 실행 금지(잠금 파일), 재실행은 registry를 읽기만 하고 신규 ID만 추가한다.

## D3. API v6 → v6.1 변경 목록

v7.2 §5·§4는 API 계약을 바꾸는데 목록이 없다. 7.5·9.3에 다음이 추가된다.

| 절 | 변경 |
| --- | --- |
| 7.5 `dataStatus` | `PARTIAL_COVERAGE` 값 추가 |
| 7.5 `coverage` | `startDate`, `endDate` 추가 (카탈로그 범위). 구간별 판단은 프론트가 구간 날짜와 비교 |
| 7.5 `matchMode` | `DATE_OVERLAP` 외 `ATTRIBUTION` 추가. 응답에 `rankingPolicyVersion` |
| 7.5 `issues[]` | `attributionScore`, `attributionMode`(구간 레벨), `evidenceSignals[]`, `originWindow`(`PRE_INTERVAL_TRIGGER`/`WITHIN_INTERVAL`) — **온라인 산출, 전달 파일에는 없음** |
| 9.3 상세 | `koreaConnection`, `firstTradableDate`, `kstEventTime`, `verification.mode`(`MODEL_REVIEWED`/`RULE_ONLY`) |
| 9.5 반입 | `classet-handoff.v2` 수용, v1은 명시 거절 또는 읽기 전용 |
| 1.7 | `versions.rankingPolicyVersion` 추가, Result 생성 시 고정 |

ERD 권고에도 `economic_issue`에 `korea_connection`, `first_tradable_date`, `kst_event_time`, `verification_mode` 컬럼이 추가되고, `issue_dataset_version.producer_policy`에 `identityRegistryVersion`이 들어간다.

## D4. 발표 후 일정의 성격

v7.2 §6 발표 후 Phase 0~4는 약 6주다. 프로젝트가 9/22 발표로 종료된다면 이것은 실행 일정이 아니라 **후속 로드맵**이고, 발표 자료에서도 "다음 단계"로 표기해야 한다. 프로젝트가 계속된다면 그대로 일정이다. 어느 쪽인지 문서 머리에 한 줄로 적는다. 지금 문서는 둘을 구분하지 않아 심사자가 "완료 예정"으로 읽을 수 있다.

---

## 유지

v7.2 §9 "바로 실행할 작업" 일곱 개는 그대로다. 오늘 할 일은 `TAX_` 제거·unescape·URL 정규화·diff·재실행이고, 랭커·registry·API 변경은 그 뒤다.
