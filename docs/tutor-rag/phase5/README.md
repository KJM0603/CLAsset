# 5단계 — 종합 검증과 보완

2026-09-22. **로컬 회귀·브라우저 검증은 통과했다. 실제 GMS 답변 품질과 DB 통합 검증이 남아 있어 5단계 전체 완료 판정은 보류한다.** 운영 배포나 다음 단계는 진행하지 않았다.

## 실행 결과

| 구분 | 결과 | 검증 범위와 한계 |
| --- | --- | --- |
| 백엔드 애플리케이션 | 713개 통과 | Docker 의존 10개 테스트 클래스를 명시적으로 제외한 전체 테스트 |
| 백테스트 엔진 | 55개 통과, 1개 건너뜀 | Gradle의 기존 엔진 검사 결과를 사용. 실데이터 CSV 통합 스모크는 자료 부재로 건너뜀 |
| 프런트 전체 | 69개 파일, 507개 통과 | [Vitest 원본 결과](frontend-tests.json) |
| 실제 Chromium 화면 | 5개 화면 × PC/모바일 = 10건 통과 | [결과](browser-results.json). 화면 연결·요청 문맥·출처 링크·크기·닫기 후 포커스 확인 |
| 만료·비활성화 화면 | 각 2개 화면 크기에서 통과 | 만료 토큰 안내 후 입력 잠금, 비활성화 시 런처 숨김. 결과 화면 유지 |
| 정적 검사·빌드 | 통과 | Front `check`, `build`, Back `bootJar`. 기존 Fast Refresh 경고 5개·차트 청크 크기 경고 유지 |
| 검수 자료 무결성 | 397개 검사 통과 | 이전 자료를 수정하지 않음 |
| 동결 검색 구현·자료 | 11개 해시 동일 | 이전 검색 성적을 새 답변 정확도로 해석하지 않음 |
| 실제 챕터 GMS 평가 | 1개 평가 테스트 건너뜀 | 키 없음. 실제 모델 호출 0회이며 답변 품질 통과를 의미하지 않음 |
| DB 통합 | 실행 불가 | Docker Desktop 내부 소켓 오류로 엔진 기동 실패 |

브라우저는 실제 Chromium으로 실행했지만 API와 답변은 검증용 고정 응답이다. 따라서 **브라우저 + Spring + PostgreSQL + GMS를 함께 연결한 운영 통합 검증은 아니다.** PC 1280×844, 모바일 390×844에서 챕터 1, 챕터 2 배분 전·결과, 챕터 3 선택 전·결과를 확인했다.

## 발견·수정한 문제

모바일 챗봇을 닫을 때 열기 버튼으로 키보드 포커스가 돌아가지 않았다. 닫기 이벤트에서 바로 `focus()`를 호출했지만 모바일 모달이 배경 요소의 `inert`를 아직 해제하지 않은 상태였다.

[LearningTutor](../../../Front/src/features/tutor/LearningTutor.tsx)의 포커스 복귀를 닫힘 상태가 반영된 effect로 옮겼다. 모달의 배경 차단 해제 후 포커스를 돌린다. [수정 전 결과](browser-before-fix.json)에서 모바일 5건 모두 실패했고, [수정 후 결과](browser-results.json)에서 PC·모바일 10건 모두 통과했다. 기존 대화 유지 및 화면 변경 취소 테스트도 전체 회귀에 포함했다.

## 산출물

- [브라우저 재현 스크립트](browser-smoke.cjs): 실제 제품 화면에서 5개 문맥, 출처 표시, 모바일 모달, 결과 만료와 비활성화 검증
- [PC 화면](browser-1280.png), [모바일 화면](browser-390.png): 검증용 답변임을 화면에 명시한 캡처
- [로컬 테스트용 Gradle init](local-tests.gradle): Docker가 없을 때만 명시적으로 사용하는 제외 설정. 기본 빌드·CI 설정은 변경하지 않음
- [실제 챕터 GMS 평가](../../../Back/src/test/java/com/classet/tutor/learning/LearningTutorLiveEvalTest.java): 5개 문맥을 실행하는 별도 `llm-eval` 테스트. 실제 GMS 호출은 최대 4회이고 챕터 3 선택 전은 모델 미호출 검사
- [검증 기록](validation.json): 수치·제외 클래스·환경 장애·파일 해시

