# Veil 프로젝트 인프라 아키텍처 정리 (학습·복습용)

> SSAFY 공통 프로젝트 **Veil** (팀 S15P11A607)에서 인프라 담당으로 구성한 내용을 복습용으로 정리한 문서.
> 원본 소스: `S15P11A607/veil-infra/` (compose, nginx, jenkins, monitoring 설정 + docs/infra.md 2,100줄 운영 기록)
> 작성일: 2026-09-01

---

## 1. 프로젝트 요약

| 항목 | 내용 |
|---|---|
| 서비스 | Veil — WebRTC 기반 화상회의 서비스 (실시간 자막 STT, 화이트보드, 프로필 이미지 업로드 등) |
| 배포 환경 | AWS EC2 1대 (`i15a607.p.ssafy.io`), Ubuntu + Docker |
| 스택 | Spring Boot(veil-api) / React+Vite(veil-app) / MySQL 8.4 / Redis 7 / LiveKit v1.13.4 (WebRTC SFU) |
| CI/CD | Jenkins (도커 컨테이너로 운영, GitLab webhook 트리거) |
| 모니터링 | Prometheus + Grafana + Loki + Promtail + cAdvisor + node-exporter + blackbox-exporter |
| 외부 개방 포트 | 80, 443 (nginx) / 7881 TCP, 7882 UDP (LiveKit 미디어 전용) / 22 (SSH) |
| 레포 구조 | 모노레포 1개. `veil-api`(BE) / `veil-app`(FE) / `veil-infra`(인프라) 폴더 분리, 파트별 브랜치 → master 머지 |

**한 문장 요약**: EC2 한 대 위에 모든 것을 도커 컨테이너로 올리고, **nginx 하나만 바깥에 노출**한 뒤, GitLab push → Jenkins가 서버 안에서 직접 빌드·교체 배포하는 구조.

---

## 2. 전체 아키텍처

```
                        [ 사용자 브라우저 ]
                               |
                     https://i15a607.p.ssafy.io
                               |
    ==================== EC2 서버 (UFW 방화벽) ====================
    |   열린 포트: 22(SSH), 80(리다이렉트 전용), 443(웹)              |
    |             7881/tcp, 7882/udp (LiveKit 미디어)              |
    |                                                             |
    |   +----------------- Docker (veil-net) -----------------+   |
    |   |                                                     |   |
    |   |   [nginx]  <-- 유일한 외부 노출 지점 (80/443)          |   |
    |   |     |-- /          -> FE 정적 파일 (React dist)       |   |
    |   |     |-- /api       -> backend:51750                 |   |
    |   |     |-- /ws        -> backend:51750 (WebSocket)     |   |
    |   |     |-- /livekit/  -> livekit:7880 (시그널링 WS)      |   |
    |   |     |-- /jenkins   -> jenkins:8080 (+ basic auth)   |   |
    |   |     |-- /grafana/  -> grafana:3000 (변수 proxy_pass) |   |
    |   |                                                     |   |
    |   |   [backend]  Spring Boot   (호스트 포트 없음)          |   |
    |   |   [mysql]    8.4           (호스트 포트 없음)          |   |
    |   |   [redis]    7             (호스트 포트 없음)          |   |
    |   |   [livekit]  WebRTC SFU    (7881/tcp, 7882/udp만)   |   |
    |   |   [jenkins]  CI/CD         (호스트 포트 없음)          |   |
    |   |   + 모니터링 7종 (별도 compose, 포트 발행 0개)          |   |
    |   +-----------------------------------------------------+   |
    |                                                             |
    |   미디어(영상·음성)는 nginx를 거치지 않고                        |
    |   브라우저 -> 7882/udp (막히면 7881/tcp) -> livekit 직행        |
    ===============================================================
                               ^
                               | webhook
                          [ GitLab 레포 ]  <-- git push -- [ 팀원 PC ]
```

- FE는 컨테이너가 아니다. Jenkins가 빌드한 `dist`를 호스트 `/home/ubuntu/veil-www`에 복사하고 nginx가 정적 서빙한다.
- 컨테이너 간 통신은 `veil-net` 브리지 네트워크에서 **컨테이너 이름 = 주소** (backend가 DB에 붙는 주소가 `localhost`가 아닌 `mysql`인 이유).

---

## 3. 핵심 설계 결정과 이유

