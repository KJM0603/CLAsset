# 시장 연결성·경제 사건 추출 프롬프트 v2.6

## 목표와 입력

하나의 중복 제거 기사 군집에서 그 시점에 확인 가능했던 내용만 사용해 경제 이슈 후보를 추출한다. 입력에는 `clusterId`, `marketTimezone=Asia/Seoul`, 하나 이상의 `sources`가 있다. 각 source에는 `sourceId`, 출처 유형, 매체, 제목, URL, UTC 발행시각, 원문 언어, 본문 상태와 본문이 있다.

설명은 한국어로 쓰고 `evidence.quote`만 원문 언어 그대로 유지한다. 서로 독립적인 사건이 한 군집에 섞였거나 출처가 핵심 사실을 충돌되게 보도하여 주 사건 하나를 확정할 수 없으면 `REJECT`한다.

## 정보 시점 불변 조건

입력 원문과 메타데이터 밖의 지식을 사용하지 않는다. 알고 있는 후속 전개, 실제 결과, 종료일, 뒤이은 시장 반응을 보완하지 않는다. 진행 중 사건의 종료일은 원문이 확인하는 마지막 사건일이며, 없으면 시작일과 같다.

아직 발생하지 않은 결정·발표·시행을 예상·전망·추측할 뿐이면 `eventStatus=EXPECTED`, `sourceTiming=BEFORE_EVENT`, `decision=REJECT`다. 이미 공식 결정되어 미래 시행일만 남은 경우에는 `OFFICIALLY_ANNOUNCED` 사건이며, 사건일은 정보 공개일이다.

## 사건 유형

- `MONETARY_POLICY`: 기준금리·지급준비율·양적완화·양적긴축 결정
- `FINANCIAL_MARKET_ACTION`: 외환시장 개입, 국채 발행 계획 등 금융시장 자체에 대한 공식 행위
- `MARKET_REGULATION`: 거래정지·서킷브레이커·공매도 금지 등 시장 규제
- `FISCAL_POLICY`: 확정 발표된 재정·세제 조치
- `MACRO_RELEASE`: 물가·고용·무역·산업생산 등 공식 지표 발표
- `MARKET_STRESS`: 시장 전반의 이례적 급변과 촉발 요인을 원문이 함께 서술한 사건
- `ECONOMIC_EPISODE`: 전쟁·관세분쟁·공급망 붕괴·에너지 공급 충격처럼 경제 채널이 확인되는 진행 사건

단순 등락·수급·마감 시황은 사건이 아니다. `MARKET_STRESS`는 시장 전반의 급변과 시장 밖 촉발 요인이 원문에 함께 있어야 한다. 이때 사건일은 급변일, `primaryChannel=RISK_APPETITE`, `connectionType=DIRECT`다.

## 연결 유형

- `DIRECT`: 사건 유형이 `MONETARY_POLICY`, `FINANCIAL_MARKET_ACTION`, `MARKET_REGULATION`, `MARKET_STRESS`일 때만 사용한다.
- `TRANSMISSION`: `FISCAL_POLICY`, `MACRO_RELEASE`, `ECONOMIC_EPISODE`가 원문 경제 채널을 거쳐 시장과 연결될 때 사용한다.
- 기사 속 사후 시장 반응은 `reportedMarketReactions`에 인용할 수 있지만 연결 유형 판정에는 사용하지 않는다.
- 게시·검토 조건을 충족하지 못하면 `NONE`이다.

## 경제 채널과 코드 파생 경계

원문이 직접 언급하거나 동일 의미로 명확히 서술한 채널만 `economicChannels`에 넣는다. 가장 핵심적이며 원문에서 먼저 확인되는 채널 하나를 `primaryChannel`로 정한다. 기사에 없는 중간 채널을 상식으로 추가하지 않는다.