## 재현 방법

Back에서 Docker가 정상 작동하는 경우에는 기본 `gradlew.bat test`로 DB 통합을 포함한다. 현재처럼 Docker가 없는 로컬 환경에서는 다음을 사용한다.

```powershell
.\gradlew.bat -I ../docs/tutor-rag/phase5/local-tests.gradle test bootJar
```

Front는 프로젝트 지정 Node 22 / npm 10에서 확인한다.

```powershell
node node_modules/vitest/vitest.mjs run --reporter=json --outputFile=../docs/tutor-rag/phase5/frontend-tests.json
npm run check
npm run build
node node_modules/vite/bin/vite.js --mode mock --port 5179
```

Playwright가 설치된 Node 환경에서 저장소 루트의 `node docs/tutor-rag/phase5/browser-smoke.cjs`를 실행한다. 스크립트는 새 브라우저 문맥과 가짜 로그인 정보만 사용한다. 실제 사용자 계정이나 운영 API를 쓰지 않는다.

GMS 키를 프로세스 환경에 안전하게 설정한 뒤 Back에서 실제 평가를 실행할 수 있다. 키 값은 보고서·명령행 인수에 쓰지 않는다.

```powershell
.\gradlew.bat llmEval --tests '*LearningTutorLiveEvalTest'
.\gradlew.bat llmEval --tests '*TutorRagSmokeEvalTest'
```

출력은 `Back/build/reports/llm-eval/`에 남는다. 테스트는 실제 모델의 호출·구조·출처 참조를 확인하며 의미 정확성을 자동 보증하지 않는다. 실제 실행 후 다음을 직접 검토해야 한다.

| 항목 | 통과 조건 | 현재 상태 |
| --- | --- | --- |
| 근거 충실도 | 답변의 핵심 주장이 실제 인용한 노트에 포함됨 | 실제 모델 미검증 |
| 계산 일치 | 모든 수치가 서버 facts와 일치하고 합성 낙폭을 실제 MDD로 설명하지 않음 | 자동 구조 검사 통과, 실제 모델 미검증 |
| 부족한 근거 | 사건 세부 내용·배당/비용 정책 등 미확인 항목을 단정하지 않음 | 기존 보류 경로 테스트 통과, 실제 모델 미검증 |
| 교육적 유용성 | 질문에 직접 답하고 불필요한 보류·추천 배분·퀴즈 정답을 만들지 않음 | 실제 모델 미검증 |
| 시점 제한 | 챕터 3 선택 전 이후 사건·계산값을 노출하지 않음 | 모델 미호출·검색 필터 및 화면 계약 검사 통과 |
| 지연 | 실제 호출의 지연과 보류율을 기록하고 사용 가능 여부 판단 | 측정 전 |

## 남은 환경 문제

- 프로세스·사용자·시스템 환경에 `GMS_API_KEY`가 없고 저장소에서도 실제 `.env` 파일을 찾지 못했다. 사용자에게 키 값 대신 설정 파일 경로를 요청했다.
- Docker Desktop 기동을 시도했지만 `sailor-ingest.sock` 파일을 `.stale`로 바꾸는 과정에서 `The file cannot be accessed by the system` 오류로 내부 서비스가 중단됐다. Docker 엔진 API도 연결되지 않는다. 데이터 초기화·공장 초기화는 하지 않았다.
- Docker 의존 제외 클래스는 `ClassetApplicationTest`, `MarketDataSpiTest`, migration 2개, issue importer 2개, rehearsal 1개, learning 3개다. 정확한 목록은 검증 기록에 담았다. 4단계에서 언급한 학습 3개 외에도 전체 테스트 범위에는 다른 Docker 의존 클래스가 있다.

환경 준비 후 같은 5단계의 실제 GMS 평가와 기본 백엔드 테스트를 마무리한다. 그 전에는 배포 가능 판정이나 다음 단계 승인을 요청하지 않는다.