설명할 때는 "무엇을 했다"보다 **"왜 그렇게 했다"**가 중요하다.

### 결정 1. 진입점을 nginx 하나로 통일
- MySQL, Redis, Jenkins, backend 전부 호스트 포트를 열지 않음 → 외부에서 직접 접근할 방법 자체가 없음.
- 지킬 문이 하나면 보안 관리가 단순해진다. SSAFY의 "필요 최소 포트만 개방" 지침에도 부합.
- Jenkins조차 `/jenkins` 경로 프록시로 접근. 대가: 경로 프록시를 쓰면 Jenkins가 자기 주소를 루트로 착각해 링크가 깨지므로 `JENKINS_OPTS: --prefix=/jenkins`로 자기 위치를 알려줘야 한다. (Grafana도 동일하게 `GF_SERVER_ROOT_URL` + `GF_SERVER_SERVE_FROM_SUB_PATH=true` 짝 설정)

### 결정 2. 이미지 레지스트리 없이 서버에서 직접 빌드
- 일반적 구조(CI가 이미지를 레지스트리에 push → 서버가 pull) 대신, Jenkins가 서버 안에서 `docker build` 후 바로 `up -d`.
- 이유: 서버가 1대뿐. 빌드하는 곳과 실행하는 곳이 같은 기계인데 중간 저장소는 공정만 늘린다. 서버가 늘어나면 그때 레지스트리 도입.
- 이미지 이름은 로컬 빌드 이름 그대로: `veil-backend:${BACKEND_TAG:-latest}`.

### 결정 3. 설정과 비밀값의 분리 (환경변수 주입)
- 코드에는 환경변수 **이름**만 있고, 실제 값은 서버의 `.env`에만 존재. compose가 컨테이너에 주입.
- 레포에는 `.env.example` 템플릿만 커밋. 같은 코드가 로컬(localhost DB)과 서버(컨테이너 DB)에서 모두 돈다.

### 결정 4. 모노레포 + 폴더 분리 + 변경 감지 배포
- 팀 레포 1개 제약 → 폴더로 경계를 나누고, Jenkins가 `git diff`로 **변경된 폴더만 골라 빌드** → 레포 분리와 같은 효과.

### 결정 5. LiveKit 미디어만 포트 개방, UDP는 단일 포트로 고정
- WebRTC 미디어는 HTTP가 아니라 nginx로 프록시 불가. 시그널링만 `/livekit` 프록시, 미디어는 7881/tcp·7882/udp 직접 개방 (결정 1의 유일한 예외).
- LiveKit 기본값(UDP 50000-60000 범위)을 그대로 두면 docker-proxy가 포트마다 프로세스를 띄워 서버가 못 버팀 → **단일 포트(7882) 모드**로 고정.
- 단일 포트 덕에 host 네트워크 없이 bridge에 남을 수 있고, nginx가 컨테이너 이름으로 시그널링을 프록시하는 구조가 유지됨.
- bridge의 대가: LiveKit이 자기 사설 IP(172.x)만 보므로 `use_external_ip: true`로 STUN을 통해 공인 IP를 알아내게 해야 함. 빠지면 ICE 후보에 사설 IP가 실려 미디어가 절대 안 붙는다.

### 결정 6. UDP 차단 망은 클라이언트 측 Cloudflare TURN으로 우회
- SSAFY 교육망은 UDP 전면 차단 + 7881/tcp도 차단 → 시그널링(443)만 붙고 미디어가 안 붙는 증상.
- 해결: 서버(SFU)는 그대로 두고 **클라이언트 쪽 TURN** 도입.
  ```
  브라우저 --TLS 443--> Cloudflare TURN --UDP 7882--> EC2 LiveKit
  ```
- TURN 자격증명은 백엔드가 마스터 키(`LIVEKIT_TURN_KEY_ID`/`LIVEKIT_TURN_API_TOKEN`)로 **단기 발급**해 join 응답의 `iceServers`에 실어 내림. 마스터 키는 브라우저로 나가지 않는다.
- 브라우저는 2단계 접속: 1차 전체 후보 10초(열린 망은 0.3초에 끝) → 실패 시 2차 `iceTransportPolicy: relay` 20초. UDP가 조용히 드롭되는 망에서 UDP 후보가 타임아웃 예산을 다 먹는 문제를 애플리케이션 레벨 재시도로 해결.
- LiveKit 내장 TURN(443 공유)을 안 쓴 이유: 도메인이 하나뿐이라 SNI로 nginx와 443을 나눠 쓸 수 없음.

