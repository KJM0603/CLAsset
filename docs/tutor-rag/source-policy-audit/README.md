# 원천 데이터 정책 점검 도구

2026-09-22 · 사용자 승인 추가 단계 · 구현·로컬 테스트 완료.

서비스 키 없이 백필 CSV와 정책 검수 명세를 읽어 **파일·버전 일치, 자산별 배당·비용 선언의 근거 연결**을 점검한다. 증빙이 빠지면 UNKNOWN을 유지하고 JSON·Markdown 보고서를 만든다.

## 결과물

- 도구: [source_policy_audit.py](../../../AI/data-pipeline/classet_data/source_policy_audit.py)
- 입력 규약: [SPEC.md](SPEC.md)
- 합성 예제: [synthetic-bundle](../../../AI/fixtures/source-policy/synthetic-bundle/source-policy.json)
- 실행 결과: [합성 보고서](synthetic-report/source-policy-audit.md), [현재 로컬 상태](local-status/source-policy-audit.md)
- 검수 양식 예제: [source-policy.template.json](synthetic-report/source-policy.template.json)
- 검증 기록: [validation.json](validation.json), [테스트 로그](tests.txt)

## 점검 범위

| 검사 | 처리 |
| --- | --- |
| 무결성 | version.json 및 CSV 4종의 SHA-256, 수집 오류 수, 행 수·자산 수 대조 |
| 기본 구조 | 계약 헤더, 유한한 양수 가격, 연율 소수 금리, 거래일, 날짜 중복·정렬, 자산 마스터 범위 |
| 정책 연결 | 금융 버전 및 version.json 해시가 같은 묶음인지 확인 |
| 자산별 검수 | 주식·ETF·채권·금·현금 각각 가격 기준·배당 처리·입력 시계열에 내재된 수수료·세금 |
| 근거 | 각 정책 항목과 원천 필드·변환 방식에 연결한 공식 문서 파일, 해시, 문서 내 위치, 검수 표시 |
| 모순 | 총수익지수인데 배당 미포함, 가격 계열인데 재투자, 자산 종류와 가격 기준 불일치 등을 거부 |
| 미확인 | 빠진 자산 정책·근거·검수·기간 표시. 다른 자산의 정책이나 열 이름으로 추정하지 않음 |

대량 가격 CSV는 순서대로 읽고 자산별 요약만 유지한다. 같은 근거 파일은 한 번 확인한 뒤 검사 종료 시 다시 대조한다. 입력 변경을 감지하면 통과한 항목도 미확인으로 되돌린다.

지정한 묶음의 CSV 4종, `version.json`, `source-policy.json`, 명시적으로 연결된 `evidence/` 파일만 읽는다. `.env`·키 파일을 검색하거나 환경 설정을 불러오지 않는다. 외부 URL 호출과 DB 접속도 없다. 경로 이탈·심볼릭 링크·정션, 숨김 근거 파일과 키·비밀번호 관련 파일 이름을 거부한다.

## 실행

Python 3.12 이상, 표준 라이브러리만 필요하다. `AI/data-pipeline` 디렉터리에서 실행한다.

```powershell
python -m classet_data.source_policy_audit `
  --bundle ../../Back/data-backfill/out `
  --output-dir ../../docs/tutor-rag/source-policy-audit/my-report
```

`--bundle`에는 수집이 끝난 로컬 CSV 묶음 경로를 지정한다. 도구는 수집기를 실행하지 않는다. 출력은 입력 디렉터리 밖으로 지정해야 한다. 보고서는 같은 출력 디렉터리에 다시 실행하면 갱신된다.

처음 정책 명세를 작성할 때는 `--write-template`을 추가한다. CSV 무결성이 맞으면 해당 버전·자산·기간을 채운 `source-policy.template.json`을 생성한다. 배당·비용은 전부 UNKNOWN, 검수는 PENDING으로 둔다. 양식을 검수한 후 입력 묶음에 `source-policy.json`으로 보관하고 다시 점검한다. 원본 CSV·version.json은 도구가 수정하지 않는다.

바로 실행할 수 있는 합성 예제:

```powershell
python -m classet_data.source_policy_audit `
  --bundle ../fixtures/source-policy/synthetic-bundle `
  --output-dir ../../docs/tutor-rag/source-policy-audit/synthetic-report `
  --write-template
```

## 결과 해석

| 상태 | 종료 코드 | 의미 |
| --- | --- | --- |
| REVIEWED_DECLARATIONS_MATCHED | 0 | 제출된 검수 선언과 데이터·근거 파일의 연결 검사 통과 |
| FIXTURE_PASS | 0 | 명시적으로 합성이라고 표시한 예제 검사 통과 |
| INCOMPLETE | 2 | 파일·정책·검수·근거 부족 |
| INVALID | 1 | 형식 오류, 해시 불일치, 정책 모순 등 발견 |

`datasetIntegrity=MATCHED`는 CSV와 제출된 버전 메타데이터가 일치한다는 뜻이다. `REVIEWED_DECLARATIONS_MATCHED`도 **공식 문서의 진위나 선언의 정확성을 독립적으로 인증한 상태가 아니다.** 문서 내용이 정책과 원천 필드를 뒷받침하는지는 사람이 검수해야 한다. 허용 도메인, 검수자 이름, 파일 해시만으로 이를 증명할 수는 없다.

배당 원장·거래일 완전성, 가격 공백 처리, 상장 시점, 운영 DB에 적재된 파일·코드 버전, 실제 실행 결과 대응도 별도 검사 대상이다. 항상 `portfolioReady=false`, `deploymentStatus=UNVERIFIED`를 반환한다. 가격 공백 수는 `missingTradingDaysWithinRange`로 제공하며 금융 준비 상태로 승격하지 않는다. 기존 `total_return.py`·`finance_readiness.py`의 제한도 유지한다.

## 이번 검증 결과

- Python 3.12.12에서 신규 점검기 **30개**, 기존 총수익 **10개**, 금융 준비 상태 **8개**: **48개 통과**, 실패·건너뜀 없음.
- 변조, 잘못된 버전·자산·기간, 배당 중복 가산 위험이 있는 정책 모순, 근거 없는 비용 선언, 가짜 공식 도메인, 경로 이탈, 키 파일 접근, 검사 중 입력 변경을 검사했다.
- 실제 명령 실행에서 합성 묶음의 5개 시리즈는 `FIXTURE_PASS`, 종료 코드 0.
- 현재 `Back/data-backfill/out`에는 `version.json`과 CSV 묶음이 없어 `INCOMPLETE`, 종료 코드 2. **실제 금융 데이터의 배당·비용 정책 검증은 수행할 수 없는 상태다.**
- 공식 자료를 새로 수집하거나 실제 데이터의 의미를 확인했다고 기록하지 않는다. G03은 일부 해소 상태다. 서비스 키·실제 모델·DB·배포는 사용하지 않았다.

재현:

```powershell
python -m unittest discover -s tests -p test_source_policy_audit.py -v
python -m unittest discover -s tests -p test_total_return.py -v
python -m unittest discover -s tests -p test_finance_readiness.py -v
```

이번 단계는 여기서 완료한다. 실제 데이터 검수나 수집·운영 적용은 다음 진행 여부를 확인한 후 수행한다.
