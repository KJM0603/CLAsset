# Classet Backend

Spring 공통 프로젝트, PostgreSQL 연결, Flyway와 기본 5개 테이블의 V1을 준비했다. 기능별 API와 Entity, JWT 인증, 계산 엔진은 각 담당자가 후속 구현한다. 외부 API의 요청·응답은 **API 명세서 v4**를 기준으로 구현한다.

## 1. 고정 버전과 실행 조건

| 항목 | 설정 |
| --- | --- |
| Java | 21, Eclipse Temurin (`build.gradle`의 ADOPTIUM toolchain) |
| Spring Boot | 3.5.16 |
| Gradle | 8.14.4, Wrapper 포함 및 배포 ZIP SHA-256 검증 |
| PostgreSQL | 기존 `Infra/docker-compose.yml`의 `postgres:17` |
| 로컬 DB | `127.0.0.1:15432`, 앱 전용 계정으로 접속 |
| HTTP | `8080`, 기본 프로필 `local` |

- JDK는 Temurin **21 JDK**를 설치하고 IDE Project SDK와 Gradle JVM을 모두 맞춘다. JRE만 설치하면 빌드할 수 없다.
- `JAVA_HOME`은 설치한 JDK 디렉터리로 지정한다. 별도 Gradle 설치 없이 `gradlew`/`gradlew.bat`를 사용한다.
- Windows 한글 경로의 테스트 실행을 위해 Gradle 프로세스는 `file.encoding=COMPAT`로 실행하고, Java 소스 컴파일·테스트 런타임은 UTF-8로 고정했다. [관련 Gradle 이슈](https://github.com/gradle/gradle/issues/30391).
- Docker Desktop의 Linux 컨테이너 엔진을 실행한다. `docker compose version`, `docker info`로 확인한다. 명령은 하이픈 없는 `docker compose`를 쓴다.
- PostgreSQL 17 이미지의 패치 버전 고정은 Infra에서 관리한다. 백엔드에서 별도 DB 이미지 정의를 만들지 않는다.
- 공식 호환성: [Spring Boot 3.5](https://docs.spring.io/spring-boot/3.5/system-requirements.html), [Gradle Java 호환성](https://docs.gradle.org/8.14.4/userguide/compatibility.html).

## 2. 로컬 실행 (Windows PowerShell)

인프라 담당자의 [개발환경 가이드](../Infra/docs/03-개발환경-가이드.md)에 따라 로컬 DB 계정과 `Infra/.env`를 준비한 뒤 실행한다. 백엔드는 기존 설정을 읽으며 `Infra` 파일을 생성하거나 수정하지 않는다. 아래 명령은 **저장소 루트**에서 시작한다.

```powershell
# Infra의 기존 DB 정의와 앱 계정 초기화 스크립트를 사용한다.
docker compose --env-file Infra/.env -f Infra/docker-compose.yml -f Infra/docker-compose.dev.yml up -d --wait db

Set-Location Back
.\gradlew.bat bootRun
```

다른 터미널에서 상태를 확인한다.

```powershell
Invoke-RestMethod http://localhost:8080/actuator/health
```

정상 응답은 `{"status":"UP"}`이다. DB 연결 상태도 포함한 검사이며, 접속 정보와 상세 구성은 응답에 노출하지 않는다. 기능 API는 아직 없어서 `/api/...`는 404가 정상이다.

macOS/Linux에서도 인프라 가이드에 따라 DB 접속 환경과 Temurin JDK 21을 준비한다. 같은 Compose 명령 이후 `cd Back` → `sh ./gradlew bootRun`으로 실행한다. `gradlew`에 실행 비트를 부여한 환경에서는 `./gradlew`도 가능하다.

IDE에서 실행할 때는 `ClassetApplication`, 작업 디렉터리 `Back`, 프로필 `local`을 사용한다. `application-local.yml`이 `../Infra/.env`를 properties 형식으로 읽으므로 별도의 비밀번호 복사 설정이 필요 없다. 프로젝트를 저장소 루트에서 실행하면 이 상대 경로가 달라지므로 작업 디렉터리를 확인한다.

## 3. 환경 설정 계약

실제 값은 `Infra/.env`, 키 설명은 `Infra/.env.example`에서 읽는다. 이 백엔드 작업은 기존 키만 사용하며 해당 파일을 수정하지 않는다. 새 키가 필요하면 인프라 담당자와 환경변수 계약·예시 반영을 먼저 맞춘다.

| 키 | 사용자 |
| --- | --- |
| `POSTGRES_DB` | PostgreSQL과 Spring의 DB 이름 |
| `POSTGRES_USER`, `POSTGRES_PASSWORD` | Compose의 관리자 계정. Spring 접속에는 사용하지 않음 |
| `APP_DB_USER`, `APP_DB_PASSWORD` | Spring이 사용하는 앱 전용 DB 계정 |
| `JWT_SECRET`, `JWT_ACCESS_SECONDS` | Infra에 미리 정의된 인증용 키. 현재 공통 프로젝트에서는 아직 사용하지 않음 |
| `BACKEND_TAG` | 서버 배포용. 로컬 실행에는 불필요 |

- `DatabaseProperties`가 DB 이름·앱 계정·비밀번호의 빈 값을 검증한다. 필수 값이 없으면 기동 실패가 정상이다.
- `.env`는 인용 없이 `KEY=값`으로 작성한다. Compose와 Spring이 동일하게 읽도록 Infra 가이드의 문자 규칙을 따른다. 비밀번호 실제 값은 Git이나 실행 문서에 적지 않는다.
- Docker Compose용 `.env`는 Spring에 자동 전달되지 않는다. 로컬은 config import, 배포는 컨테이너 환경변수로 전달한다.
- `local`: DB `127.0.0.1:15432`, `/api/**`의 CORS는 `localhost:5173` 및 `127.0.0.1:5173`만 허용한다. 쿠키 자격 증명은 사용하지 않는다.
- `prod`: DB `db:5432`, 로컬 `.env` import 없음, 개발용 CORS 없음. 같은 Compose 네트워크의 DB 서비스 이름을 사용한다.
- 프론트의 `Front/vite.config.ts`는 상대 경로 `/api` 요청을 `http://localhost:8080`으로 전달한다. 프론트는 `Front/README.md`를 따라 실행한다.
- Actuator는 `health`와 `prometheus`만 노출한다. 서버 nginx에서 모니터링 경로의 외부 접근을 제한하는 기존 Infra 배포 계획을 따른다.

## 4. 패키지와 담당 경계

현재 공통 세팅에는 `ClassetApplication`과 `global/config`, `global/exception`, `global/response`만 있다. 기능별 패키지와 `global/security`는 각 담당자가 구현을 시작할 때 만든다.

아래는 기능 개발 시 참고할 구조 제안이며, 미리 생성된 폴더 목록이 아니다. 공통 계산 코드의 위치 등 세부 경계는 담당자끼리 맞춘다.

```text
com.classet
├─ ClassetApplication
├─ auth                         최동욱: 회원·인증
├─ test                         최동욱: 성향·지식 테스트
├─ learning
│  ├─ common                    최동욱: 학습 위치·진도·수료
│  ├─ chapter1                  최동욱: 콘텐츠·응답
│  ├─ chapter2                  박윤진: 실습 계산(개념형). GET /situations 상황 목록(조건 카드·영향 경로), POST /allocation —
│  │                            상황별 개념 반응표(data/learning/chapter2-concept.json)로 내 배분과 비교 유형 넷 계산, 저장 없음.
│  │                            실데이터·엔진 사용 안 함. 계약은 docs/api-contract-chapter2.md
│  └─ chapter3                  유선경: 실행 연결
├─ rehearsal                    유선경: 실행·Portfolio, 박윤진: 종목 조회(6.1 RehearsalController·AssetQueryService 구현됨)
├─ calculation                  박윤진: 공통 계산·구간·비교. BacktestEngineFactory.create()로 엔진 획득,
│                                spi/ 에 DB 기반 SPI 3종(가격·거래일·콜금리), config/ 에 EngineConfig 빈,
│                                error/EngineErrorMapper 로 EngineException → API 오류(6.2 오류표) 변환
├─ result                       유선경: 결과·구간·그래프 조회
├─ archive                      유선경: 보관함
├─ issue                        박윤진: 경제 이슈(v6 9장). importer/ 반입·활성화 명령(issue-import 프로필), entity·repository.
│                                7.5·9.3 조회 API는 후속. 실행법은 docs/issue-importer-105.md
└─ global
   ├─ security                  JWT 구현 예정
   ├─ exception                 공통 예외·MVC 오류·Servlet 오류 처리
   ├─ response                  API v4 오류 응답
   └─ config                    DB 설정 검증·CORS
```

각 담당자가 기능 패키지 안에 필요한 `controller`, `service`, `dto`, `repository`, `domain`을 만든다. 다른 담당자의 패키지나 사용하지 않는 빈 클래스·Repository는 미리 만들지 않는다.

- Controller는 요청·응답과 검증, Service는 기능 처리, Repository는 DB 접근, domain은 Entity와 도메인 모델을 둔다. Entity를 API 응답으로 직접 반환하지 않는다.
- `Portfolio`와 종목별 투자 항목은 `rehearsal`, `Result`와 `ResultInterval`은 `result`에서 한 번만 정의한다. `archive`와 `learning.chapter3`에서 같은 테이블의 Entity를 복제하지 않는다.
- `test`는 API v4에서 답변·결과를 DB에 저장하지 않으므로 Repository와 Entity가 필수는 아니다.
- 공통 진도 Entity는 `learning.common`에서 관리한다. Chapter별 완료 처리 계약은 담당자끼리 확정한다.
- 공통 계산은 특정 Chapter의 Controller에 의존하지 않는다. 데이터·AI 서버와의 온라인 호출 클라이언트는 추가하지 않았다. 파일 전달 → 검증 → DB 적재 계약은 데이터·인프라 담당자와 정한다.

## 5. 응답·예외 사용법

성공 응답은 API v4의 DTO 또는 배열을 그대로 반환한다. `{data: ...}` 같은 공통 성공 래퍼를 추가하지 않는다.

오류 응답은 다음 세 필드를 사용한다.

```json
{
  "status": 400,
  "code": "INVALID_REQUEST",
  "message": "요청 형식이나 입력값을 확인해 주세요."
}
```

도메인별 오류 enum이 `ErrorCode`를 구현하고 Service에서 `new BusinessException(도메인오류)`를 던지면 HTTP 상태와 오류 코드가 응답에 반영된다. 예를 들어 `PORTFOLIO_NOT_FOUND` 같은 구체적인 코드는 기능 구현 시 해당 도메인에 정의한다.

계산 엔진 호출은 `EngineException`을 잡아 `throw EngineErrorMapper.toBusinessException(e)`로 넘긴다(`calculation.error`). 엔진 오류 10종은 전부 400이며 외부 코드는 6.2 오류표대로 `INVALID_REQUEST` 또는 `ASSET_NOT_AVAILABLE_AT_START_DATE`다. 콜금리 미반입 같은 데이터 부재는 SPI 어댑터의 `MarketDataUnavailableException`으로 올라와 공통 500이 된다.

`GlobalExceptionHandler`는 Bean Validation 실패, 잘못된 JSON·파라미터, 404·405 등 MVC 오류를 처리한다. `ApiErrorController`는 Servlet 오류 디스패치의 응답 형식을 맞춘다. 예상하지 못한 예외의 상세 메시지는 응답에 포함하지 않는다.

Spring Security/JWT는 아직 구현하지 않았다. 인증 필터를 추가할 때 필터에서 발생한 401·403도 `ApiErrorResponse`로 반환하도록 별도 연결해야 한다. MVC Advice가 인증 필터 예외까지 자동 처리하지 않는다.

## 6. DB 구조와 Flyway

**DB 구조 변경은 Flyway로 관리한다.** Flyway core와 PostgreSQL 지원 모듈의 버전은 Spring Boot 의존성 관리를 따른다. 기존 앱 전용 DataSource로 접속해 JPA 검증 전에 미적용 SQL을 실행한다. 별도 DB 계정이나 환경변수는 추가하지 않았다.

[V1__init_core_schema.sql](./src/main/resources/db/migration/V1__init_core_schema.sql)은 `users`, `learning_progress`, `portfolio`, `stock_asset`, `result` 5개만 생성한다. `learning_progress_detail`과 결과 상세·그래프용 테이블은 후속 범위다. 이미지·SQL 원본과 차이는 [ERD 초안 및 V1 범위](./docs/erd/README.md)를 참고한다.

이후 V2 가격 데이터 계약(5개), V3 결과 상세(5개), V4 Result 버전 컬럼, V5 콜금리 컬럼명, V6 경제 이슈(3개), V7 `result.issue_data_version` 길이 160([반입기 문서](./docs/issue-importer-105.md))이 있다. 현재 테이블은 18개다.

- 새 빈 DB에서 Spring을 시작하면 V1과 관리용 `flyway_schema_history`가 생성된다. 개발자가 V1 SQL을 DB 도구에서 따로 실행하지 않는다.
- 다시 시작하면 적용 이력을 확인하고 이미 실행한 V1은 건너뛴다. 이후에는 팀원이 받은 새 V파일만 순서대로 적용한다.
- JPA `ddl-auto: validate`, 일반 SQL 초기화 `never`를 유지한다. 파일명 검증은 켜고, 자동 baseline과 Flyway clean은 끈다.
- 기존 수동 생성 테이블이 있는 DB는 자동 baseline으로 넘기지 않는다. 기존 구조와 데이터를 확인한 뒤 별도 도입 절차를 정한다.
- 금액은 DB·API에서 원 단위 정수다. 화면에서만 만원으로 변환한다. 수익률·MDD는 `NUMERIC(15,8)` / `BigDecimal`, 시각은 `TIMESTAMP WITH TIME ZONE` / `Instant`를 기준으로 Entity를 작성한다.

각 기능 담당자는 필요한 Entity와 생성·변경 SQL을 함께 작성한다. 기존 V1 테이블에 맞는 Entity만 추가할 때는 새 SQL이 필요 없다. DB 구조를 바꿀 때는 `V2__설명.sql`처럼 새 파일을 추가한다. **dev에 병합됐거나 다른 개발자·공유 DB에서 적용한 V1은 수정하지 않는다.** 버전 번호는 팀 공통 순번이며 PR 생성 전 최신 dev와 진행 중 MR에서 중복·의존 순서를 확인한다. 미적용 SQL 없이 Entity만 변경하면 JPA 검증 오류로 기동하지 않을 수 있다.

PostgreSQL 버전과 우리 테이블 변경 버전은 별개다. 기존 Infra의 앱 계정 생성 스크립트는 DB 계정을 만드는 초기화이며, 서비스 테이블의 마이그레이션을 대신하지 않는다. 또한 빈 Docker 볼륨 첫 기동에만 실행된다. `.env`의 비밀번호를 바꿔도 기존 DB 계정 비밀번호가 자동 변경되지는 않는다.

보통 DB 중지는 `docker compose ... stop db`를 사용한다. `down -v`는 DB 볼륨을 삭제하므로, 버려도 되는 개인 데이터인지 확인한 경우에만 사용한다.

## 7. 빌드와 테스트

`Back`에서 실행한다. **Temurin JDK 21과 실행 중인 Docker 엔진이 필요하다.**

```powershell
.\gradlew.bat test bootJar
```

- `JAVA_HOME`이 JDK 17 등 21 미만을 가리키면 Gradle 데몬이 `file.encoding=COMPAT`를 이해하지 못해 한글 경로에서 모든 테스트가 `ClassNotFoundException`으로 실패한다. 컴파일은 toolchain이 21을 쓰므로 통과해 보여 헷갈리기 쉽다. 실행 전 `JAVA_HOME`을 Temurin 21로 맞춘다.
- 계산 엔진 `backtest-engine`은 `settings.gradle`의 `includeBuild`로 편입된 복합 빌드다. `test`가 엔진 모듈의 테스트(`:backtest-engine:test`)를 먼저 실행하고, `bootJar`에 엔진 JAR이 포함된다. 엔진만 따로 돌리려면 `backtest-engine` 디렉터리의 래퍼를 사용한다.
- HTTP 테스트: v4 오류 형식, 잘못된 JSON·파라미터, 도메인 오류, 내부 메시지 비노출, CORS, 성공 응답을 검증한다. 테스트용 API는 `src/test`에만 있으며 배포 JAR에는 없다.
- DB 테스트: Testcontainers가 별도 PostgreSQL 17을 만들고 기존 Infra 계정 초기화 스크립트를 실행한다. 앱 계정 권한·health, V1 적용·재실행, 기본 5개 테이블 범위, 투자 설정 복원, PK·FK·중복 방지를 확인한다. 개발 DB와 볼륨을 사용하지 않는다.
- Docker를 사용할 수 없는 상황의 HTTP 테스트만 실행: `.\gradlew.bat test --tests '*GlobalExceptionHandlerTest'`. 이것은 전체 DB 검증을 대신하지 않는다.
- 산출물: `build/libs/classet-backend.jar`.

## 8. 컨테이너 빌드

저장소 루트에서 실행한다.

```powershell
docker build -t classet-backend:local Back
```

Dockerfile은 Temurin JDK 21로 빌드하고 Temurin JRE 21의 일반 사용자로 실행한다. 기본 프로필은 `prod`다. Docker 빌드는 JAR을 만들며 테스트를 실행하지 않으므로, 앞의 `test bootJar`를 먼저 통과시킨다.

로컬 DB를 실행한 상태에서 배포 프로필을 확인하려면, 인프라에서 받은 앱 접속값 `POSTGRES_DB`, `APP_DB_USER`, `APP_DB_PASSWORD`를 현재 터미널 환경변수에 준비한 뒤 다음처럼 필요한 값만 전달한다. 전체 `Infra/.env`를 전달하지 않는다.

```powershell
docker run --rm --name classet-backend-local --env POSTGRES_DB --env APP_DB_USER --env APP_DB_PASSWORD --network classet-net -p 127.0.0.1:18080:8080 classet-backend:local
```

상태 확인: `http://localhost:18080/actuator/health`. nginx 정의는 최신 Infra에 있으며, 실제 서버의 backend Compose 서비스·자동 배포 연결은 인프라 담당자의 후속 작업이다.

## 9. 다음 기능 작업 전 합의

1. [V1 포함 범위](./docs/erd/README.md) 확인, 후속 마이그레이션 버전 배정·병합 순서
2. JWT 인증·사용자 식별과 각 API 접근 권한
3. 계산 입력·출력, 일별 그래프 보관 방식, 비교 결과 생성 시점
4. Chapter 3의 학습 시도와 Portfolio·완료 상태 연결
5. 데이터 파일의 항목·검증 규칙·적재 테이블

관련 문서: [인프라 개발환경 가이드](../Infra/docs/03-개발환경-가이드.md), [환경변수 계약](../Infra/.env.example), [협업 규칙](../CONVENTION.md).

## 10. 초기 세팅 검증 기록 (2026-09-07, 로컬)

- Windows: Temurin 21.0.12.1, Gradle 8.14.4로 `test bootJar` 성공. HTTP 테스트 9개·PostgreSQL 테스트 3개, 총 12개 통과(실패·생략 없음).
- 기존 Infra Compose로 PostgreSQL 17.11을 실행하고 `bootRun` 기본 local 프로필에서 health `UP`, v4 형식의 404, Prometheus 지표 응답 확인.
- Dockerfile 이미지 빌드 성공. Temurin JRE 21.0.12 컨테이너의 prod 프로필에서 DB health `UP`, 실행 사용자 `classet` 확인.
- 실제 서버 배포·nginx·JWT·기능 API는 이 검증 범위에 포함하지 않음.

## 11. Flyway V1 검증 기록 (2026-09-08, 로컬)

- Docker 엔진 정상화 후 `.\gradlew.bat --no-daemon test bootJar` 성공. HTTP 9개·PostgreSQL 통합 11개, 총 20개 통과(실패·생략 없음).
- Testcontainers의 별도 PostgreSQL 17에서 기존 Infra 초기화 스크립트로 앱 계정을 생성하고 Spring prod 프로필의 Flyway로 V1을 적용했다.
- 앱 계정이 비슈퍼유저이며 Flyway 이력 테이블 소유자임을 확인했다. V1 성공 이력 1건, 검증 성공, 재실행 시 추가 적용 0건을 확인했다.
- 기본 테이블 5개만 생성되고, `learning_progress_detail`·후속 결과 상세 테이블·미확정 학습 상태 컬럼이 없음을 확인했다.
- 종목 코드의 앞자리 0·긴 표시명·원 단위 평가금액·소수 수익률·미측정 계산 시간 NULL 보존을 확인했다. 이메일·진도·결과 중복과 잘못된 FK 연결도 차단됐다.
- 배포 JAR에 V1 SQL과 Flyway core·PostgreSQL 모듈 11.7.2가 포함됐다. 개발 DB와 기존 Docker 볼륨은 테스트에 사용하지 않았다.