---

## 4. Docker Compose — 3파일 레이어링

```
docker-compose.yml             공통 정의 (mysql, redis, 네트워크, 로그 상한)
docker-compose.dev.yml         로컬용 오버라이드. DB 포트를 127.0.0.1로만 개방
docker-compose.prod.yml        서버 전용. nginx + backend + livekit + jenkins
docker-compose.monitoring.yml  모니터링 스택 (의도적으로 완전 분리)
```

- 서버 배포: `docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d`
- 같은 공통 정의를 로컬·서버가 재사용하고 **차이만 오버라이드**.
- backend는 base가 아니라 prod에만 정의 — 로컬은 IDE bootRun + mysql/redis 조합이라, base에 두면 로컬에서 이미지가 없어 `up`이 실패하기 때문.

### 기억할 만한 세부 설정

**MySQL healthcheck — "떴다"와 "받는다"는 다르다**
```yaml
depends_on:
  mysql:
    condition: service_healthy   # 리스트 형식(- mysql)은 컨테이너 시작만 보장
```
- healthcheck는 `mysqladmin ping -h 127.0.0.1`로 **TCP**를 검사. `-h localhost`(유닉스 소켓)로 하면 초기화 중인 임시 서버를 healthy로 오판한다.
- 비밀번호는 인자가 아닌 `$$MYSQL_ROOT_PASSWORD` 참조 — 인자로 주면 프로세스 목록에 평문 노출. `$$`는 compose 변수 치환을 피하는 이스케이프.
- `start_period: 60s` — 첫 기동(데이터 디렉터리 생성)의 실패는 retries에 세지 않음.
- healthcheck와 `condition`은 **짝**이다. 한쪽만 있으면 효과가 없다.

**로그 상한** — `json-file` 드라이버는 기본이 무제한. `max-size: 10m / max-file: 3`을 YAML 앵커로 전 컨테이너에 적용. 단, 컨테이너 **생성 시점에 확정**되는 속성이라 이미 도는 컨테이너에는 재생성해야 반영된다.

**볼륨으로 지킨 것들**
- `mysql_data`: DB 데이터. 컨테이너 재생성에도 유지.
- `jenkins_home`: Jenkins 잡·플러그인·설정 전부.
- `/home/ubuntu/veil-uploads/profile-images`: DB 밖에 남는 유일한 사용자 데이터. 이 마운트가 없으면 배포마다 업로드 이미지가 전부 사라진다 — 배포 직후엔 정상으로 보이고 **다음 배포에서야 드러나는** 종류의 사고.

**환경변수 이중 URL 분리**
- `LIVEKIT_SERVER_URL=http://livekit:7880` (백엔드→SFU 내부 API 호출용)
- `LIVEKIT_CLIENT_URL=wss://.../livekit` (브라우저에 돌려줄 주소)
- 하나로 합치면 서버 호출이나 브라우저 접속 중 하나가 반드시 깨진다.

---

## 5. nginx 리버스 프록시 설계

### 경로 라우팅
| 경로 | 대상 | 비고 |
|---|---|---|
| `/` | 정적 파일 (React dist) | `try_files $uri $uri/ /index.html` — SPA 라우팅 |
| `/api` | backend:51750 | 업로드 상한, SSE 타임아웃 (아래) |
| `/ws` | backend:51750 | WebSocket 업그레이드 헤더 필수 |
| `/livekit/` | livekit:7880/ | 끝 슬래시로 프리픽스 제거 |
| `/jenkins` | jenkins:8080 | nginx basic auth 이중 인증 |
| `/jenkins/project/` | jenkins:8080 | webhook 수신용, basic auth 예외 (Secret token으로 검증) |
| `/grafana/` | grafana:3000 | resolver + 변수 proxy_pass |

### 배운 함정들

**① upstream 이름은 기동/reload 시점에 DNS 해석된다**
- backend 컨테이너가 없으면 nginx **기동 자체가 실패** → compose `depends_on`으로 기동 순서 강제.
- backend가 재배포되어 IP가 바뀌면 nginx가 옛 IP를 물고 502 → 파이프라인이 배포 후 `nginx -s reload`를 반드시 실행.
- Grafana는 수동 기동이라 없을 수 있음 → `resolver 127.0.0.11 valid=10s` + **변수 proxy_pass**로 해석을 요청 시점으로 미룸. 부재 시 그 경로만 502, 본 서비스 무영향.

