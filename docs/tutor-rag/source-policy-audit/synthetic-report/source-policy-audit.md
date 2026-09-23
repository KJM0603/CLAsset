# 원천 데이터 정책 점검

- 결과: **FIXTURE_PASS**
- 범위: SYNTHETIC_TEST
- 파일·버전 무결성: MATCHED
- 운영 적재·실행 검증: UNVERIFIED

| 자산 | 종류 | 정책 근거 | 가격 기준 | 배당·분배금 | 내재 수수료 | 내재 세금 |
| --- | --- | --- | --- | --- | --- | --- |
| SYNTH_STOCK | STOCK | REVIEWED_DECLARATION_MATCHED | SPLIT_ADJUSTED_CLOSE | EXCLUDED | EXCLUDED | EXCLUDED |
| SYNTH_ETF | ETF | REVIEWED_DECLARATION_MATCHED | SPLIT_ADJUSTED_CLOSE | EXCLUDED | EXCLUDED | EXCLUDED |
| SYNTH_BOND | BOND_REP | REVIEWED_DECLARATION_MATCHED | TOTAL_RETURN_INDEX | REINVESTED | EXCLUDED | EXCLUDED |
| SYNTH_GOLD | GOLD_REP | REVIEWED_DECLARATION_MATCHED | RAW_CLOSE | NOT_APPLICABLE | EXCLUDED | EXCLUDED |
| CASH | CASH | REVIEWED_DECLARATION_MATCHED | ANNUAL_RATE | NOT_APPLICABLE | EXCLUDED | EXCLUDED |

## 확인할 항목

- 제출된 정책 선언과 근거 파일의 연결 검사 통과. 실제 데이터의 의미·운영 적용을 자동 인증한 것은 아닙니다.

## 해석 한계

- 파일 해시는 제출된 근거와 데이터의 일치만 검사합니다. 공식 문서의 진위와 검수자의 판단을 독립적으로 증명하지 않습니다.
- 정책 근거가 연결돼도 배당 원장·거래일의 완전성, 실제 DB 적재·배포·실행 결과와의 일치는 별도 검증이 필요합니다.
- 가격 움직임이나 close_adj 같은 열 이름으로 배당·비용 반영 여부를 추정하지 않습니다. 운영 정책을 자동 변경하지 않습니다.
