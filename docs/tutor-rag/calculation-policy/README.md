# 실행별 계산 정책 안내

2026-09-22 · 사용자 승인 추가 단계 · 구현 및 로컬 검증 완료, 배포 전.

9/23 업데이트: 마이그레이션 번호를 V16으로 변경하고 최신 dev의 V15 이후 적용을 검증했다. [충돌 확인·검증 결과](../migration-v16/README.md). 아래 검증 상태 서술은 최초 기록이다.

새 실행에 기록한 계산 정책을 결과 화면과 챗봇에서 함께 사용한다. 과거 결과에는 현재 정책을 소급 적용하지 않는다. 실제 배당 재투자나 수수료 차감 기능을 추가한 단계는 아니다.

## 결과물

| 영역 | 구현 결과 |
| --- | --- |
| 전략 실험실 | 부모·시스템 비교 실행 모두 저장 전에 `calculation_policy_id` 기록. 재조회·보관함 상세·비교·해석 응답의 `versions.calculationPolicy`로 전달 |
| 챕터 3 | 계산 완료 응답에 동일한 엔진 정책 기록. 챗봇은 사용자에게 귀속된 서버 결과 토큰에서 정책을 읽음 |
| 챕터 2 | 응답의 `calculationPolicy`에 교육용 반응표 정책 표시. 서버가 다시 계산한 결과로 챗봇 문맥 구성 |
| 챕터 1·선택 전 | 실행 결과 정책을 만들어 붙이지 않음. 기존 개념 검색·기준일 제한 유지 |
| 결과 화면 | 챕터 2·3·전략 실험실에 계산 기준과 입력 데이터 확인 한계 표시. 전략 실험실 비교 카드도 각 결과의 정책을 사용 |
| 챗봇 | 배당·수수료 반영 질문은 서버 기록으로 고정 응답. `SERVER_POLICY` 출처 배지 표시. 일반 총수익 개념 질문은 검색 경로 유지 |
| 로컬 Python 미리보기 | 현재 정책은 `UNKNOWN`/`UNVERIFIED`, 버전·실행 정책은 null. 기존 총수익 설계는 `plannedPolicy`에 분리 |

핵심 구현:

- `Back/src/main/java/com/classet/result/dto/CalculationPolicyResponse.java`: 변경하지 않는 정책 정의와 UNKNOWN 처리.
- `Back/src/main/resources/db/migration/V16__result_calculation_policy.sql`: nullable 컬럼 추가. 기본값·과거 데이터 갱신 없음. 9/23에 dev의 `V15__asset_profile.sql`과 번호가 겹쳐 V15에서 V16으로 변경했다.
- `Back/src/main/java/com/classet/rehearsal/service/BacktestExecutionWriter.java`: 신규 실행과 비교 결과의 정책 기록.
- `Front/src/features/rehearsal/CalculationPolicyNotice.tsx`: 공통 결과 안내와 비교 카드의 접힌 안내.

## 정책이 뜻하는 것

`PRICE_RATIO_NO_SEPARATE_COST_V1`은 **엔진이 입력 가격 변화를 사용하고 배당을 별도로 가산·재투자하거나 거래 수수료·세금을 별도로 차감하지 않는다**는 뜻이다. 리밸런싱 매매금액은 비용 차감액이 아니다. 채권은 입력 지수 변화를, 현금은 입력 금리의 세전 이자를 사용한다.

입력 가격·지수에 배당·비용이 이미 포함됐는지는 이 ID로 증명하지 않는다. 화면과 답변에 이 한계를 함께 표시한다. 실제 금융 데이터의 원천 조정 정책과 실행 버전 연결은 여전히 미검증이므로 **G03은 일부 해소 상태**다.

`EDUCATIONAL_WEIGHTED_REACTION_V1`은 실제 시장 수익률이 아닌 교육용 반응표 가중합이다. 별도 배당 재투자·거래 수수료·세금 계산이 없다.

