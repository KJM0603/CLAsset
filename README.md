# 클라셋 (Classet)

> 투자 개념 학습과 포트폴리오 리허설을 연결하는 투자 학습 서비스

## TEAM 영사구이

| 역할 | 이름 |
| --- | --- |
| 팀장 | 박윤진 |
| 팀원 | 유선경, 최동욱, 서현식, 신다현, 이정훈 |

## 서비스 소개

클라셋은 투자 초보자가 자신의 수준을 확인하고 핵심 개념을 학습한 뒤, 주식·채권·금·현금 네 자산으로 포트폴리오 전략을 구성하고, 과거 데이터 기반의 결과와 위험을 해석하며 전략을 반복적으로 개선하는 **학습형 포트폴리오 리허설 서비스**입니다.

```
사용자 수준 확인 → 핵심 개념 학습 → 전략 구성 → 과거 데이터 기반 리허설
→ 결과와 위험 확인 → 경제적 맥락 해석 → 전략 수정 및 재실행
```

서비스는 정답이나 최적 전략을 제시하지 않습니다. 사용자가 자신의 선택과 결과 사이의 관계를 이해하고 스스로 판단 기준을 형성하도록 돕는 데 집중합니다.

## 핵심 기능

| 기능 | 설명 |
| --- | --- |
| 성향·지식 테스트 | 상황 제시형 테스트 하나로 현재 투자 성향과 지식 수준을 함께 판별. 결과는 표시로 끝나며 다른 화면에 영향을 주지 않음 |
| 단계형 학습 | Chapter 1 투자 기초 개념 → Chapter 2 단순화된 시장에서 자산 배분 → Chapter 3 실제 과거 상황에서 전략 확정 |
| 포트폴리오 리허설 | 기간과 자산별 금액을 설정해 과거 데이터 기반으로 성과·최대 낙폭·가치 변화 확인 |
| 경제 이슈 해석 | 주요 변동 구간과 겹치는 AI 검수 통과 경제 이슈, 자산별 영향 정보 제공 |
| 마이 포트폴리오 보관함 | 결과 화면에서 설정·결과·비교를 한 세트로 저장하고 마이페이지에서 비교 |

지원 자산은 **주식 · 채권 · 금 · 현금** 네 가지입니다.

## 폴더 구조

```
S15P21A607
├── Front    프론트엔드 (React + Vite)
├── Back     백엔드 (Spring Boot)
├── Infra    인프라 및 배포 (compose, nginx, Jenkins, 모니터링, SonarQube, 운영 스크립트, docs)
├── AI       AI 서버(FastAPI) 및 데이터 파이프라인(PySpark)
└── CONVENTION.md
```

## 기술 스택

| 영역 | 기술 | 버전 |
| --- | --- | --- |
| 프론트엔드 | TypeScript, React, Vite, Tailwind CSS, shadcn, Base UI, Recharts, date-fns, Lucide | Node 22 LTS, React 19, Vite 7 |
| 백엔드 | Java, Spring Boot, Spring Security(JWT), JPA, Flyway | Java 21, Spring Boot 3.5.x |
| 데이터베이스 | PostgreSQL | 17 |
| AI 서버 | Python, FastAPI, SSAFY GMS API (오프라인 파이프라인 안에서만 사용) | Python 3.12 |
| 데이터 파이프라인 | Hadoop 싱글노드(HDFS·YARN), PySpark | Hadoop 3.5.0, PySpark 4.1.3, Java 17 (데이터 서버 호스트) |
| 인프라 | AWS EC2 2대(서비스/데이터), Docker Compose, nginx, Jenkins(배포 잡·MR 검증 잡), Let's Encrypt | nginx 1.30.4 |
| 모니터링 | Prometheus, Grafana(알림 → Mattermost), node-exporter, Blackbox exporter, cAdvisor, postgres_exporter, Loki, Alloy, 데이터 서버의 서비스 서버 바깥 감시 | Prometheus 3.14.0, Grafana 13.0.8, Loki 3.7.8 |
| 코드 품질 | Husky, commitlint, ESLint (로컬 커밋) / JUnit + JaCoCo, Trivy, SonarQube (배포 잡) / gitleaks (MR 검증 잡) | Trivy 0.74.0, gitleaks 8.30.1, SonarQube 26.9 Community |

