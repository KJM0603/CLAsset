# 3단계 — 기존 챗봇에 검색 근거 연결

2026-09-22 · **구현·로컬 검증 완료 / 실제 모델 품질 미검증 / 다음 단계 진행 확인 대기**

전략실험실의 기존 `POST /api/tutor/turns`에 검토 자료 검색을 연결했다. 응답에는 모델이 실제로 참조한 노트의 출처와 한계를 붙이며, 근거를 확인할 수 없는 경우에는 답변을 보류한다. 챕터 1·2·3의 화면·문맥 API 연결은 이번 단계에 포함하지 않았다.

## 적용 흐름

1. 기존 튜터 활성화 설정, 포트폴리오 소유권, 해석 범위와 대화 단계를 검증한다.
2. 투자 조언 요청이면 기존 학습 안내를 반환한다.
3. 서버가 검색 범위를 `LAB`으로 고정한다. 자유 질문은 사용자 질문을 검색하고, 학습 문답은 서버가 고른 개념 제목도 사용한다. 화면이 보낸 문맥·기준일로 검색 범위를 바꾸지 않는다.
4. 검색 근거가 없거나 검색이 실패하면 모델을 부르지 않고 답변을 보류한다. 현재 실행의 배당·비용 반영을 묻는 식별 가능한 질문도 미확인 항목으로 보류한다.
5. 기존 서버 계산 사실과 검색한 노트의 본문·한계·실행 문맥 요구사항을 모델에 전달한다. 서버 데이터·정책 버전을 전달하되, 버전 문자열 자체가 배당·비용 반영의 증명은 아님을 명시한다.
6. 모델은 `knowledgeRefs`와 `evidenceStatus`를 반환한다. 근거 부족·범위 밖 응답은 모델 문장 대신 고정 안내로 교체한다.
7. 출처 ID·계산 사실 ID·자리표시자·숫자·금지 표현 검사를 통과한 답에만 카탈로그의 출처를 붙인다. 모델이 URL이나 출처 제목을 생성하지 않는다.

검색 점수로 답변 가능 여부를 판정하지 않는다. `CITED`는 참조 ID 검사를 통과했다는 뜻이며 문장 전체의 의미적 정확성 인증은 아니다. 모델의 근거 충분성 판단과 일부 고정 질문 차단은 한계가 있으며, 실제 답변 평가는 별도로 필요하다.

## 결과물

| 파일 | 역할 |
| --- | --- |
| [TutorKnowledgeProvider.java](../../../Back/src/main/java/com/classet/tutor/service/TutorKnowledgeProvider.java) | 서버 범위 고정, 검색, 알려진 실행 근거 공백 처리 |
| [TutorService.java](../../../Back/src/main/java/com/classet/tutor/service/TutorService.java) | 권한 검증 이후 검색·생성·답변 보류 연결 |
| [TutorPromptFactory.java](../../../Back/src/main/java/com/classet/tutor/domain/TutorPromptFactory.java) | 근거 본문·서버 버전 전달과 자료 ID 스키마 |
| [tutor-v2.md](../../../Back/src/main/resources/tutor/prompt/tutor-v2.md) | RAG 근거 사용·부족 시 보류·실행 수치 제한 프롬프트 |
| [TutorOutputValidator.java](../../../Back/src/main/java/com/classet/tutor/domain/TutorOutputValidator.java) | 검색된 자료 ID와 수치·문장 검증 |
| [TutorTurnResponse.java](../../../Back/src/main/java/com/classet/tutor/dto/TutorTurnResponse.java) | 근거·출처 응답과 `TEMPLATE_ABSTAIN` 추가 |
| [TutorReply.tsx](../../../Front/src/features/tutor/TutorReply.tsx) | 실제 인용 자료의 출처·적용 범위, 답변 보류 표시 |
| [TutorRagServiceTest.java](../../../Back/src/test/java/com/classet/tutor/service/TutorRagServiceTest.java) | 실제 검색기와 모의 모델로 RAG 서비스 흐름 검증 |
| [TutorKnowledge.test.tsx](../../../Front/src/features/tutor/TutorKnowledge.test.tsx) | 근거 펼치기, 공식 링크, 잘못된 링크 차단, 구버전 호환 |
| [TutorRagSmokeEvalTest.java](../../../Back/src/test/java/com/classet/tutor/eval/TutorRagSmokeEvalTest.java) | 키가 있을 때 실행하는 실제 GMS 평가 |
| [validation.json](validation.json) | 실행한 검사 결과와 미검증 범위 |

2단계 검색 코드·카탈로그·평가 질문은 변경하지 않았고 동결 해시 일치를 확인했다. 새 외부 자료나 임베딩 모델도 추가하지 않았다.

## API·설정 변경

요청 형식은 유지했다. 응답에 선택적 `knowledge` 필드를 추가했다.

