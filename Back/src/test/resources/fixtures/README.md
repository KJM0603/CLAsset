# API v4 리허설·결과·보관함 계약 fixture

- S15P21A607-62: 저장소 docs/API 명세서 v4.md의 리허설·결과·보관함 JSON 예시.
- execution-result-response.json은 백테스트와 결과 재조회 양쪽에서 사용한다.
- 비교 예시는 본문에서 생략한 intervals[].assets를 구조 검증용 값으로 보완했다.
- 모든 수치는 JSON 계약 테스트용이다. 실제 종목 계산의 정답이나 계산 엔진 검산 자료가 아니다.
- 그래프 예시는 중간 날짜를 생략했다. 실제 API는 모든 평가점을 반환해야 한다.
- savedAt은 v4 예시대로 오프셋 없는 날짜·시각이다. DB Instant를 변환할 시간대는 저장 API 연동 때 합의한다.