**② client_max_body_size — 작은 쪽이 상한이 된다**
- 미설정 시 nginx 기본 1MB. 백엔드가 2MB를 허용해도 nginx에서 413으로 잘려 **backend 로그에 아무것도 안 남는** 유형의 사고. 백엔드 `max-request-size`와 같은 값(4M)으로 맞춤.

**③ 타임아웃은 경로별로 다르게**
- `/api`: `proxy_read_timeout 1900` — SSE(자막 스트림)가 기본 60초에 잘리는 것 방지. SseEmitter가 30분에 스스로 닫으므로 1900이면 충분. 86400으로 올리지 않는 이유: 다른 모든 /api 요청의 행(hang) 유지 시간까지 45배가 되므로.
- `/ws`, `/livekit/`: read/send 모두 86400 — 회의가 길어도 안 끊기게. **send** 타임아웃도 올려야 오디오 업링크가 안 끊긴다.

**④ basic auth 프록시 시 Authorization 헤더 제거**
- `proxy_set_header Authorization ""` — 안 지우면 Jenkins가 nginx basic auth 헤더를 자기 인증으로 해석해 401 루프.

**⑤ HTTPS**
- Let's Encrypt + 호스트 certbot 타이머 자동 갱신, deploy-hook으로 nginx 자동 reload.
- 인증서는 호스트 `/etc/letsencrypt`를 ro 마운트. 80 포트는 ACME 챌린지 + 301 리다이렉트 전용.
- WebRTC는 https가 아니면 브라우저가 카메라·마이크를 차단하므로 화상 테스트 전 필수였다.

---

## 6. CI/CD — Jenkins 파이프라인

### 구조적 특징
- Jenkins 자체가 컨테이너. 공식 이미지에 docker가 없어 **docker cli + compose + buildx 플러그인을 얹은 커스텀 이미지** 사용.
- 컨테이너 안에 도커를 또 설치(DinD)하지 않고 **호스트 `/var/run/docker.sock`을 마운트** — Jenkins 안에서 docker 명령을 치면 실제로는 호스트 도커가 일한다.
- 서버 레포를 **호스트와 같은 경로**(`/home/ubuntu/S15P11A607`)로 마운트 — compose의 상대경로 마운트를 호스트 도커가 해석하므로 경로가 어긋나면 엉뚱한 곳을 마운트하게 됨.

### 파이프라인 흐름 (Jenkinsfile)

```
1. 서버 레포 동기화     git fetch + checkout -f + reset --hard (pull 대신 강제 일치)
2. 변경 감지           git diff로 veil-api/ veil-app/ veil-infra/ 판별
                       (veil-infra/docs/ 는 제외 — 문서 한 줄에 통화 끊기는 대가 방지)
3. 환경변수 검증        check-env.sh — 빌드 전에 먼저 (실패할 배포에 30초 안 씀)
4. LiveKit 배포+헬스체크  backend보다 먼저 (nginx가 두 upstream을 다 찾아야 하므로)
5. 빌드 (병렬)          BE 이미지 빌드(112초) ∥ FE node 컨테이너 빌드(52초)
6. 백엔드 배포          up -d backend + nginx reload
7. 백엔드 헬스체크       /actuator/health, 2초 간격 최대 120초
8. 옛 이미지 정리        헬스체크 통과 후에만, SHA 태그 최근 5개 유지
9. 프론트엔드 배포       dist → /home/ubuntu/veil-www 교체 (BE 헬스체크 뒤에!)
post: 실패/노란불만 Mattermost 알림 (성공 알림은 곧 무시되므로 안 보냄)
```

### 설계 판단 포인트

**병렬화는 "빌드까지만", 교체는 순차**
- FE 정적 파일 교체를 BE 헬스체크 **뒤에** 둬야 "BE가 실패하면 화면도 그대로"가 유지된다. dev→master 종합 머지로 FE/BE를 함께 올리는 팀이라, 새 FE가 옛 BE API를 부르는 조합은 실제로 깨지는 조합.
- 부수 효과로 원자성 강화: parallel 한쪽이 실패하면 전체 실패 → FE 빌드가 깨지면 BE도 교체 안 됨.