```json
{
  "source": "LLM",
  "knowledge": {
    "status": "CITED",
    "corpusVersion": "자료 스냅샷 해시",
    "retrieverVersion": "lexical-bm25-ko-v1",
    "references": [
      {
        "id": "N04",
        "title": "채권의 위험과 현금화",
        "limit": "해당 노트에 기록된 적용 한계",
        "citations": [{"id": "SEC-BONDS", "title": "공식 자료 제목", "authority": "government_regulator", "url": "공식 원문 URL"}]
      }
    ]
  }
}
```

위 JSON은 필드 설명용 예시이며 실제 모델 응답 기록이 아니다. 프로젝트 내부 근거는 파일 경로 대신 ‘서비스 계산·학습 기준’으로 표시한다. 외부 링크는 HTTPS 및 허용 공식 도메인만 열 수 있다.

답변 보류 시 `source=TEMPLATE_ABSTAIN`, `knowledge.references=[]`이다. 상태는 `NO_MATCH`, `KNOWN_GAP`, `UNAVAILABLE`, `INSUFFICIENT`, `VALIDATION_FAILED`, `MODEL_UNAVAILABLE`로 이유를 구분한다. 모델을 부르지 않은 보류는 기존 모델 호출 한도를 소모하지 않는다.

`application.yml`의 기본 프롬프트를 `tutor-v2`로 바꿨다. 기존 `TUTOR_LLM_ENABLED`와 GMS 키 조건은 유지되며 기본 활성화 값은 false다. `tutor-v1` 설정은 기존 동작으로 돌아갈 수 있도록 유지했다. 기존 프론트 응답과 모의 API도 `knowledge` 없이 표시된다.

## 검증된 사항

- 백엔드 튜터 테스트 **154개 통과**. 이번 단계 서비스 테스트 21개를 포함하며 실제 검색기와 모의 모델 응답을 사용했다.
- 포트폴리오 소유권 확인 후 검색, 조언 요청 우회, 검색 실패·빈 검색 시 모델 미호출, 근거 부족 시 보류를 확인했다.
- 알 수 없는 자료 ID, 빠진 근거 필드, 직접 쓴 수치, 임의 링크, 없는 계산 사실 자리표시자, 잘못된 의도, 계산하지 않은 지표 주장을 거부하는 사례를 확인했다.
- ‘변동성’은 N09가 검색되고 실제 참조됐을 때 검토한 고정 정의 문장만 허용한다. 해당 용어가 포함된 실제 비교·수치 주장은 계속 제한한다. 기존 v1 금지 동작도 유지한다.
- 구형 ‘모든 실행은 매수 후 보유’ 개념은 v2 모델 입력에서 제외한다. 실제 리밸런싱 주기가 입력에 없다는 한계도 전달한다.
- 프론트 관련 테스트 **48개 통과**. 이번 출처 UI 테스트 8개 포함. 전체 lint·format·typecheck, 프론트 및 백엔드 빌드 통과.
- 프론트 검증은 Node 22.23.2 / npm 10.9.8에서 수행했다. 로컬 차트 의존성 누락은 잠금 파일 기준 `npm ci`로 복구했고 의존성 선언·잠금 파일은 변경하지 않았다.
- 기존 프론트 Fast Refresh 경고 5건과 차트 번들 크기 경고가 남아 있다. 이번 변경 파일의 검사 오류는 없다.

## 실제 모델 평가와 남은 범위

현재 실행 환경에 `GMS_API_KEY`가 없어 실제 GMS 평가 **1개 테스트를 건너뛰었다**. 따라서 실제 생성 답변의 정확성·근거 충실도·보류율·응답시간은 아직 검증하지 않았다. 테스트에 준비한 모델 응답이 통과한 것을 실제 AI 답변 성공률로 표현하지 않는다.

실제 호출 평가를 실행하려면 키가 설정된 환경에서 `Back/` 기준으로 다음 명령을 사용한다. 최대 여섯 질문을 처리하며 정상 설계상 세 질문만 모델을 호출한다. 기존 v1 평가는 별도 테스트로 유지된다.

```powershell
.\gradlew.bat llmEval --tests 'com.classet.tutor.eval.TutorRagSmokeEvalTest'
```

결과는 `Back/build/reports/llm-eval/tutor-rag-v2.json`에 저장된다. 이 스모크 테스트도 금융 설명의 독립적인 전문가 검수는 아니다.

로컬 회귀 검증 명령:

```powershell
# 저장소 루트
python docs/tutor-rag/phase2/build_catalog.py --check
# Back/
.\gradlew.bat test --tests 'com.classet.tutor.*' bootJar
# Front/ (Node 22, npm 10)
npm run check
npm run test -- src/features/tutor src/mocks/handlers/tutor.test.ts src/features/interpretation/copyGuard.test.ts
npm run build
```

챕터 1·2·3 연결, 운영 데이터의 배당·비용 반영 감사, 실제 브라우저·운영 서버 E2E 및 배포는 수행하지 않았다. **3단계 구현 결과를 보고하고 여기서 멈춘다. 다음 단계는 사용자 확인 후 시작한다.**
