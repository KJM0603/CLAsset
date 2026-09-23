# 공식 자료 보완 — 런타임 카탈로그 v2

2026-09-22. **자료 보완·로컬 연결 검증 완료.** 서비스 키와 외부 모델 호출 없이 진행했다.

## 산출물

- [materials.json](materials.json): 출처 5건의 검토 위치·채택 주장·적용 한계와 새 노트 4개, 미해결 상태.
- [catalog-v2.json](../../../Back/src/main/resources/tutor/knowledge/catalog-v2.json): 기존 노트 25개에 새 노트 4개를 더한 29개 조각 / 출처 30개. 실제 튜터 검색에 사용한다.
- [build_catalog.py](build_catalog.py): 기존 v1 자료 무결성 확인 후 v2 생성·일치 검사. 평가 질문은 카탈로그에 포함하지 않는다.
- [regression.json](regression.json): 기존 질문의 검색 회귀 결과. 새 독립 평가나 생성 답변 정확도가 아니다.
- [validation.json](validation.json): 실행한 테스트·빌드·패키징 검증과 파일 해시.

## 채택한 자료

| 노트 | 공식 원문 | 채택 범위 | 남은 한계 |
| --- | --- | --- | --- |
| N27 | [WHO 보고서 27](https://www.who.int/docs/default-source/coronaviruse/situation-reports/20200216-sitrep-27-covid-19.pdf), [WHO 보고서 28](https://www.who.int/docs/default-source/coronaviruse/situation-reports/20200217-sitrep-28-covid-19.pdf?download=true) | PDF 4쪽 Table 2의 한국 행: 2월 16일 누계 29명, 17일 누계 30명·신규 1명. 1쪽 각주의 집계 기준 CET 오전 10시를 함께 명시 | 보고서 발행 시각·국내 당국의 당일 최종 집계·실제 감염 발생일과 구별. 이후 급증이나 주가 원인을 뜻하지 않음 |
| N28 | [성우하이텍 생산중단 공시, KRX KIND](https://kind.krx.co.kr/external/2020/02/07/001035/20200207001727/71241.htm) | 중국 부품 수급 차질과 현대자동차 생산중단에 따른 조치, 시작일 2020-02-07, 재개예정일 미기재 | 개별 공장명·확정 중단 일수·실제 손실액 미확인. 공시의 2018년 매출액은 이번 손실액이 아님. 거래소에 기업이 제출한 공시로 분류 |
| N29 | [한국은행 2020-01-17 통화정책 결정](https://www.bok.or.kr/eng/bbs/E0000627/view.do?depth=400022&menuNo=400022&nttId=10056081&oldMenuNo=400007&programType=newsDataEng&relate=Y) | 다음 결정까지 기준금리 1.25% 유지라는 본문 결정 문장 | 첨부 전문의 경기 판단이나 이후 결정까지 검증한 것으로 취급하지 않음 |
| N30 | [한국거래소 ETF FAQ](https://m.krx.co.kr/contents/06/0609/060901/JHPETP060901M01.jsp) | 거래소 매매, 납입자산구성내역, 시장가격과 순자산가치 구분 | 오래된 통계·거래 예시가 있어 일반 개념만 채택. 현재 법규·세율·상품 수·모든 ETF 운용 방식으로 확대하지 않음. 분산 한계는 기존 SEC 자료와 함께 사용 |

WHO 표와 각주는 웹 도구의 PDF 텍스트로 대조했다. 스크린샷 요청은 수행했지만 렌더링 이미지가 도구 결과에 노출되지 않아 **시각 대조 완료로 기록하지 않는다**. 직접 다운로드는 HTTP 403이었다. 원문 전체를 저장하지 않고 링크·표 위치·자체 작성 요약만 보관했다. 전문가 독립 검수는 수행하지 않았다.

## 누락 항목 판정

- G02: **정해진 비교 범위에서 해소**. WHO의 2020-02-16~17 한국 보고 누계를 비교할 수 있다. 공개 시각까지 확인한 것은 아니다.
- G04: **채택 주장 범위에서 해소**. 한국은행 결정 본문과 KRX ETF 일반 개념을 확보했다.
- G01: **일부 보완**. 기업 생산중단 공시는 확보했으나 공장별 기간·피해 규모는 여전히 미확인이다. 완전 해소로 표시하지 않는다.
- G03: **실행 정책 감사 필요**. 실제 배당·수수료 반영은 일반 공식 문서로 확인할 수 없으며 기존 답변 보류를 유지한다.
- G05: 실행별 리밸런싱 정책 전달은 별도 작업이다. G06의 개념·수치 구분은 앞선 통합 단계의 제한을 유지한다.

기존 1단계 OPEN_ITEMS와 질문 상태는 당시 스냅샷으로 보존했다. 현재 판정은 이 문서와 materials.json을 따른다.

## 서비스 반영

`TutorKnowledgeProvider`는 v2를 읽는다. v1은 기존 평가 기준선으로 유지한다. 사건 노트 N27~N29는 챕터 3에만 들어가며, 선택 전에는 모든 출처 발행일이 서버 판단일보다 빨라야 한다. 당일 자료도 제외한다. N30은 모든 학습 범위에서 일반 개념으로 사용한다.

KRX 공시·모바일 원문 링크를 표시하도록 서버와 화면의 정확한 호스트 허용 목록에 `kind.krx.co.kr`, `m.krx.co.kr`를 추가했다. 기업 공시는 `corporate_disclosure`로 구분한다.

선택 전 C3 화면은 모델 없이 검수된 자료를 전달한다. 기존에는 첫 검색 결과만 표시하여 공장 공시가 두 번째에 검색돼도 보이지 않았다. 이제 **최대 3개 후보의 본문·개별 한계·실제 출처를 함께 전달**한다. 검색 후보 전체가 정답이라는 뜻은 아니며 기존 안내를 유지한다. 다른 자료가 함께 검색될 수 있다.

모델이 생성한 숫자에 대한 기존 검증 제한은 완화하지 않았다. C3 결과 화면에서 검색됐다는 이유만으로 역사 수치를 자유 생성할 수 있는 것은 아니다.

## 평가와 재현

기존 READY 37문항 모두 관련 근거가 상위 3개에 나왔다(37/37). 이미 확인한 질문을 다시 쓴 **회귀 검사**이며 새 holdout 성능이나 답변 정확도가 아니다. 자료 추가로 순위·후보는 바뀔 수 있다. C3-02는 N28이 두 번째 후보이며 전체 해결로 채점하지 않았다. C3-03은 N27이 첫 후보다.

기존 동결 파일 11개 중 카탈로그 로더 1개만 변경됐다. 나머지 10개와 기존 v1 카탈로그·질문·평가 보고서는 보존했다. 이전 로더 원문도 [baseline/KnowledgeCatalogLoader.java](baseline/KnowledgeCatalogLoader.java)에 동결 해시와 동일하게 보관했다. 따라서 기존 `knowledgeEval -Psplit=holdout`는 현재 로더의 해시 차이를 감지해 거부한다. 기존 평가 수치를 v2 성능으로 재사용하거나 동결 해시를 덮어쓰지 않았다. 역사적 v1 재현은 별도 체크아웃에서 보존한 로더를 사용해야 한다.

저장소 루트:

```powershell
python docs/tutor-rag/source-supplement/build_catalog.py --check
```

`Back`:

```powershell
.\gradlew.bat -I ../docs/tutor-rag/phase5/local-tests.gradle test bootJar
```

`Front`에서 Node 22 / npm 10:

```powershell
npm run check
npm run build
node node_modules/vitest/vitest.mjs run
```

이번 단계는 자료 보완과 연결까지만 수행했다. 실제 GMS 답변 품질·Docker DB 통합 검증·배포는 하지 않았고, 다음 작업은 사용자 확인 후 진행한다.
