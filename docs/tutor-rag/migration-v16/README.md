# 계산 정책 마이그레이션 V16 번호 변경

2026-09-23. 사용자 전달 내용이 맞음을 원격과 CI 코드로 확인하고 미커밋 파일을 변경했다.

- 원본 checkout: `dev`, HEAD `864ba0c`.
- 조회한 최신 `origin/dev`: `33132bcd2c4f07acf2ee8975454e4495dd966ddc`.
- 최신 dev에는 `V15__asset_profile.sql`이 이미 있다.
- 미커밋 `V15__result_calculation_policy.sql`을 **`V16__result_calculation_policy.sql`**로 이름만 변경했다. SQL 본문은 동일하다.
- 테스트도 `V16CalculationPolicyMigrationTest`로 변경했다. 이전 시점 보고서와 XML의 V15는 당시 실행 기록이므로 보존했다.

## CI 판정

`Jenkinsfile.verify`의 2b는 새 번호가 dev의 마지막 번호보다 크고 다른 파일과 겹치지 않아야 통과한다. 원래 파일을 MR에 포함하면 dev의 V15와 충돌한다. `Jenkinsfile`의 배포 2a는 실제 디렉터리의 중복 번호를 검사하므로 두 파일이 합쳐지면 차단한다. 미커밋 상태 자체가 지금 Jenkins에 전송된 것은 아니다.

V16으로 바꾼 뒤 최신 dev 마이그레이션들과 합친 목록은 V1~V16 총 16개이고 중복은 없다. Jenkins 잡 자체를 실행한 것은 아니며, 잡의 번호 조건과 실제 PostgreSQL 마이그레이션을 확인했다.

## 검증

- 현재 checkout: Testcontainers PostgreSQL에서 V14의 기존 결과 생성 → V16 적용 통과.
- 최신 dev와 합친 구성: 별도 임시 디렉터리에 dev 마이그레이션 전체와 로컬 V16을 결합. Testcontainers PostgreSQL에서 V15까지 적용 → 기존 결과 생성 → V16 적용 통과.
- 기존 결과의 정책은 NULL/UNKNOWN으로 유지되고, 신규 결과의 명시적 정책은 저장·재조회됐다.
- 증거: `local-checkout.xml`, `upstream-v15-to-v16.xml`, `validation.json`.
- 재현용 테스트 옵션: `classet.test.migrationLocation=filesystem:<결합한 마이그레이션 폴더>`, `classet.test.previousMigration=15`. 둘 다 테스트 전용이며 기본 실행은 현재 checkout의 classpath와 V14를 사용한다.

## 기존 로컬 실행 주의

현재 실행 중인 로컬 챗봇 DB(`classet_tutor_local`)에는 이전 `V15__result_calculation_policy.sql` 적용 이력이 있다. 이 DB에 V16 이름으로 다시 적용하면 기존 이력 불일치나 이미 존재하는 컬럼 오류가 날 수 있다. 따라서 **새 빌드로 바로 재기동하지 않는다.** 현재 서버와 DB는 그대로 두었고 health=UP을 확인했다.

다음 로컬 환경 갱신 시에는 기존 DB를 보존한 채 새 구성으로 별도 DB를 준비·전환하거나, 로컬 전용 이력을 백업·검토한 후 정합성을 맞춰야 한다. 운영 이력을 임의로 repair/update하거나 기존 데이터를 삭제하지 않았다. 운영 배포·Git 병합·커밋·푸시는 수행하지 않았다.