버전 열은 목표값이며 각 파트 초기 설정 시 호환성을 확인해 확정합니다. 요약 기준은 [Infra/docs/03-개발환경-가이드.md](./Infra/docs/03-개발환경-가이드.md) §1이며, 파트별 설정 파일이 생기면 그 파일이 정본입니다.

## 개발 환경 주의사항 (전원 필독)

처음 clone 했으면 [Infra/docs/03-개발환경-가이드.md](./Infra/docs/03-개발환경-가이드.md)를 먼저 읽습니다. 요약은 아래와 같습니다.

**공통**

- 루트에서 `npm install` 1회 → 커밋 검사 훅 활성화. 커밋 메시지는 `type(S15P21A607-티켓): 내용`.
- 새 환경변수를 코드에 추가하면 같은 커밋에서 `Infra/.env.example`에도 추가합니다. 빠지면 커밋 검사(pre-commit)와 배포 3단계 환경변수 검사(`Infra/scripts/check-env.sh`)에서 막힙니다.
- `.env`, `*.pem`, `.htpasswd`, 데이터 파일(`*.csv`, `*.parquet`)은 커밋하지 않습니다.
- 로컬 DB는 `docker compose -f Infra/docker-compose.yml -f Infra/docker-compose.dev.yml up -d` (PostgreSQL이 `127.0.0.1:15432`).

**백엔드**

- 스키마는 Flyway 마이그레이션 파일로만 바꿉니다. 이미 병합된 파일은 수정 금지. JPA `ddl-auto=validate`.
- 설정값은 `@ConfigurationProperties` + `@Validated`로 모으고, 환경변수 누락 시 기동 실패가 정상입니다.
- `/actuator/health`를 노출합니다(배포 헬스체크). API는 `/api/...`, 인증은 `Authorization: Bearer` 헤더.

**프론트엔드**

- 빌드 산출물은 EC2 nginx가 도메인 루트에서 정적 서빙합니다. API는 상대 경로 `/api/...`로만 호출합니다(로컬은 Vite proxy).
- 반응형 단일 웹앱. 모바일·데스크톱 기능 동등 (명세서 §7).
- BE 준비 전에는 [개발환경 가이드 §6](./Infra/docs/03-개발환경-가이드.md)의 합의 포맷으로 mock을 만들어 진행합니다.

**AI / 데이터**

- 데이터 서버에서만 실행합니다. 서비스 서버는 AI 서버를 호출하지 않습니다.
- 산출 데이터셋은 버전 파일명 + checksum. 서비스 DB에 직접 쓰지 않고 검증 스크립트를 거쳐 적재합니다.

**서버**

- EC2에 접속하는 사람은 [Infra/docs/02-EC2-운영-주의사항.md](./Infra/docs/02-EC2-운영-주의사항.md)를 반드시 읽습니다. 22번 포트 차단·UFW disable·공개키 삭제는 복구 불가입니다.
- 열린 포트는 서비스 서버 22·80·443, 데이터 서버 22(9100은 서비스 서버에서만)뿐입니다. 관리 화면은 nginx 경로 `/jenkins/`·`/grafana/`·`/sonar/`로만 들어갑니다(호스트 포트 없음).
- dev에 병합하면 Jenkins(`classet-deploy`)가 운영에 자동 배포합니다. dev로 가는 MR은 검증 잡(`classet-verify`: 테스트·마이그레이션 번호·비밀값 검사)을 통과해야 병합되고, 마이그레이션·백필이 바뀐 배포는 인프라 담당이 승인해야 나갑니다. 자세한 흐름은 [Infra/docs/01-인프라-아키텍처.md](./Infra/docs/01-인프라-아키텍처.md) §5입니다.

## 협업 컨벤션

브랜치 전략, 커밋 메시지, PR 규칙, Husky 기반 자동 검사 등 모든 협업 규칙은 [CONVENTION.md](./CONVENTION.md)를 따릅니다.

레포를 clone한 뒤 루트에서 `npm install`을 실행하면 커밋 검사 훅이 활성화됩니다.
