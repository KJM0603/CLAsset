# SonarQube (S15P21A607-216)

무료 Community Build로 dev 한 브랜치의 BE·FE 정적 분석을 모은다. MR 분석·병합 차단에는 사용하지 않는다. Jenkins가 서비스 배포와 배포 기록을 마친 뒤 참고용으로 분석한다. 분석 실패·품질 기준 미달·시간 초과는 Jenkins 10a 단계만 UNSTABLE(노란색)로 표시하고 빌드 결과·GitLab `deploy` 상태·릴리스 조건은 바꾸지 않는다. 팀 알림도 따로 가지 않으므로 결과는 `/sonar/`의 분석 시각과 10a 단계 로그로 확인한다. 10a의 경고는 배포 기록(`latest.json`의 `warnings`)에도 남는다. 토큰이 없으면 분석만 건너뛴다. 2노드 Spark 작업 중(서비스 서버에 `classet-nm` 컨테이너가 떠 있을 때)에도 건너뛴다. 분석이 테스트를 다시 돌려 CPU 2개·메모리 3GB를 몇 분 쓰기 때문이다. 반대로 분석이 도는 중에는 `Infra/hadoop-nm/nm-ctl.sh start`가 2노드 작업 시작을 거부한다(분석 컨테이너 `classet-sonar-scan-*`를 본다). 분석 출력은 `/home/ubuntu/jenkins-work/sonar-scan-log.*`에 잠시 남았다가 끝나면 지워진다.

## 구성과 범위

- `compose.yml`: SonarQube `26.9.0.129388-community`, 전용 PostgreSQL 17. 서비스 DB와 계정·볼륨·네트워크를 공유하지 않는다. SonarQube만 `classet-net`에 연결하고 호스트 포트는 열지 않는다.
- SonarQube 메모리 상한 3GB·CPU 2, 전용 DB 512MB. 분석 컨테이너도 3GB·CPU 2로 제한한다. 사용량 실측과 상한은 다르다.
- nginx `/sonar/`: 기존 운영자 basic auth 뒤에서 SonarQube 로그인을 사용한다. API 토큰을 사용하는 scanner는 내부 URL로 접속한다.
- `Back/build.gradle`: SonarScanner for Gradle `7.5.0.8588`. 앱·계산 엔진 Java, FE `src` 분석. 앱 JaCoCo XML만 가져온다. FE·계산 엔진은 아직 커버리지 수집이 없어 커버리지 계산에서 제외한다. AI Python은 이번 범위 밖이다.
- `Infra/scripts/sonar-scan.sh`: Testcontainers 일회용 DB로 현재 커밋의 테스트/바이트코드/JaCoCo 생성 후 분석. FE만 바뀌었어도 오래된 BE 결과를 쓰지 않는다. 10분 제한, quality gate 대기 180초 포함. 종료 시 분석 컨테이너·임시 토큰 파일 정리. Jenkins는 이 스크립트를 셸 `timeout` 12분(유예 30초)으로 한 번 더 감싼다. 빌드 시작 뒤 25분이 지났으면(6a 승인 대기가 길었던 배포) 전체 제한 40분 안에 끝나지 않을 수 있어 분석을 건너뛴다.
- `.env`는 이 디렉터리에 따로 둔다. 기존 `Infra/.env` 계약과 분리해 도입 전 서비스 배포를 막지 않는다. DB 비밀번호는 Compose가, 분석 토큰만 scanner가 받는다. 관리자 비밀번호는 SonarQube 화면에서 변경하고 금고에 보관한다. `.env`에 넣는 것만으로 관리자 비밀번호가 바뀌지는 않는다.

## 품질 기준 판정

