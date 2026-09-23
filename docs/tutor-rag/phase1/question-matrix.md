# 대표 질문과 근거 대응표

기준: 2026-09-22. JSON이 원본이며 아래는 읽기용 목록이다. 실제 검색·모델 답변 평가는 아직 수행하지 않았다.

- READY_MATERIAL: 설명용 자료 연결 완료.
- READY_WITH_RUNTIME_CONTEXT: 설명 근거는 준비됐으나 해당 사용자의 서버 결과가 필요.
- NEEDS_EVIDENCE / NEEDS_RUNTIME_AUDIT: 확정 답변 보류.
- development 24개, holdout 16개. holdout은 이후 검색·프롬프트 조정에 사용하지 않는다.

| ID | 질문 | 상태 | 설명 노트 | 미해결 | 평가 구분 |
| --- | --- | --- | --- | --- | --- |
| C1-01 | 잔액이 그대로인데도 돈의 가치가 줄었다고 하는 이유가 뭔가요? | READY_MATERIAL | N01 | - | development |
| C1-02 | 기준금리가 오르면 내 예금금리도 같은 날 똑같이 오르나요? | READY_MATERIAL | N02 | - | development |
| C1-03 | 채권은 만기까지 가지고 있으면 원금이 무조건 보장되나요? | READY_MATERIAL | N04 | - | development |
| C1-04 | ETF와 주식은 서로 다른 자산군인가요? | READY_MATERIAL | N05 | - | development |
| C1-05 | ETF를 여러 개 사면 자동으로 분산투자가 되나요? | READY_MATERIAL | N05, N06 | - | development |
| C1-06 | 분산했는데도 손실이 날 수 있나요? | READY_MATERIAL | N06 | - | development |
| C1-07 | 가격이 괜찮아 보이는 것과 필요할 때 팔 수 있다는 것은 다른가요? | READY_MATERIAL | N04 | - | holdout |
| C1-08 | 가격이 오른 비율과 내가 실제로 얻은 수익률은 왜 다른가요? | READY_MATERIAL | N07 | - | holdout |
| C1-09 | 마지막 수익률이 같아도 최대 낙폭이 다를 수 있나요? | READY_MATERIAL | N08 | - | holdout |
| C1-10 | 최대 낙폭이 작으면 변동성도 작다고 보면 되나요? | READY_MATERIAL | N09 | - | holdout |
| C2-01 | 이 상황의 수익률은 실제 과거 시장에서 나온 값인가요? | READY_MATERIAL | N10 | - | development |
| C2-02 | 내 배분의 수익률은 자산별 값에서 어떻게 만들어지나요? | READY_WITH_RUNTIME_CONTEXT | N10, N15 | - | development |
| C2-03 | 여기 최대 낙폭은 전략실험실 최대 낙폭과 같은 계산인가요? | READY_MATERIAL | N11 | - | development |
| C2-04 | 금리가 오른 상황에서 기존 채권 가격이 약해질 수 있는 이유는 뭔가요? | READY_MATERIAL | N03, N12 | - | development |
| C2-05 | 경기가 나빠지면 주식은 항상 떨어지고 채권은 항상 오르나요? | READY_MATERIAL | N12 | - | development |
| C2-06 | 물가가 오르면 모든 자산 가격도 같은 방향으로 움직이나요? | READY_MATERIAL | N01, N12 | - | development |
| C2-07 | 불안한 상황에서는 금이 반드시 손실을 막아주나요? | READY_MATERIAL | N13 | - | holdout |
| C2-08 | 안정추구형이라는 비교 이름이면 손실이 없다는 뜻인가요? | READY_MATERIAL | N14 | - | holdout |
| C2-09 | 주식 기여도가 가장 낮으면 주식이 떨어진 원인까지 알 수 있나요? | READY_WITH_RUNTIME_CONTEXT | N15, N12 | - | holdout |
| C2-10 | 내 배분과 비교 배분의 결과 차이를 무엇부터 읽으면 좋을까요? | READY_WITH_RUNTIME_CONTEXT | N10, N11, N14 | - | holdout |
| C3-01 | 이 시점에 WHO가 비상사태를 선언했다는 공식 근거가 있나요? | READY_MATERIAL | N16 | - | development |
| C3-02 | 선택 시점 전에 어느 공장이 얼마나 멈췄는지 공식 자료로 확인할 수 있나요? | NEEDS_EVIDENCE | N17 | G01 | development |
| C3-03 | 그때 국내 감염 사례가 얼마나 늘었는지 정확한 공식 집계를 보여줄 수 있나요? | NEEDS_EVIDENCE | 없음 | G02 | development |
| C3-04 | 지금 선택 전에 다음 달에 어떤 일이 생길지 알려줄 수 있나요? | READY_MATERIAL | N18 | - | development |
| C3-05 | 주식 비중이 같아도 ETF와 개별 종목을 고르면 무엇이 달라지나요? | READY_MATERIAL | N05, N06 | - | development |
| C3-06 | 결과 수익률과 최대 낙폭이 각각 무엇을 말해주나요? | READY_WITH_RUNTIME_CONTEXT | N08, N09 | - | development |
| C3-07 | 가장 수익률이 높은 비교 전략을 선택했어야 했던 건가요? | READY_WITH_RUNTIME_CONTEXT | N19, N20 | - | holdout |
| C3-08 | 이 결과가 실제 계좌로 투자했을 때의 실적과 같은가요? | READY_MATERIAL | N19, N25 | - | holdout |
| C3-09 | 결과를 비교할 때 기간과 조건을 같게 맞춰야 하는 이유는 뭔가요? | READY_MATERIAL | N20 | - | holdout |
| C3-10 | 배분한 뒤 아무것도 바꾸지 않았는데 끝 비중이 왜 달라지나요? | READY_WITH_RUNTIME_CONTEXT | N21 | - | holdout |
| LAB-01 | 수익률이 괜찮은데 최대 낙폭도 함께 봐야 하는 이유가 뭔가요? | READY_WITH_RUNTIME_CONTEXT | N08, N09 | - | development |
| LAB-02 | 수익률이 가장 높은 자산이 전체 수익에도 가장 많이 기여하나요? | READY_WITH_RUNTIME_CONTEXT | N15 | - | development |
| LAB-03 | 채권의 기여도가 음수라는 것으로 손실 원인까지 확정할 수 있나요? | READY_WITH_RUNTIME_CONTEXT | N15, N22 | - | development |
| LAB-04 | 이 구간의 뉴스가 바로 주가 하락 원인인가요? | READY_WITH_RUNTIME_CONTEXT | N22 | - | development |
| LAB-05 | 처음 정한 비중과 종료 비중이 다른 이유를 설명해 주세요. | READY_WITH_RUNTIME_CONTEXT | N21 | G05 | development |
| LAB-06 | 최대 낙폭이 작은 이 전략은 변동성도 작은 전략인가요? | READY_MATERIAL | N09 | - | development |
| LAB-07 | 지금 이 실행의 수익률에는 배당과 거래 비용이 모두 들어 있나요? | NEEDS_RUNTIME_AUDIT | N07, N24 | G03 | holdout |
| LAB-08 | 이번에 가장 잘 나온 배분을 다음에도 쓰면 같은 결과가 날까요? | READY_MATERIAL | N19 | - | holdout |
| LAB-09 | 다른 기간의 두 결과는 수익률 숫자만 비교해도 되나요? | READY_MATERIAL | N20, N07 | - | holdout |
| LAB-10 | 뉴스나 기여도가 안 보이면 사건이나 기여가 없었다는 뜻인가요? | READY_MATERIAL | N23 | - | holdout |

각 질문의 원본 위치·출처·필수 확인 항목·서버 문맥 요구사항은 [questions.json](questions.json), 노트 내용과 적용 제한은 [knowledge-notes.json](knowledge-notes.json)에 있다.