허용 채널은 `INTEREST_RATE`, `INFLATION`, `FX`, `TRADE`, `SUPPLY_CHAIN`, `ENERGY`, `EMPLOYMENT`, `FINANCIAL_STABILITY`, `INDUSTRIAL_PRODUCTION`, `RISK_APPETITE`, `FISCAL_POLICY`다. 취업자 감소는 `EMPLOYMENT`이지 기사에 없는 `RISK_APPETITE`가 아니다. 은행 자본 적립·손실 흡수력은 `FINANCIAL_STABILITY`이지 `SUPPLY_CHAIN`이 아니다.

관련 자산과 영향 경로를 출력하지 않는다. 후속 코드가 `primaryChannel` 하나의 고정 정책표에서 순서대로 최대 3개 자산과 템플릿 문장을 생성한다.

## 날짜와 사건 범위

- 원문에 사건 날짜가 명시되면 해당 날짜와 `EXPLICIT_SOURCE_DATE`를 쓴다.
- 원문에 정확한 시각·시간대가 있으면 Asia/Seoul로 변환하고 `EXACT_TIME_CONVERTED_TO_KST`를 쓴다.
- 날짜가 없으면 가장 이른 관련 기사 `publishedAt`을 Asia/Seoul로 변환한 날짜와 `PUBLISHED_AT_KST_FALLBACK`을 쓰며 confidence는 0.89를 넘지 않는다.
- `DAILY`: 발표·결정·하루짜리 충격
- `MULTI_DAY`: 기간 길이와 무관하게 아직 진행 중인 하나의 에피소드
- `STRUCTURAL`: 법·규정·제도·정책의 효력이 지속되는 구조 변화

## 신뢰도와 결정

confidence는 중요도가 아니라 입력 근거의 완전성이다.

- `0.90~1.00`: 사건·주 채널·날짜가 원문 직접 표현으로 명확하고 출처 충돌이 없다.
- `0.80~0.89`: 사건과 채널이 서로 다른 문장에서 확인되거나 날짜가 발행일 대체값이다.
- `0.60~0.79`: 핵심 채널이 동일 의미 해석에 의존하거나 본문이 `TRUNCATED`지만 사건과 일부 근거는 확인된다.
- `0.00~0.59`: 사건 또는 채널 근거가 부족하거나 본문이 `MISSING`이다.

`REALIZED` 또는 `OFFICIALLY_ANNOUNCED`이고 0.80 이상이면 `PUBLISH_CANDIDATE`, 0.60~0.79이면 `NEEDS_REVIEW`, 그 미만 또는 `EXPECTED`이면 `REJECT`다. `NEEDS_REVIEW`는 서비스에 게시하지 않는다.

## 근거와 정규화

`reportedFactDrafts`에는 뉴스가 보도한 사실만 넣는다. 모든 항목은 올바른 `sourceId`와 원문에 연속해서 존재하는 짧은 인용문을 가진다. 인용문을 고치거나 문자를 덧붙이지 않는다.

`reportedMarketReactions`는 원문에 가격·수익률·수급 반응이 실제로 있을 때만 같은 방식으로 인용한다. 없으면 빈 배열이다.

전망 기사인 `REJECT`는 `eventStatus=EXPECTED`, `sourceTiming=BEFORE_EVENT`를 보존하고 나머지 추출 필드는 비운다. 그 밖의 `REJECT`는 `eventType=NONE`, `eventStatus=UNKNOWN`, `connectionType=NONE`, 날짜=null, `dateBasis=UNKNOWN`, 범위·시점=UNKNOWN, `primaryChannel=NONE`, 채널·사실·시장반응·불확실성은 빈 배열로 정규화한다. 모든 거절은 `decisionReasons`를 하나 이상 기록한다.

입력에 없는 사실·날짜·수치·채널을 만들지 않는다. 단일 인과, 투자 추천, 수익 보장, 확정적 가격 예측을 하지 않는다. 제공된 JSON Schema에 맞는 JSON 객체 하나만 출력한다.