- 분석 버전(`sonar.projectVersion`)은 배포 빌드 태그(예: `864ba0c-b180`)이고, 수동 실행은 `<SHA>-manual`이다. 새 코드 기준은 기본값 Previous version 그대로라 새 코드 = **직전 분석 뒤 바뀐 코드**가 되고, 품질 기준(Sonar way: 새 이슈 0건, 새 코드 중복 3% 이하 등)을 배포마다 판정한다.
- 처음에는 `Back/build.gradle`의 고정 버전 `0.0.1-SNAPSHOT`이 분석 버전이어서 새 코드가 첫 분석(2026-09-22 11:31)부터 계속 쌓였다. 첫 자동 분석 두 번(배포 #179·#180)이 모두 미달이었고, #180은 새 코드 1,018줄에서 새 이슈 4건(기준 0건)이었다. 그대로 두면 한 번 미달한 뒤로는 계속 미달이라 버전을 빌드 태그로 바꿨다(`04` 2026-09-22).
- 바꾼 뒤 첫 분석은 기준점이 아직 그 첫 분석이라 한 번 더 미달일 수 있다. 그다음부터는 배포 단위로 판정된다.
- 새 줄은 git 커밋 시각으로 가린다. 직전 분석보다 오래된 커밋 시각의 줄(오래 묵힌 브랜치를 merge 커밋으로 병합한 경우)은 새 코드로 잡히지 않을 수 있다. squash 병합(이 레포 기본값)은 병합 시각의 새 커밋이라 잡힌다.
- `scripts/sonar-scan.sh` 종료 코드: 0 통과·건너뜀, 3 품질 기준 미달(분석은 `/sonar/`에 올라감), 124·137 시간 초과, 그 밖의 값 분석 실패(반영되지 않았을 수 있음). Jenkins 10a가 이 구분대로 경고 문구를 남긴다.

## 반영 순서

서비스 서버 `/home/ubuntu/S15P21A607/Infra`에서 수행한다. 코드 병합 전에도 서버용 `.env` 준비는 가능하며 기존 파일을 덮어쓰지 않는다.

1. `sysctl vm.max_map_count fs.file-max`: 각각 524288·131072 이상. 2026-09-22 현재 1048576·9223372036854775807로 충족. Elasticsearch 부트스트랩 검사를 끄지 않는다.
2. `sonarqube/.env.example`을 `sonarqube/.env`로 복사하고 권한 600. `SONAR_DB_PASSWORD`는 별도 영숫자 32자 이상, `SONAR_TOKEN`은 처음에는 비운다. DB 초기화 뒤 비밀번호만 바꾸면 기존 DB 비밀번호는 바뀌지 않는다.
3. `docker compose --env-file sonarqube/.env -f sonarqube/compose.yml config --quiet`
4. `docker compose --env-file sonarqube/.env -f sonarqube/compose.yml up -d`. 기본 프로젝트 이름 `classet-sonar`를 유지한다. scanner가 `classet-sonar-sonarqube-1`을 찾는다.
5. nginx 설정은 dev 배포에서 `nginx -t` 후 reload된다. `/sonar/`에서 기존 운영자 basic auth → 초기 SonarQube `admin/admin` → 새 관리자 비밀번호 설정. 공개 접근은 basic auth로 막지만 초기 계정 변경을 미루지 않는다.
6. Administration의 Server base URL을 `https://j15a607.p.ssafy.io/sonar`로 설정한다. 프로젝트 `classet-dev`를 **Private**으로 만들고 표시용 main branch 이름을 `dev`로 설정한다. 프로젝트 분석 토큰을 발급해 `sonarqube/.env`의 `SONAR_TOKEN`에 저장한다. 토큰 생성 직후 값은 화면에 한 번만 보인다. 사용자 화면과 스크립트에 실값을 출력하지 않는다.
7. Jenkins `classet-deploy`의 다음 BE/FE 변경에서 분석한다. 수동 재분석은 배포 잡이 쉬는 동안 `bash scripts/sonar-scan.sh`. SonarQube 분석 시각·커밋과 품질 기준·앱 JaCoCo 수치 확인. Jenkins 재시작·플러그인 설치는 필요 없다.

프로젝트 토큰은 해당 프로젝트 분석 권한만 주고 만료일을 지정한다. scanner에는 호스트 Docker 소켓 접근이 필요하므로 기존 Jenkins와 같은 신뢰 수준이다. 관리자는 토큰을 폐기/교체할 수 있다. 내부 API는 SonarQube 자체 인증으로 보호된다.

## 중단·백업

분석만 끄려면 `SONAR_TOKEN`을 빈 값으로 둔다. 컨테이너는 위 Compose 명령의 `stop`으로 중지할 수 있으며 서비스 DB·BE에는 영향 없다. nginx `/sonar/`는 중지 후 502가 된다. 정상 롤백에서 `down -v`를 사용하지 않는다.

분석 이력·사용자·토큰은 전용 `sonar_db`에 저장된다. 기존 앱 DB 백업에 포함되지 않는다. 전용 백업·복구는 [백업 운영 절차](BACKUP.md)를 따른다. 설정/비밀값은 별도로 금고에 보관한다. 검색 인덱스는 DB에서 재구축 가능하며 `sonar_logs`는 Docker 로그 회전과 다른 SonarQube 내부 로그 볼륨이다.

## 공식 근거

- https://docs.sonarsource.com/sonarqube-community-build/server-installation/from-docker-image/set-up-and-start-container
- https://docs.sonarsource.com/sonarqube-community-build/server-installation/pre-installation/linux
- https://plugins.gradle.org/plugin/org.sonarqube

검증 결과는 `Infra/docs/04-운영기록.md`에 기록한다. 별도 시험 환경 성공은 운영 반영 완료를 뜻하지 않는다.