ID가 없거나 서버가 모르는 ID는 UNKNOWN이다. 금융 데이터 버전 문자열이나 계산 버전 문자열만으로 새 정책을 추정하지 않는다. 정책 정의의 의미가 바뀌면 기존 ID의 정의를 수정하지 말고 새 ID를 추가해야 한다. 저장된 ID는 엔티티에서 수정할 수 없으며, 기존 결과에 나중에 기록하는 것도 막는다.

## 검증

- 서버 일반 테스트 **765개 통과**, `bootJar` 성공. 기존 Docker 문제에 대한 로컬 대체 설정으로 Testcontainers 필요 클래스 **10개 제외**.
- 프런트엔드 **70개 파일, 522개 테스트 통과**. lint·format·typecheck·build 통과. 기존 Fast Refresh 경고 5개와 차트 청크 크기 경고 유지.
- Python 미리보기 HTTP·저장 테스트 **6개 통과**. 프로젝트 가상환경 사용; 기본 Python은 `classet_news` 의존성이 없어 초기 실행 실패 후 올바른 환경에서 재검증.
- 실제 Chromium **12개 시나리오 통과**: 챕터 2·3·전략 실험실 × 새/과거 결과 × 390/1280px. API는 테스트 응답이며 실제 서버·모델 호출 검증이 아니다. AI 비활성화 상태에서도 안내 표시, 스크롤 후 고정 하단 메뉴 위에서 본문 전체를 읽을 수 있는지 확인.
- 신규 실행·비교 정책 기록, 과거 결과 미확인, 정책 변경 금지, 사용자 토큰 정책 전달, 교육용 구분, 짧은 후속 질문, 접근 제어·투자 조언 필터 유지 검증.
- 기존 v6 응답 fixture 왕복 검증 통과. 새 필드는 선택적이며, 정책이 없는 이전 응답도 처리한다.
- 기존 RAG 자료 검증 통과: 29개 청크·30개 출처, v1 기준 자료 보존.

재현 결과: [validation.json](validation.json), [브라우저 결과](browser-results.json), [브라우저 실행 코드](browser-smoke.cjs).
화면: [모바일](policy-390.png), [PC](policy-1280.png).

## 적용 순서와 남은 범위

배포는 수행하지 않았다. 프런트엔드는 새 출처 배지를 먼저 처리할 수 있도록 함께 준비한다. 백엔드 기동 시 V16이 적용된 뒤 새 실행부터 정책이 기록된다. 기존 행의 null을 현재 정책으로 일괄 채우면 안 된다. 백엔드를 되돌릴 때는 추가 컬럼을 남겨 새 실행 기록을 보존한다.

실제 DB에서 V15 적용·저장·재조회는 미검증이다. 실제 GMS 답변 품질, 배포된 코드와 데이터의 대응, 자산별 원천 가격의 배당·비용 반영 확인도 남아 있다. 서비스 키를 제공받지 않고 진행한 로컬 검증 범위를 넘는 완료 주장을 하지 않는다.

다음 작업은 사용자 확인 후 시작한다. 후보는 키 없이 실행할 수 있는 원천 데이터 정책 점검 도구와 검증 명세 준비다.

### 재현 명령

`Back`에서:

```powershell
.\gradlew.bat -I ../docs/tutor-rag/phase5/local-tests.gradle test bootJar
```

`Front`에서 Node 22 / npm 10으로:

```powershell
node node_modules/vitest/vitest.mjs run
npm run check
npm run build
```

`AI/data-pipeline`에서:

```powershell
..\.venv\Scripts\python.exe -m unittest discover -s tests -p test_storage_server.py -v
```

루트에서:

```powershell
python docs/tutor-rag/source-supplement/build_catalog.py --check
```

브라우저 검증은 5179 포트의 로컬 Vite mock 서버와 Playwright가 필요하다. 검증 스크립트가 실제 서비스나 키를 사용하지 않도록 이 mock 서버를 대상으로 실행한다.