**롤백 수단: 이미지 SHA 태그**
- `latest` + `커밋SHA` 이중 태그. 롤백은 `.env`의 `BACKEND_TAG` 한 줄 수정 + `up -d backend`로 끝 (태그가 없던 시절엔 "커밋 되돌려 재빌드" 3분+가 유일한 방법이었다).
- 이미지 정리는 `image prune` 금지(다른 잡의 이미지까지 지움) — veil-backend의 옛 SHA 태그로만 한정, 현재 사용 중인 태그는 제외.

**환경변수 드리프트 감지**
- 서버 `.env`는 gitignore 대상이라 `reset --hard`가 안 건드림 → 코드만 최신이 되고 .env는 옛 상태로 남는 구조적 드리프트.
- 대부분 변수는 기본값이 있어 기동·헬스체크는 통과 → 누락이 **"기능만 조용히 꺼진 배포 성공"**으로 나타남. check-env.sh가 이를 배포 실패(rc=1) 또는 UNSTABLE(rc=2)로 바꾼다.
- 스크립트는 키 이름만 다뤄서 로그에 비밀값이 안 남는다.

**시크릿 취급**
- Mattermost webhook URL은 Jenkins credential로만 주입. Groovy 보간(`"${VAR}"`)이 아닌 셸 변수(`$VAR`)를 쓰는 이유 — Groovy 보간은 시크릿이 프로세스 인자에 노출된다.
- 알림 curl 실패는 삼킨다(`|| echo`) — 알림은 부가 기능이라 Mattermost 장애가 배포 판정을 바꾸면 안 된다.

