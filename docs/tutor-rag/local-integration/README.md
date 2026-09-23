# 로컬 DB·브라우저 통합 검증

2026-09-23. 사용자의 로컬 확인 요청에 따라 PostgreSQL, Spring Boot, Vite, 실제 GMS를 연결했다. Docker 데이터 초기화나 운영 배포는 하지 않았다.

**9/23 번호 충돌 수정 및 로컬 전환:** 아래 V15 결과·XML은 최초 검증 기록이다. 현재는 별도 DB `classet_tutor_v16_local`에 최신 dev의 `V15__asset_profile.sql`과 계산 정책 V16을 적용했다. 기존 `classet_tutor_local` DB와 이력은 보존했다. 아래 재실행 명령도 새 DB 기준이다. [충돌 확인 기록](../migration-v16/README.md), [답변 수정 검증](../predeploy-fix-2026-09-23/README.md)

## 직접 확인

- 화면: http://127.0.0.1:5173
- 학습 챗봇: http://127.0.0.1:5173/learning/chapters/1/C1-01
- 로컬 검증 전략 결과: http://127.0.0.1:5173/rehearsal/result/1
- 로컬 전용 계정: `tutor-local@example.test` / `LocalTutor2026!`
- 챕터 3 확인을 위해 이 테스트 계정의 챕터 1·2 완료 상태를 API로 설정했다.

**시세는 합성 데이터다.** 2010-01-04~2026-07-31 평일 4,325일, 8개 자산 가격 34,600행과 현금 금리를 넣었다. 자산명과 데이터 버전(`local-synthetic-20260923.v1`)에 합성임을 표시했다. 거래소 휴장일이나 실제 시장 변동을 재현하지 않는다. 경제 이슈 DB는 채우지 않았으므로 해당 영역은 데이터 준비 안내가 나온다. AI 응답은 실제 GMS 호출이며 질문이 GMS로 전송된다.

## 확인 결과

| 경로 | 결과 |
| --- | --- |
| Docker / DB | PostgreSQL 17.11 정상, 별도 프로젝트·네트워크·볼륨 사용 |
| 신규 DB | Flyway V1~V15 적용 및 JPA 스키마 검증 통과 |
| 기존 DB 업그레이드 | V14 기존 결과를 V15로 올려도 정책은 NULL/UNKNOWN 유지; 새 결과는 명시적 정책 저장. Testcontainers 회귀 테스트 추가·통과 |
| 실제 학습 UI | 로그인 → C1 AI 열기 → 채권 원금 보장 질문 → 답변·출처 표시 확인 |
| 실제 후속 질문 | `더 쉽게 설명해줘`에 채권 주제 유지, 동일 출처 표시 확인 |
| 챕터 3 | 실제 계산 API가 발급한 결과 토큰으로 C3_RESULT 질문; source=LLM, knowledge=CITED |
| 실험실 | 실제 엔진 계산, DB 기록, 재조회 시 계산 정책 전체 동일 |
| 실험실 UI | 결과·비교 전략 계산 기준 표시, `로컬 합성 데이터 검증`으로 보관함 저장 성공 |
| 계산 정책 질문 | 배당·수수료 질문에 source=SERVER_POLICY, DB에 기록한 정책 반환 |

API 응답 증거는 이 폴더의 JSON에 보관했다. 인증 토큰과 결과 토큰은 포함하지 않는다. 백엔드 전체 테스트는 95개 클래스·846개 통과(실패·오류·스킵 0)했다. 엔진 하위 모듈은 UP-TO-DATE로 재실행하지 않았다. 테스트 집계는 `validation.json`을 참조한다. 이번 확인은 대표 경로의 통합 검증이며 독립적인 대규모 답변 품질 평가나 운영 데이터 검증을 의미하지 않는다.

## 재실행

현재 DB와 두 서버를 실행해 두었다. 종료되거나 PC를 재부팅했다면 아래 순서로 실행한다. 저장된 `Infra/.env`를 그대로 사용한다. 키를 명령줄 인수로 전달하지 않는다.

저장소 루트 PowerShell에서 DB 시작:

```powershell
docker desktop start
docker compose --project-name classet-tutor-local --env-file Infra/.env -f Infra/docker-compose.yml -f Infra/docker-compose.dev.yml -f docs/tutor-rag/local-integration/compose.local.yml up -d --wait db
```

첫 번째 터미널, `Back`에서 (Java 21):

```powershell
.\gradlew.bat bootJar
$migrationRoot = (Get-Content -Raw ../tmp/migration-v16-latest.txt).Trim()
$migrationPath = (Join-Path $migrationRoot 'Back/src/main/resources/db/migration').Replace('\', '/')
java -jar build/libs/classet-backend.jar --server.address=127.0.0.1 --app.database.name=classet_tutor_v16_local "--spring.flyway.locations=filesystem:$migrationPath"
```

현재 체크아웃에는 최신 dev의 V15가 아직 병합되지 않았으므로, 이 PC에 보존한 dev V1~V15 + 로컬 V16 스냅샷을 사용한다. `tmp/migration-v16-latest.txt`가 가리키는 폴더를 삭제하면 이 재실행 명령은 사용할 수 없다. 다른 PC에서는 먼저 동일한 마이그레이션 구성을 준비해야 하며, 운영 배포는 병합된 정규 classpath 마이그레이션으로 별도 검증한다. 기존 DB의 Flyway 이력을 수동으로 바꾸지 않는다.

두 번째 터미널, `Front`에서 (Node 22.12 이상 23 미만):

```powershell
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5173
```

현재 PC의 기본 Node는 24라서 검증 시 기존 npm 캐시의 Node 22.23.2를 명시적으로 사용했다. Node 22가 PATH에 없다면 설치된 Node 22 실행 파일의 전체 경로로 위 `node`를 대체한다. 프런트 의존성은 이미 설치되어 있다.

DB는 `127.0.0.1:15432`, 백엔드는 `127.0.0.1:8080`, 프런트는 `127.0.0.1:5173`으로만 열었다. 종료는 두 터미널에서 Ctrl+C 후 같은 Compose 명령의 `up -d --wait db`를 `stop db`로 바꾸면 된다. 볼륨을 지우지 않으면 계정과 합성 데이터가 보존된다.

`seed-synthetic.sql`은 이번에 만든 전용 DB에 한 번만 실행했다. DB 이름과 기존 가격 데이터를 확인하여 오주입·중복 주입을 거부한다. 기존 볼륨에서는 재실행하지 않는다.

## 남은 작업

- 실제 백필 데이터·버전·가격 조정 근거를 이용한 원천 정책 감사
- 별도 질문 세트를 통한 답변 품질 평가 확대
- 운영 환경 설정, 마이그레이션·배포·운영 검증
