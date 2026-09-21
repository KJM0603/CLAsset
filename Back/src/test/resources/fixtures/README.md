# API v6 리허설·결과·보관함 계약 fixture

- S15P21A607-72: Result 응답 버전 정보와 시간대 포함 저장 시각을 반영한 JSON 예시.
- execution-result-response.json은 백테스트와 결과 재조회 양쪽에서 사용한다.
- 비교 예시는 본문에서 생략한 intervals[].assets를 구조 검증용 값으로 보완했다.
- 모든 수치는 JSON 계약 테스트용이다. 실제 종목 계산의 정답이나 계산 엔진 검산 자료가 아니다.
- 그래프 예시는 중간 날짜를 생략했다. 실제 API는 모든 평가점을 반환해야 한다.
- savedAt은 DB Instant를 UTC 오프셋이 포함된 날짜·시각으로 반환한다.
- result-interpretation-response.json은 `GET /api/result/interpretation` 예시다. 사실 문장의 숫자는 `{{factId}}` 자리표시자이고 화면이 `value`·`unit`으로 채운다. 개념·질문 선택지는 구조 확인을 위해 일부만 담았다.