**bind mount 내용 변경은 `up -d`로 반영 안 된다**
- `livekit.yaml` 내용만 바뀐 배포가 조용히 no-op가 된 사고(#29). compose는 *정의* 변경만 재생성 사유로 본다 → 변경 감지에서 `livekit/` 경로 변경 시에만 `--force-recreate`. 매번 안 붙이는 이유: 재생성은 진행 중인 통화를 끊는다.

**buildx 부재 사고**
- 빌드는 호스트가 아니라 Jenkins **컨테이너 안**에서 돈다. 호스트에 buildx가 있어도 컨테이너에 없으면 레거시 빌더로 폴백 → gradle 60초짜리 빌드가 110초로. 커스텀 이미지에 `docker-buildx-plugin` 추가로 해결.
- Jenkinsfile에 빌더 플래그를 박지 않는 이유: 커밋과 컨테이너 재생성 사이 시차 동안 "알 수 없는 옵션"으로 배포가 죽는다.

**파이프라인 검증 인프라**
- `Jenkinsfile.sandbox`: 실배포와 격리된 실험용 잡 (A/B 측정은 같은 캐시 상태 회차끼리만 비교).
- `Jenkinsfile.verify`: dev 브랜치 검증 잡 + 서버 레포 무변조 확인.
- 배포 시간 실측 문화: 최적화 전후를 항상 숫자로 남김 (BE 빌드 112.7초, FE 52초 등).

---

## 7. 모니터링 스택

### 구성 (7 컨테이너, 발행 포트 0개)
| 컨테이너 | 역할 |
|---|---|
| Prometheus | 메트릭 수집·저장 (retention 15d로 디스크 상한) |
| Grafana | 대시보드 + 알림 (Mattermost로 발송), `/grafana` 서브패스 |
| Loki + Promtail | 로그 수집. Promtail은 docker.sock으로 컨테이너 자동 발견 |
| node-exporter | 호스트 메트릭 |
| cAdvisor | 컨테이너별 리소스 메트릭 |
| blackbox-exporter | 합성 체크(외부 관점 HTTP 프로브) |

### 설계 판단
- **본 서비스 compose와 파일 분리**: 배포 파이프라인이 파싱하는 파일에 넣으면 모니터링 쪽 문법 오류가 본 서비스 배포까지 깨뜨림. 별도 파일이면 피해 반경 0.
- 네트워크는 `external: true`로 본 서비스 것에 얹음 — 본 서비스가 없으면 up이 실패하는 게 **올바른** 동작 (수집 대상이 없으므로).
- `${GRAFANA_ADMIN_PASSWORD:?}` 필수 문법 — 누락 시 admin/admin으로 조용히 뜨는 대신 기동 즉시 실패를 택함. 웹훅 URL도 동일(알림이 조용히 죽는 건 "알림 없는 것"보다 나쁨).
- **화이트박스 + 블랙박스 조합**: 내부 상태를 보는 계층들만으로는 "컨테이너는 다 살아있는데 nginx 배선·인증서·FE 산출물이 죽은 상태"를 못 잡는다. blackbox-exporter가 사용자 입장에서 실제 요청을 던지는 유일한 층.
- **cAdvisor는 containerd 소켓에 직결**: 이 서버의 도커는 containerd 이미지 스토어라 cAdvisor의 도커 연동이 실패(구식 overlay2 경로 가정). docker.sock을 일부러 마운트하지 않고 containerd에 직결, 컨테이너 식별은 image 라벨로.

---

## 8. 보안 조치

- UFW + AWS 보안그룹 **양쪽** 관리 (포트 하나 열려면 둘 다 필요).
- 외부 개방: 22, 80, 443, 7881/tcp, 7882/udp뿐. 서버에 기본 설치돼 있던 Gerrit용 Apache(8989)도 정지·폐쇄.
- DB·Redis·Jenkins·backend는 호스트 포트 자체가 없음.
- 비밀값은 서버 `.env`에만. 레포에는 `.env.example`만 커밋.
- Jenkins 이중 방어: nginx basic auth(브루트포스·pre-auth 취약점을 nginx 선에서 차단) + Jenkins 자체 로그인. `.htpasswd`는 서버에만 존재.
- webhook 경로만 basic auth 예외, 대신 GitLab Secret token으로 검증.
- MySQL healthcheck 비밀번호를 프로세스 인자에 안 남김, Jenkins credential은 셸 변수로만 참조 — **평문 노출 경로를 일관되게 차단**.
- 알고도 미룬 것(트레이드오프 기록): Jenkins root 실행(교육용 단일 서버라 단순함 선택), Redis 인증 없음(내부 네트워크 전용), 무중단 배포 없음(규모상 감수).

---

## 9. 트러블슈팅 사례 모음 (배운 것)

실제로 겪고 문서에 남긴 사고들. **"증상이 조용한 사고"**가 반복 주제다.

| 사례 | 원인 | 교훈 |
|---|---|---|
| 배포 잡이 자기가 만든 로컬 변경에 막힘 (#23) | `checkout`이 dirty 워킹트리를 거부해 `reset --hard`에 도달 못 함 | 복구 명령이 복구 대상에 막히는 구조를 조심. `checkout -f` |
| livekit.yaml 변경이 조용히 no-op (#29) | bind mount **내용**은 compose 재생성 사유가 아님 | 내용 변경 감지 시에만 `--force-recreate` |
| 빌드가 60초인데 110초 걸림 | Jenkins 컨테이너 안에 buildx 없어 레거시 빌더 폴백 | 빌드는 컨테이너 안에서 돈다. 호스트 도구 ≠ 컨테이너 도구 |
| 업로드 실패인데 backend 로그가 깨끗 | nginx `client_max_body_size` 기본 1MB에서 413 | 프록시 계층의 상한은 백엔드와 짝으로 맞춘다 |
| 자막(STT)이 죽어 있었음 | nginx `/ws` 프록시 블록 누락 + `@EnableScheduling` 부재 | WebSocket은 Upgrade 헤더 없으면 **조용히** 실패 |
| 콜드 부팅 시 backend 크래시 루프 | `depends_on`은 "컨테이너 시작"만 보장 | healthcheck + `condition: service_healthy` 짝 |
| 기능만 꺼진 "성공한 배포" | .env 드리프트 (reset --hard가 .env를 안 건드림) | 파이프라인에 환경변수 검증 스테이지 |
| TURN 키 누락 시 미디어 무증상 실패 | iceServers 없이 응답 → 망 차단과 증상이 동일 | 필수 변수는 compose에 명시해 요구사항을 드러냄 |
| 헬스체크 허위 실패 | mysql 콜드 부팅(60s)과 배포가 겹침 | 게이트 타임아웃은 의존 서비스 부팅까지 감안(120s) |
| 프로필 이미지가 다음 배포에서 소실 | 볼륨 마운트 누락 | 컨테이너 밖에 남아야 할 데이터를 먼저 식별 |

---

## 10. 복습 포인트 (면접·발표 대비 Q&A)

**Q. 컨테이너인 Jenkins가 어떻게 다른 컨테이너를 빌드하나?**
호스트 docker.sock을 마운트해 호스트 데몬을 빌려 쓴다(DooD). DinD보다 단순. 공식 이미지엔 docker cli가 없어 커스텀 이미지로 추가.

**Q. Jenkins가 죽으면 서비스도 죽나?**
아니다. Jenkins는 배포 시에만 일하는 별개 컨테이너. 반대로 서비스 재배포도 Jenkins에 영향 없음.

**Q. 왜 이미지 레지스트리를 안 썼나?**
서버 1대라 빌드처=실행처. 중간 저장소는 공정만 늘림. 스케일아웃 시 도입하면 된다 — "지금 필요한 만큼만" 원칙.

**Q. DB 데이터는 재배포하면 날아가나?**
아니다. 도커 볼륨(mysql_data)에 저장. 컨테이너는 소모품, 데이터는 볼륨 — 이 분리가 컨테이너 운영의 기본.

**Q. 서버가 한 대인데 장애 나면?**
규모상 감수한 리스크. 대신 구성 전체가 코드로 레포에 있어 새 서버에서 재현 가능(IaC). 단 UFW 규칙, .env 실제 값, 인증서는 서버에만 있어 수동 재구성 필요 — **IaC의 커버리지 한계까지 인지하고 문서화**한 것이 포인트.

**Q. WebRTC에서 인프라적으로 가장 어려웠던 것은?**
① UDP 포트 범위 → 단일 포트 고정(docker-proxy 폭발 방지), ② bridge 네트워크 + `use_external_ip`(STUN), ③ UDP 차단 망 대응 — 서버는 안 건드리고 클라이언트 측 Cloudflare TURN + 2단계 ICE 접속으로 해결. 미디어/시그널링 경로 분리(시그널링만 nginx 경유)를 이해하는 것이 핵심.

**Q. 배포 안정성을 위해 무엇을 했나?**
변경 감지 선택 배포 → 환경변수 사전 검증 → 헬스체크 게이트 → 통과 후에만 옛 이미지 정리 → SHA 태그 롤백 수단 → 실패 시 Mattermost 알림 → FE 교체를 BE 헬스체크 뒤에 배치(반쪽 배포 방지).

---

## 11. 다시 한다면 (개선 여지)

당시 문서에 스스로 남긴 한계 + 복기.

- **UFW·인증서·.env가 코드 밖**: 셋업 스크립트나 Ansible로 서버 프로비저닝까지 코드화하면 재현 갭이 사라진다.
- **무중단 배포 없음**: `up -d` 교체 시 수 초 다운타임. blue-green이나 `--wait` + 이중 컨테이너로 개선 가능.
- **Jenkins root + docker.sock = 사실상 호스트 root**: 운영이라면 docker 그룹 GID 매칭, 또는 rootless / 별도 빌드 에이전트.
- **Redis 인증 없음**: 내부 전용이라 미뤘지만 `requirepass`는 붙이는 게 맞다.
- **기본 포트 유지**(MySQL 3306 등): 호스트 미개방이라 실질 위험은 낮다고 판단했으나 지침과는 어긋남.
- 서버 1대 전제가 무너지면: 레지스트리 도입, 컨테이너 오케스트레이션(k8s/Swarm), LB 뒤 다중 인스턴스로 재설계.

---

## 12. 원본 파일 맵 (다시 찾아볼 때)

```
S15P11A607/veil-infra/
├── docker-compose.yml              공통 정의 + mysql healthcheck 주석
├── docker-compose.prod.yml         서버 구성 전체 (각 결정의 이유가 주석에)
├── docker-compose.monitoring.yml   모니터링 분리 이유 주석
├── nginx/conf.d/default-https.conf 프록시 함정들 주석 (DNS, 타임아웃, body size)
├── jenkins/Dockerfile              DooD 구조 + buildx 사연
├── jenkins/Jenkinsfile             파이프라인 전체 (스테이지 순서의 이유)
├── jenkins/check-env.sh            .env 드리프트 감지
├── livekit/livekit.yaml            SFU 설정 (단일 UDP 포트, use_external_ip)
├── docs/infra.md                   운영 기록 2,100줄 — 사건·실측·판단의 정본
├── docs/security.md                보안 점검 및 위협 모델 (Jenkins가 급소인 이유)
└── docs/veil-infra-아키텍처-설명.md   구조 설명용 (이 문서의 원형)
```
