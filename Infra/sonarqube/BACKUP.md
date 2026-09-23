# SonarQube 백업·복구

2026-09-22 운영 반영. 서비스 DB와 완전히 별개다. 덤프에는 소스·이슈·사용자·인증 관련 데이터가 포함되므로 외부 공유하지 않는다. 파일은 600, 백업 디렉터리는 700으로 생성한다.

## 자동 백업

| 위치 | 실행 | 보관 |
| --- | --- | --- |
| 서비스 서버 | 매일 04:45 KST, `/home/ubuntu/classet-ops/backup-sonar.sh` | `/home/ubuntu/classet-sonar-backups`, 14일 |
| 데이터 서버 | 매일 05:15 KST, `/home/ubuntu/classet-ops/backup-sonar-pull.sh` | `/home/ubuntu/classet-sonar-backups-offsite`, 30일 |

정본은 `Infra/scripts/backup-sonar.sh`, `backup-sonar-pull.sh`다. cron은 별도 설치 경로를 사용하므로 Jenkins의 Git checkout에 영향받지 않는다. 수정 후 해당 서버에서 아래처럼 설치한다. 기존 앱 DB cron은 유지한다.

```bash
# 서비스 서버
install -m 700 Infra/scripts/backup-sonar.sh ~/classet-ops/backup-sonar.sh
# 데이터 서버 (동일 커밋의 스크립트를 전달한 뒤)
install -m 700 Infra/scripts/backup-sonar-pull.sh ~/classet-ops/backup-sonar-pull.sh
```

`pg_dump -Fc` 결과를 `.partial`에 쓰고 목록 검사에 성공한 경우에만 `.dump`로 공개한다. SHA-256 파일도 생성한다. 데이터 서버는 기존 `classet-service` SSH 별칭으로 전송하고, 최신 사본의 원본/사본 SHA-256과 26시간 신선도를 확인한다. 원본의 삭제를 사본에 전파하지 않는다. 두 스크립트 모두 flock으로 중복 실행을 방지한다.

실행 결과는 각 폴더의 `backup.log`, `pull.log`에 남긴다. 데이터 서버의 node_exporter 텍스트파일 `classet_sonar_backup.prom`에서 마지막 전송 성공 여부와 최신 덤프 시각을 수집한다. Grafana의 **SonarQube 오프사이트 백업 오래됨** 규칙은 사본이 30시간 이상 오래되거나 지표가 사라진 상태가 30분 지속되면 기존 운영 알림 채널로 알린다. 백업 완료와 매일 예약 실행의 첫 관측은 구분한다. 첫 예약 실행은 2026-09-23에 확인했다: 서비스 서버 04:45 `sonar-20260923-044501.dump`(10,729,159바이트) OK, 데이터 서버 05:15 같은 덤프 SHA-256 확인 OK(각 `backup.log`·`pull.log` 마지막 줄).

수동 실행은 위 설치 경로의 스크립트를 호출한다. 장애 시 원본/사본 로그와 Docker 상태, 데이터 서버의 서비스 서버 SSH 접속부터 점검한다. 운영 DB 비밀번호는 로그나 명령 인자로 출력하지 않는다.

## 복구

복구에는 PostgreSQL 17과 백업 당시 SonarQube 이미지 버전이 필요하다. `sonarqube/.env`는 덤프에 포함되지 않으므로 금고에서 복원한다. 원본 데이터 서버와 서비스 서버의 동시 손실을 견디는 제3의 보관 장소는 이번 범위 밖이다.

1. 데이터 서버 사본의 `.dump`와 `.sha256`을 별도 복구 디렉터리로 가져와 `sha256sum -c <덤프명>.sha256`을 확인한다.
2. 기존 운영 DB/볼륨을 덮어쓰지 말고, 별도 PostgreSQL 17 컨테이너와 빈 DB를 만든다. 운영과 네트워크·볼륨·이름을 분리하고 호스트 포트는 열지 않는다.
3. 아래처럼 복구한다. `pg_restore`가 실패하면 서비스를 연결하지 않는다.

```bash
docker exec -i <복구DB컨테이너> \
  pg_restore --exit-on-error --no-owner -U sonar -d sonar < <덤프경로>
docker exec <복구DB컨테이너> psql -U sonar -d sonar -c \
  'SELECT count(*) FROM projects; SELECT count(*) FROM issues; SELECT count(*) FROM snapshots;'
```

4. 같은 버전의 SonarQube를 복구 DB에 연결해 별도 환경에서 기동하고, 검색 인덱스 재생성과 프로젝트·분석 결과를 확인한다. 이 단계까지 확인한 후 운영 전환을 별도 계획한다. 운영 전환 시 분석을 멈추고 최신 백업을 다시 확보한다. 기존 볼륨은 정상 확인 전 삭제하지 않는다.

### 2026-09-22 복구 시험

- 12:27 KST 서비스 서버 덤프 10,615,792바이트를 데이터 서버로 전송. 원본·사본 SHA-256 일치.
- SHA-256: `8cb9ac1f8c57fd3b1849d509628bc887b6e56ab8e2e2afee5acade4730f4619a`.
- 데이터 서버 사본을 서비스 서버의 임시 PostgreSQL 17(`--network none`, tmpfs)에 복원, `pg_restore --exit-on-error` 성공.
- 프로젝트 1개, 이슈 468개, 분석 이력 1개, 사용자 1개 확인. 임시 컨테이너·복원용 사본 삭제.
- DB 복원 검증이며, 복원 DB를 연결한 별도 SonarQube의 기동·운영 전환은 이번 시험에서 수행하지 않았다.
- 모의 `pg_dump` 실패 시 종료 코드 실패, 정식 덤프와 `.partial` 잔여 없음 확인.
