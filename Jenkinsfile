// 서비스 서버 배포 파이프라인. 설계는 Infra/docs/01-인프라-아키텍처.md §5, 서버 절차는 05 §13·§14.
//
// 실행 주체: 서비스 서버의 jenkins 컨테이너 (DooD). 서버 클론 /home/ubuntu/S15P21A607 을 호스트와 같은 경로로 마운트해
// 그 안에서 git 동기화 → 빌드 → compose 를 한다. 잡 워크스페이스에는 클론하지 않는다 (skipDefaultCheckout).
// 이 파일은 Jenkins 가 dev 의 것을 읽는다 (잡 정의: Infra/jenkins/casc.yaml). 수정도 dev 병합 뒤에 반영된다.
//
// dir(REPO) 를 쓰지 않고 sh 안에서 cd 한다. dir() 로 들어가면 Jenkins 가 그 옆에 <경로>@tmp 를 만드는데,
// 컨테이너의 /home/ubuntu 는 마운트되지 않은 root 소유 디렉터리라 실패한다 (04 2026-09-09 첫 빌드 실측).
//
// 식별자 (01 §5): 소스 SHA(7자) 와 빌드 태그 <SHA>-b<빌드번호> 를 구분한다. 같은 SHA 를 다시 배포해도 산출물은 새 태그·새 디렉터리를
// 받고, 서비스 중인 것은 절대 덮어쓰거나 지우지 않는다 (S15P21A607-97). 배포 기록은 RELEASES/deploy-<빌드번호>.json 하나에
// 운영 변경 전(prev)·후(result) 를 순서대로 적는다. 수동 롤백은 마지막 성공 기록(latest.json)의 backend.tag·frontend.dir 을 쓴다 (05 §14).
//
// 4 테스트와 6 이미지 스캔은 경고 모드다 (깨져도 배포를 막지 않고 UNSTABLE 로 알린다). 자동 복구는 하지 않는다 — 실패하면 Mattermost 로 알리고 사람이 05 §14 로 되돌린다.
// 10a SonarQube 는 참고용이라 실패해도 빌드 결과를 바꾸지 않는다 (그 단계만 UNSTABLE 표시. 11 정리와 같다).
// 결과는 배포한 커밋에 GitLab 커밋 상태 deploy 로 남긴다. SUCCESS 만 success 이고 UNSTABLE·FAILURE·ABORTED 는 failed 다.
// 배포는 막지 않지만 릴리스 MR(dev → master)은 이 상태가 success 인 커밋만 병합할 수 있다 (05 §14.4·§19.4).
// jenkins 자기 자신은 이 파이프라인이 갱신하지 않는다. 이미지·casc.yaml·compose 의 jenkins/nginx 정의가 바뀌면 사람이 05 §13.3 을 다시 한다.

// 배포 기록. 2단계에서 prev 를 채워 먼저 저장하고, 10단계·post 에서 결과를 덧붙인다
def record = [:]

// ISO-8601 (컨테이너 TZ=Asia/Seoul). Groovy Date.format 은 샌드박스 승인이 필요할 수 있어 셸 date 를 쓴다
def nowIso() {
  return sh(script: 'date +%Y-%m-%dT%H:%M:%S%:z', returnStdout: true).trim()
}

// 기록 파일을 쓴다. 워크스페이스에 만든 뒤 RELEASES 로 복사한다 (writeFile 은 워크스페이스 상대 경로)
def saveRecord(Map rec) {
  writeFile file: 'deploy-record.json', text: groovy.json.JsonOutput.prettyPrint(groovy.json.JsonOutput.toJson(rec))
  sh 'cp deploy-record.json "$RELEASES/deploy-$BUILD_NUMBER.json"'
}

// Mattermost 알림. 값(webhook URL)은 withCredentials 가 로그에서 가린다. 전송 실패는 배포 결과를 바꾸지 않는다
// 승인 대기를 팀 채널에 알린다. notify() 는 실패 문구·복구 정보 위주라 재사용하지 않는다.
// 이 알림이 없으면 배포가 30 분 기다리다 ABORTED 로 끝나고, 병합한 사람은 그때서야 안다.
def notifyAwait() {
  def msg = ":hourglass_flowing_sand: **배포 승인을 기다리고 있어요** :hourglass_flowing_sand: 30분 안에 승인하지 않으면 중단돼요\n" +
            "**[classet-deploy #${env.BUILD_NUMBER}]** 빌드 태그 `${env.BUILD_TAG_ID ?: '(SHA 미확정)'}`\n" +
            "승인을 묻는 이유: ${env.RISKY_REASON ?: '?'} / 이 빌드의 경고: ${env.WARNINGS ?: '없음'}\n" +
            "선행 작업(마이그레이션 뒤 백필·refresh 같은 것)이 필요한 변경인지, 경고가 있으면 그 내용까지 확인하고 눌러주세요 (04 2026-09-17·21)\n" +
            ":point_right: ${env.BUILD_URL}input"
  writeFile file: 'mattermost-await.json', text: groovy.json.JsonOutput.toJson([text: msg])
  withCredentials([string(credentialsId: 'mattermost-webhook', variable: 'MM_URL')]) {
    sh '''#!/bin/bash
      set +x
      curl -fsS -o /dev/null --max-time 10 -X POST -H 'Content-Type: application/json' -d @mattermost-await.json "$MM_URL" \
        || echo "Mattermost 전송 실패 (무시)"
    '''
  }
}

def notify(String level) {
  // 첫 줄은 눈에 띄게, 나머지 줄은 복구에 필요한 정보 (빌드 태그·실패 단계·이전 버전·로그 링크)
  def head = [
    FAILURE:  ':rotating_light::rotating_light: **서버 폭발! 대참사예요!** :rotating_light::rotating_light: 배포에 실패했어요',
    UNSTABLE: ':warning: **배포는 됐는데 경고가 있어요** :warning: 확인 부탁드려요',
    ABORTED:  ':octagonal_sign: **배포가 중단됐어요** :octagonal_sign: 누가 멈췄거나 시간이 초과됐어요',
  ][level] ?: ":bell: **${level}**"
  // 경고(UNSTABLE)는 끝까지 간 빌드라 FAILED_STAGE 가 마지막 단계(11 정리)를 가리킨다. 경고 내용에 단계가 드러나므로 단계 줄을 뺀다
  def where = level == 'UNSTABLE' ? "경고: ${env.WARNINGS ?: '없음'}" : "문제가 난 단계: ${env.FAILED_STAGE ?: '?'} / 경고: ${env.WARNINGS ?: '없음'}"
  // 되돌릴 수 있는지는 스키마로 판단한다 (05 §14.1). 알림 시점의 DB 스키마가 배포 전과 다르면 이전 BE 태그를 그대로 권하지 않는다.
  // 기록 단계(10) 전에 끝난 경우(8단계 실패 등)도 맞게 나오도록 지금 값을 직접 읽는다 (2026-09-21 #154 알림이 V12 이미지를 권했다)
  def flywayNow = sh(script: '''cd "$INFRA" && $COMPOSE exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "select version from flyway_schema_history where success order by installed_rank desc limit 1"' 2>/dev/null || true''', returnStdout: true).trim()
  def rollback = (env.PREV_FLYWAY && flywayNow && env.PREV_FLYWAY != flywayNow) ?
    "스키마 버전이 바뀌었어요(${env.PREV_FLYWAY}→${flywayNow}). BE `${env.PREV_BE_TAG ?: '?'}` 로 되돌리기 전에 05 §14.1 판정이 먼저예요 (안 되면 05 §14.5 앞으로 고치기) / FE `${env.PREV_FE ?: '?'}`" :
    "되돌릴 수 있는 이전 버전 → BE `${env.PREV_BE_TAG ?: '?'}` / FE `${env.PREV_FE ?: '?'}` (롤백 방법은 05 §14.3)"
  def msg = "${head}\n" +
            "**[classet-deploy #${env.BUILD_NUMBER}]** 빌드 태그 `${env.BUILD_TAG_ID ?: '(SHA 미확정)'}`\n" +
            "${where}\n" +
            "${rollback}\n" +
            ":mag: ${env.BUILD_URL}console"
  writeFile file: 'mattermost.json', text: groovy.json.JsonOutput.toJson([text: msg])
  withCredentials([string(credentialsId: 'mattermost-webhook', variable: 'MM_URL')]) {
    sh '''#!/bin/bash
      set +x
      curl -fsS -o /dev/null --max-time 10 -X POST -H 'Content-Type: application/json' -d @mattermost.json "$MM_URL" \
        || echo "Mattermost 전송 실패 (무시)"
    '''
  }
}

// GitLab 커밋 상태 deploy. 릴리스 MR(dev → master)의 병합 조건이다 (05 §14.4). 1단계에서 실제로 동기화한 커밋(SHA_FULL)에 붙인다 —
// 푸시가 겹쳐 대기 빌드가 하나로 합쳐지거나 Build Now 로 다시 돌려도, 트리거한 커밋이 아니라 배포한 커밋에 남아야 하기 때문이다.
// updateGitlabCommitStatus 는 커밋을 지정할 수 없어서 builds 로 커밋을 받는 gitlabCommitStatus 블록을 쓴다. 이 블록은 본문이 끝나면
// success, 예외로 끝나면 failed 를 게시하므로 failed 는 본문에서 error 를 던져 만들고 바로 잡는다. 게시 실패는 배포 결과를 바꾸지 않는다
def deployStatus(String result) {
  if (!env.SHA_FULL) {
    echo "1단계 전에 끝나 커밋 상태를 게시하지 않는다 (결과: ${result})"
    return
  }
  def ok = (result == 'SUCCESS')
  try {
    gitlabCommitStatus(name: 'deploy', builds: [[projectId: env.GITLAB_PROJECT, revisionHash: env.SHA_FULL]]) {
      if (!ok) {
        error("배포 결과 ${result} → 커밋 상태 failed")
      }
    }
  } catch (Throwable e) {
    // !ok 이면 위 error 가 온다 (블록이 failed 를 게시한 뒤 다시 던진다). ok 인데 오면 게시 단계 자체가 실패한 것이다.
    // Exception 이 아니라 Throwable 을 잡는다 — cleanup 밖으로 새면 배포 결과가 FAILURE 로 바뀐다
    if (ok) {
      echo "커밋 상태 게시 실패 (무시): ${e}"
      return
    }
  }
  // 플러그인은 GitLab 오류를 예외로 던지지 않고 'Failed to update Gitlab commit status' 줄만 남긴다. 그 줄이 없으면 게시된 것이다
  echo "커밋 상태 deploy=${ok ? 'success' : 'failed'} 게시 요청 (${env.SHA}, 결과 ${result})"
}

pipeline {
  agent any

  options {
    skipDefaultCheckout()
    disableConcurrentBuilds()
    timestamps()
    timeout(time: 40, unit: 'MINUTES')
    // 커밋 상태 게시에 쓰는 GitLab 연결 (casc.yaml gitLabConnectionConfig). deployStatus 참고
    gitLabConnection('classet-gitlab')
  }

  environment {
    // 커밋 상태를 게시할 GitLab 프로젝트 (그룹/이름 경로)
    GITLAB_PROJECT = 's15-bigdata-dist-sub1/S15P21A607'
    REPO = '/home/ubuntu/S15P21A607'
    INFRA = '/home/ubuntu/S15P21A607/Infra'
    COMPOSE = 'docker compose -f docker-compose.yml -f docker-compose.prod.yml'
    WWW = '/home/ubuntu/classet-www'
    // 배포 기록 (compose 가 jenkins 에 마운트). pinned 파일에 적힌 빌드 태그는 정리에서 보호된다 (05 §14.4 릴리스)
    RELEASES = '/home/ubuntu/classet-releases'
    // 마지막으로 배포를 끝낸 커밋. 변경 감지의 기준점. 없으면(첫 실행) 전부 배포한다
    LAST_DEPLOY = '/var/jenkins_home/classet-last-deployed-sha'
    KEEP = '5'
    DOMAIN = 'j15a607.p.ssafy.io'
    // 6단계 이미지 스캔. 버전을 고정한다 (latest 로 두면 어느 날 결과가 조용히 달라진다)
    TRIVY_VERSION = '0.74.0'
  }

  stages {
    stage('1 서버 레포 동기화') {
      steps {
        script { env.FAILED_STAGE = env.STAGE_NAME }
        sh '''
          cd "$REPO"
          git fetch origin dev
          git checkout -f dev
          git reset --hard origin/dev
          git log --oneline -1
        '''
        script {
          env.SHA = sh(script: 'git -C "$REPO" rev-parse --short=7 HEAD', returnStdout: true).trim()
          env.SHA_FULL = sh(script: 'git -C "$REPO" rev-parse HEAD', returnStdout: true).trim()
          // 빌드 태그는 SHA 가 확정된 뒤에 만든다. 이미지 태그와 FE 디렉터리 이름이 이 값이다
          env.BUILD_TAG_ID = "${env.SHA}-b${env.BUILD_NUMBER}"
          echo "소스 ${env.SHA_FULL} → 빌드 태그 ${env.BUILD_TAG_ID}"
        }
      }
    }

    stage('2 변경 감지') {
      steps {
        script {
          env.FAILED_STAGE = env.STAGE_NAME
          def prev = sh(script: 'cat "$LAST_DEPLOY" 2>/dev/null || true', returnStdout: true).trim()
          def prevExists = prev && sh(script: "git -C \"\$REPO\" cat-file -e ${prev}^{commit}", returnStatus: true) == 0
          def changed
          if (prevExists) {
            // 문서와 데이터 적재 스크립트는 배포 대상이 아니다 (01 §5)
            changed = sh(
              script: "git -C \"\$REPO\" diff --name-only ${prev} HEAD -- Back Front Infra ':(exclude)Infra/docs' ':(exclude)Back/data-backfill'",
              returnStdout: true
            ).trim()
            echo "기준 ${prev} → ${env.SHA}. 변경 파일:\n${changed ?: '(없음)'}"
          } else {
            changed = 'ALL'
            echo '이전 배포 기록 없음 → 전부 배포'
          }
          def all = changed == 'ALL'
          def files = all ? [] : changed.split('\n').toList()
          // BE 이미지 재빌드: 앱 소스, 또는 backend 컨테이너 정의(compose)·환경변수 계약이 바뀐 경우. 모니터링 compose 는 본 서비스와 무관 (01 §4)
          env.BE_CHANGED = (all || files.any { it.startsWith('Back/') || (it.startsWith('Infra/docker-compose') && it.endsWith('.yml') && it != 'Infra/docker-compose.monitoring.yml') || it == 'Infra/.env.example' }) ? 'true' : 'false'
          env.FE_CHANGED = (all || files.any { it.startsWith('Front/') }) ? 'true' : 'false'
          // nginx conf 만 자동 반영(reload). compose 의 nginx 서비스 정의·db/init·jenkins 는 사람이 반영한다 (05 §13.3, §14.6)
          env.NGINX_CHANGED = (!all && files.any { it.startsWith('Infra/nginx/') }) ? 'true' : 'false'
          def manual = files.findAll { it.startsWith('Infra/db/') || it.startsWith('Infra/jenkins/') || it == 'Infra/docker-compose.monitoring.yml' || it.startsWith('Infra/monitoring/') || it.startsWith('Infra/sonarqube/') }
          if (manual) { echo "수동 반영 필요 (파이프라인이 다루지 않음): ${manual.join(', ')} → 05 §13.3 / §14.6 / 모니터링은 §15" }
          // 6a 가 멈추는 조건. 선행 작업(마이그레이션 뒤 백필·refresh 같은 것)이 실제로 필요할 수 있는 변경만 고른다.
          // 마이그레이션 파일은 위 diff 에 들어 있고, data-backfill 은 배포 대상이 아니라 제외돼 있어 따로 본다.
          // 이전 배포 기준이 없으면(all) 판단할 근거가 없으니 묻는다. 2026-09-17 배포 #110 은 flyway 10→11 이라 이 조건에 걸린다
          def backfillChanged = prevExists ? sh(script: "git -C \"\$REPO\" diff --name-only ${prev} HEAD -- Back/data-backfill", returnStdout: true).trim() : ''
          env.RISKY_CHANGED = (all || backfillChanged || files.any { it.startsWith('Back/src/main/resources/db/') }) ? 'true' : 'false'
          // 승인 화면·승인 대기 알림에 "왜 묻는지"를 파일 이름으로 보여 준다
          def migrationFiles = files.findAll { it.startsWith('Back/src/main/resources/db/') }.collect { it.substring(it.lastIndexOf('/') + 1) }
          env.RISKY_REASON = all ? '이전 배포 기록 없음(전부 배포)' : (migrationFiles + (backfillChanged ? ['Back/data-backfill 변경'] : [])).join(', ')
          echo "BE_CHANGED=${env.BE_CHANGED} FE_CHANGED=${env.FE_CHANGED} NGINX_CHANGED=${env.NGINX_CHANGED} RISKY_CHANGED=${env.RISKY_CHANGED}"
          if (env.RISKY_CHANGED == 'true') { echo "승인을 묻는 이유: ${env.RISKY_REASON}" }

          // 운영 변경 전 상태를 먼저 기록한다. 8·9단계가 실패해도 이 기록이 수동 롤백의 입력이 된다
          env.PREV_BE_TAG = sh(script: 'grep "^BACKEND_TAG=" "$INFRA/.env" | cut -d= -f2', returnStdout: true).trim()
          env.PREV_FE = sh(script: 'readlink "$WWW/current" 2>/dev/null || true', returnStdout: true).trim()
          env.PREV_FLYWAY = sh(script: '''cd "$INFRA" && $COMPOSE exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "select version from flyway_schema_history where success order by installed_rank desc limit 1"' 2>/dev/null || true''', returnStdout: true).trim()
          record.started_at = nowIso()
          record.build = env.BUILD_NUMBER
          record.build_url = env.BUILD_URL
          record.source_sha = env.SHA_FULL
          record.build_tag = env.BUILD_TAG_ID
          record.status = 'started'
          record.changed = [backend: env.BE_CHANGED, frontend: env.FE_CHANGED, nginx: env.NGINX_CHANGED, risky: env.RISKY_CHANGED]
          record.prev = [backend_tag: env.PREV_BE_TAG, frontend_dir: env.PREV_FE, flyway: env.PREV_FLYWAY]
          saveRecord(record)
          echo "이전 상태: BE ${env.PREV_BE_TAG} / FE ${env.PREV_FE} / flyway ${env.PREV_FLYWAY}"
        }
      }
    }

    // 같은 버전의 마이그레이션이 둘이면 Flyway 가 기동 검사에서 거부해 백엔드가 뜨지 못한다 (04 2026-09-21 #153).
    // 결과가 정해진 실패라 경고가 아니라 차단이다 — 4단계 테스트는 경고 모드라 여기서 막지 않으면 승인·교체까지 간다.
    // 이미지에 들어가는 것은 작업 트리(docker build 컨텍스트)라 git 이 아니라 디렉터리를 본다. V1_1 은 Flyway 처럼 1.1 로 읽는다
    stage('2a 마이그레이션 번호') {
      when { environment name: 'BE_CHANGED', value: 'true' }
      steps {
        script { env.FAILED_STAGE = env.STAGE_NAME }
        sh '''#!/bin/bash
          set -euo pipefail
          shopt -s nullglob
          cd "$REPO/Back/src/main/resources/db/migration"
          files=(V*__*.sql)
          dups=$(printf '%s\\n' "${files[@]}" | awk -F'__' 'NF > 1 {v = substr($1, 2); gsub("_", ".", v); n[v]++; f[v] = f[v] " " $0} END {for (v in n) if (n[v] > 1) print "V" v ":" f[v]}')
          if [ -n "$dups" ]; then
            echo "같은 버전의 마이그레이션이 있다. 이대로 배포하면 백엔드가 Flyway 검사에서 기동하지 못한다:"
            echo "$dups"
            exit 1
          fi
          echo "마이그레이션 ${#files[@]}개, 번호 중복 없음"
        '''
      }
    }

    stage('3 환경변수 검증') {
      steps {
        script {
          env.FAILED_STAGE = env.STAGE_NAME
          // 값은 출력하지 않는다. 해시만 남겨 어떤 설정으로 배포됐는지 추적한다 (01 §6). BACKEND_TAG 는 배포마다 바뀌므로 빼고 잰다
          env.ENV_HASH = sh(script: 'grep -v "^BACKEND_TAG=" "$INFRA/.env" | sha256sum | cut -c1-12', returnStdout: true).trim()
          echo ".env (BACKEND_TAG 제외) sha256: ${env.ENV_HASH}"
          def rc = sh(script: 'bash "$INFRA/scripts/check-env.sh" "$INFRA/.env.example" "$INFRA/.env"', returnStatus: true)
          if (rc == 1) { error('환경변수 계약 위반. 빌드 전에 중단') }
          if (rc == 2) {
            // 경고는 배포를 막지 않지만 기록·알림에 남긴다. 마커는 post 에서 DEPLOY_DONE 기준으로 갱신한다 (UNSTABLE 이어도)
            env.WARNINGS = "${env.WARNINGS ?: ''}check-env 경고(rc=2); "
            unstable('환경변수 경고 (죽은 키 등). 배포는 계속')
          }
        }
      }
    }

    // 경고 모드다. 테스트가 깨져도 배포를 막지 않고 UNSTABLE 로 알리기만 한다 — 팀 전체가 쓰는 dev 배포 경로라
    // 처음부터 차단으로 걸면 배포가 멈춘다. 차단으로 바꿀지는 몇 번 돌려 보고 정한다 (S15P21A607-163).
    // 병합 전 차단은 이 잡이 아니라 MR 검증 잡이 할 일이다 (S15P21A607-89).
    // BE·FE 를 동시에가 아니라 차례로 돈다. 4 vCPU 에서 동시에 돌리면 FE 테스트가 CPU 를 못 받아 vitest 5초·Testing Library 1초
    // 제한을 넘겼다 (동시 9회 중 2회 실패, FE 만 돈 11회는 모두 통과 — 04 2026-09-21). 둘 다 바뀐 배포만 2~3분 길어진다
    stage('4 테스트·품질 게이트') {
      stages {
        stage('BE 테스트') {
          when { environment name: 'BE_CHANGED', value: 'true' }
          steps {
            script {
              env.FAILED_STAGE = env.STAGE_NAME
              // 저장소 루트를 마운트한다. 통합 테스트가 ../Infra/db/init/01-app-role.sh 로 앱 계정을 만들고 ../AI/fixtures 를 읽어서,
              // Back 만 걸면 classet_app 인증 실패로 통합 테스트가 전부 깨진다.
              // Testcontainers 의 postgres 는 DooD 라 호스트에 뜬다. --network host 라야 그 매핑 포트에 닿는다.
              // uid 1000 + docker 그룹으로 돌려 산출물이 root 소유가 되지 않게 한다 (다음 동기화가 지울 수 있어야 함).
              def rc = sh(script: '''
                mkdir -p /home/ubuntu/jenkins-work/cache/gradle
                docker run --rm -u 1000:1000 --group-add "$(stat -c %g /var/run/docker.sock)" --network host \
                  -e HOME=/tmp -e CI=true -e GRADLE_USER_HOME=/gradle-cache \
                  -v /var/run/docker.sock:/var/run/docker.sock \
                  -v "$REPO:/repo" -w /repo/Back \
                  -v /home/ubuntu/jenkins-work/cache/gradle:/gradle-cache \
                  eclipse-temurin:21-jdk-jammy ./gradlew --no-daemon test
              ''', returnStatus: true)
              // 결과는 성공이든 실패든 워크스페이스로 옮긴다. junit·archiveArtifacts 는 워크스페이스만 본다
              sh '''
                rm -rf be-test-results be-coverage
                mkdir -p be-test-results be-coverage
                cp "$REPO"/Back/build/test-results/test/*.xml be-test-results/ 2>/dev/null || true
                cp -r "$REPO"/Back/build/reports/jacoco/test/html be-coverage/ 2>/dev/null || true
                cp "$REPO"/Back/build/reports/jacoco/test/jacocoTestReport.csv be-coverage/ 2>/dev/null || true
              '''
              // 커버리지는 CSV 합계(라인 기준)로 한 줄만 남긴다. 리포트 전체는 아카이브에 있다
              env.BE_COVERAGE = sh(
                script: '''awk -F, 'NR>1 {lm+=$8; lc+=$9} END {if (lm+lc > 0) printf "%.1f%%", lc*100/(lm+lc)}' be-coverage/jacocoTestReport.csv 2>/dev/null || true''',
                returnStdout: true
              ).trim()
              echo "BE 라인 커버리지: ${env.BE_COVERAGE ?: '(리포트 없음)'}"
              if (rc != 0) {
                // 실패 건수는 결과 XML 의 testsuite failures + errors 합이다. 승인 화면(6a)과 알림에 그대로 나간다.
                // XML 이 없으면(컴파일 실패 등) 0 이 된다
                def failed = sh(
                  script: '''cat be-test-results/*.xml 2>/dev/null | grep -o '<testsuite [^>]*>' | grep -oE ' (failures|errors)="[0-9]+"' | tr -dc '0-9\\n' | awk '{s += $1} END {print s + 0}' ''',
                  returnStdout: true
                ).trim()
                env.WARNINGS = "${env.WARNINGS ?: ''}BE 테스트 실패 ${failed}건(rc=${rc}); "
                unstable("BE 테스트 실패 ${failed}건. 경고만 남기고 배포는 계속")
              }
            }
          }
          post {
            always {
              junit testResults: 'be-test-results/*.xml', allowEmptyResults: true
              archiveArtifacts artifacts: 'be-coverage/**', allowEmptyArchive: true
            }
          }
        }
        stage('FE 검사') {
          when { environment name: 'FE_CHANGED', value: 'true' }
          steps {
            script {
              env.FAILED_STAGE = env.STAGE_NAME
              // 5단계 FE 빌드와 같은 이미지·권한으로 돌린다. check 는 lint·서식·타입, test 는 vitest.
              // 결과 XML 은 호스트와 컨테이너 경로가 같은 jenkins-work 로 받는다 (워크스페이스는 jenkins 볼륨 안이라 -v 로 못 쓴다)
              def rc = sh(script: '''
                cd "$REPO"
                NODE_VERSION=$(cat Front/.nvmrc)
                mkdir -p /home/ubuntu/jenkins-work/fe-results
                rm -f /home/ubuntu/jenkins-work/fe-results/fe-junit.xml
                docker run --rm -u 1000:1000 -e HOME=/tmp -e CI=true \
                  -v "$REPO/Front:/app" -w /app -v /home/ubuntu/jenkins-work/fe-results:/out \
                  "node:${NODE_VERSION}-alpine" \
                  sh -c "npm ci --no-audit --no-fund && npm run check && npm test -- --reporter=default --reporter=junit --outputFile.junit=/out/fe-junit.xml"
              ''', returnStatus: true)
              sh '''
                rm -rf fe-test-results
                mkdir -p fe-test-results
                cp /home/ubuntu/jenkins-work/fe-results/fe-junit.xml fe-test-results/ 2>/dev/null || true
              '''
              if (rc != 0) {
                env.WARNINGS = "${env.WARNINGS ?: ''}FE 검사 실패(rc=${rc}); "
                unstable('FE 검사(lint·서식·타입·vitest) 실패. 경고만 남기고 배포는 계속')
              }
            }
          }
          post {
            always {
              junit testResults: 'fe-test-results/*.xml', allowEmptyResults: true
            }
          }
        }
      }
    }

    stage('5 빌드') {
      parallel {
        stage('BE 이미지') {
          when { environment name: 'BE_CHANGED', value: 'true' }
          steps {
            script { env.FAILED_STAGE = env.STAGE_NAME }
            // 빌드 태그 + latest 이중 태그. .env 의 BACKEND_TAG 가 배포 버전이고 latest 는 별칭 (01 §5 롤백)
            sh 'docker build -t "classet-backend:$BUILD_TAG_ID" -t classet-backend:latest "$REPO/Back"'
          }
        }
        stage('FE 산출물') {
          when { environment name: 'FE_CHANGED', value: 'true' }
          steps {
            script { env.FAILED_STAGE = env.STAGE_NAME }
            // Node 버전은 Front/.nvmrc 가 정본. 호스트 경로를 -v 로 넘기므로 REPO 는 컨테이너·호스트 경로가 같아야 한다.
            // uid 1000 으로 돌려 node_modules·dist 가 root 소유가 되지 않게 한다 (다음 git 동기화가 지울 수 있어야 함)
            sh '''
              cd "$REPO"
              NODE_VERSION=$(cat Front/.nvmrc)
              docker run --rm -u 1000:1000 -e HOME=/tmp -e CI=true \
                -v "$REPO/Front:/app" -w /app "node:${NODE_VERSION}-alpine" \
                sh -c "npm ci --no-audit --no-fund && npm run build"
              test -f Front/dist/index.html
            '''
          }
        }
      }
    }

    // 보고 전용이다. 지금 이미지에 이미 CRITICAL 이 있어(2026-09-16 첫 스캔 3건, 전부 tomcat-embed-core) 매 빌드를 UNSTABLE 로
    // 만들면 알림이 의미를 잃는다. 그래서 "직전 스캔보다 CRITICAL 이 늘었을 때"만 경고한다 — 새로 생긴 취약점이 신호다.
    // 기준값은 배포 기록(deploy-<번호>.json 의 trivy.critical)에서 읽는다. 기준이 없으면(첫 스캔) 기록만 남긴다.
    // 차단으로 올리는 것은 지금 있는 CRITICAL 을 먼저 없앤 뒤에 정한다.
    stage('6 이미지 스캔') {
      when { environment name: 'BE_CHANGED', value: 'true' }
      steps {
        script {
          env.FAILED_STAGE = env.STAGE_NAME
          // DooD 라 이미지는 호스트 데몬에 있다. docker.sock 을 넘겨 방금 빌드한 로컬 이미지를 그대로 스캔한다 (레지스트리 불필요).
          // DB 는 jenkins-work/cache/trivy 에 남긴다. 처음 한 번만 취약점 DB 113MB + Java DB 922MB 를 받고 이후는 재사용한다.
          // --exit-code 0 이라 rc 가 0 이 아니면 취약점이 아니라 '스캔 자체 실패'(DB 다운로드 실패·이미지 없음)를 뜻한다.
          def rc = sh(script: '''
            mkdir -p /home/ubuntu/jenkins-work/cache/trivy /home/ubuntu/jenkins-work/trivy-out
            rm -f /home/ubuntu/jenkins-work/trivy-out/trivy.json /home/ubuntu/jenkins-work/trivy-out/trivy-report.txt
            docker run --rm -u 1000:1000 --group-add "$(stat -c %g /var/run/docker.sock)" \
              -v /var/run/docker.sock:/var/run/docker.sock \
              -v /home/ubuntu/jenkins-work/cache/trivy:/trivy-cache \
              -v /home/ubuntu/jenkins-work/trivy-out:/out \
              -e TRIVY_CACHE_DIR=/trivy-cache -e TMPDIR=/out \
              "aquasec/trivy:$TRIVY_VERSION" image --scanners vuln,secret --severity HIGH,CRITICAL \
                --exit-code 0 --no-progress --format json --output /out/trivy.json "classet-backend:$BUILD_TAG_ID"
          ''', returnStatus: true)
          // 사람이 읽는 표는 이미 만든 JSON 을 변환해 얻는다 (재스캔 없음). 결과는 워크스페이스로 옮겨 아카이브한다
          sh '''
            docker run --rm -u 1000:1000 -v /home/ubuntu/jenkins-work/trivy-out:/out -e TRIVY_CACHE_DIR=/tmp \
              "aquasec/trivy:$TRIVY_VERSION" convert --format table --output /out/trivy-report.txt /out/trivy.json || true
            mkdir -p trivy
            rm -f trivy/trivy.json trivy/trivy-report.txt
            cp /home/ubuntu/jenkins-work/trivy-out/trivy.json trivy/ 2>/dev/null || true
            cp /home/ubuntu/jenkins-work/trivy-out/trivy-report.txt trivy/ 2>/dev/null || true
          '''
          // 집계·기준 비교는 셸에서 한다 (Groovy 형변환은 파이프라인 샌드박스 승인이 필요할 수 있다).
          // 한 줄로 "CRITICAL HIGH 직전CRITICAL 늘었나" 를 받는다. 기준이 없으면 세 번째 칸이 '-'
          def s = sh(script: '''
            J=trivy/trivy.json
            C=$(grep -o '"Severity": *"CRITICAL"' "$J" 2>/dev/null | wc -l | tr -d " ")
            H=$(grep -o '"Severity": *"HIGH"' "$J" 2>/dev/null | wc -l | tr -d " ")
            P=""
            f=$(grep -l '"trivy"' "$RELEASES"/deploy-*.json 2>/dev/null | sort -V | tail -1)
            if [ -n "$f" ]; then P=$(grep -o '"critical": *"*[0-9][0-9]*"*' "$f" | head -1 | tr -dc "0-9"); fi
            NEW=no
            if [ -n "$P" ] && [ "$C" -gt "$P" ]; then NEW=yes; fi
            echo "$C $H ${P:--} $NEW"
          ''', returnStdout: true).trim().split(' ')
          if (rc != 0) {
            // 스캔을 못 했으면 '취약점 없음'이 아니라 '모른다'다. 개수를 기록에 남기면 다음 빌드의 기준이 0 으로 내려가,
            // 그대로인 이미지가 '새 CRITICAL' 로 보인다. 그래서 실패한 스캔은 기록하지 않고 경고만 남긴다
            echo "Trivy 스캔 실패 (rc=${rc}). classet-backend:${env.BUILD_TAG_ID} 의 취약점을 확인하지 못했다"
            env.WARNINGS = "${env.WARNINGS ?: ''}Trivy 스캔 실패(rc=${rc}); "
            unstable('Trivy 스캔 자체가 실패했다. 이미지 취약점을 확인하지 못한 채 배포한다')
          } else {
            env.TRIVY_CRITICAL = s[0]
            env.TRIVY_HIGH = s[1]
            echo "Trivy ${env.TRIVY_VERSION} classet-backend:${env.BUILD_TAG_ID} → CRITICAL ${s[0]} / HIGH ${s[1]} (직전 CRITICAL ${s[2]}). 자세한 내용은 아카이브의 trivy-report.txt"
            if (s[3] == 'yes') {
              env.WARNINGS = "${env.WARNINGS ?: ''}새 CRITICAL 취약점(${s[2]}→${s[0]}); "
              unstable("CRITICAL 취약점이 늘었다 (${s[2]} → ${s[0]}). 배포는 계속하고 경고만 남긴다")
            }
          }
        }
      }
      post {
        always {
          archiveArtifacts artifacts: 'trivy/**', allowEmptyArchive: true
        }
      }
    }

    // 병합은 "내 작업을 합친다"는 행위고 배포는 "지금 사용자에게 내보낸다"는 행위다. dev push 자동 배포는
    // 둘을 한 동작으로 묶어 버려 배포를 결정하는 자리가 없다. 2026-09-17 배포 #110 이 그래서 나갔다 —
    // 선행 작업이 필요한 변경인데 병합하는 사람 머릿속에 그 질문이 뜰 자리가 없었다.
    //
    // 다만 BE 가 바뀔 때마다 물으면 대부분 "필요 없음"이라 반사적으로 누르게 되고, 그러면 절차가 문서에만
    // 있던 9/17 과 같은 상태로 돌아간다. 그래서 선행 작업이 실제로 필요할 수 있는 변경 — 마이그레이션이나
    // data-backfill 이 바뀐 배포(2단계 RISKY_CHANGED) — 에서만 멈춘다. #110 은 flyway 10→11 이라 걸리고,
    // 코드만 바뀐 배포는 그대로 나간 뒤 8a 와 fallback 알림이 뒤를 본다.
    //
    // input 은 steps 안의 스텝으로 둔다. 선언형 input 지시자는 문구를 파이프라인 시작 때 정해서 뒤 단계에서 정한
    // 묻는 이유·경고를 넣지 못한다. 대기 중 실행기 1 개를 잡는 것은 지시자도 같다 — 맨 위 agent any 가 파이프라인 전체에
    // 노드를 잡기 때문이다 (2026-09-21 임시 잡 실측: 지시자 문구 X=?, 스텝 X=값 / 둘 다 대기 중 실행기 1→2).
    // 실행기는 2 개라 승인 대기 중에도 MR 검증 잡은 나머지 하나로 돈다.
    //
    // 승인 대기 알림도 여기서 보낸다. 백필만 바뀌어 6단계를 건너뛴 배포에도 알림이 나간다.
    // FAILED_STAGE 를 먼저 바꿔 두어 타임아웃 ABORTED 알림이 이 단계를 가리키게 한다 (2026-09-21 빌드 #147).
    //
    // 30 분 안에 아무도 안 누르면 ABORTED 로 끝난다 (post 의 aborted 가 Mattermost 로 알린다).
    // 시간 초과 시 자동 통과는 두지 않는다 — 그러면 이 단계를 둔 이유가 없어진다.
    //
    // 승인 화면과 알림에 묻는 이유(바뀐 마이그레이션 파일)와 이 빌드의 경고(BE 테스트 실패 건수 등)를 같이 보여 준다.
    // 2026-09-21 #153 은 BE 테스트 66건 실패가 이 화면에 없었다 (04). 버튼 이름 '배포한다'는 07 17번이 참조하므로 그대로 둔다
    stage('6a 배포 승인') {
      when { environment name: 'RISKY_CHANGED', value: 'true' }
      options { timeout(time: 30, unit: 'MINUTES') }
      steps {
        script {
          env.FAILED_STAGE = env.STAGE_NAME
          notifyAwait()
          // 다른 입력 없이 submitterParameter 만 두면 승인한 사람의 ID 가 반환된다. id 는 승인 주소(input/Deploy)를 고정한다
          def approver = input(
            id: 'Deploy',
            message: "이 커밋을 운영에 배포한다. 선행 작업(마이그레이션 뒤 백필·refresh 같은 것)이 필요한 변경인가? 필요하면 배포 직후 실행할 준비가 됐는가? (Back/data-backfill/README.md) / 승인을 묻는 이유: ${env.RISKY_REASON ?: '?'} / 이 빌드의 경고: ${env.WARNINGS ?: '없음'}",
            ok: '배포한다',
            submitterParameter: 'DEPLOY_APPROVER'
          )
          env.APPROVER = approver ?: '(미상)'
          echo "배포 승인: ${env.APPROVER}"
        }
      }
    }

    stage('7 백엔드 배포') {
      when { environment name: 'BE_CHANGED', value: 'true' }
      steps {
        script { env.FAILED_STAGE = env.STAGE_NAME }
        // .env 는 BACKEND_TAG 한 줄만 바꾼다 (sed -i 는 600 권한을 유지한다). 롤백은 이 값을 이전 태그로 되돌리는 것 (05 §14.3)
        // backend 만 재생성한다 (--no-deps). db 는 healthy 를 먼저 확인하고, nginx 는 7a 에서 conf 변경 때만 reload 한다
        sh '''
          cd "$INFRA"
          $COMPOSE ps --status running db | grep -q "healthy" || { echo "db 가 healthy 가 아니다. 배포 중단"; $COMPOSE ps db; exit 1; }
          sed -i "s/^BACKEND_TAG=.*/BACKEND_TAG=$BUILD_TAG_ID/" .env
          grep -q "^BACKEND_TAG=$BUILD_TAG_ID$" .env
          $COMPOSE config --quiet
          $COMPOSE up -d --no-deps backend
        '''
      }
    }

    stage('7a nginx 반영') {
      when { environment name: 'NGINX_CHANGED', value: 'true' }
      steps {
        script { env.FAILED_STAGE = env.STAGE_NAME }
        // conf 는 bind mount 라 파일은 이미 바뀌어 있다. 문법 검사 뒤 reload. compose 의 nginx 정의 변경은 수동 (05 §14.6)
        sh '''
          cd "$INFRA"
          $COMPOSE exec -T nginx nginx -t
          $COMPOSE exec -T nginx nginx -s reload
        '''
      }
    }

    stage('8 헬스체크 게이트') {
      when { environment name: 'BE_CHANGED', value: 'true' }
      steps {
        script { env.FAILED_STAGE = env.STAGE_NAME }
        // 2초 간격 최대 120초. Flyway 실패·기동 실패는 여기서 걸린다. 실패하면 backend 로그를 남기고 중단 (FE 교체 전).
        // 자동 복구는 없다. 실패 알림을 보고 05 §14.3 으로 되돌린다 (이전 태그는 기록·알림에 있다)
        sh '''
          cd "$INFRA"
          ok=0
          for i in $(seq 1 60); do
            if curl -fsS --max-time 3 http://backend:8080/actuator/health 2>/dev/null | grep -q '"UP"'; then ok=1; break; fi
            sleep 2
          done
          if [ "$ok" != 1 ]; then
            echo "헬스체크 실패 (120s). backend 로그:"; $COMPOSE logs --tail=100 backend
            exit 1
          fi
          # nginx 경유도 확인 (라우팅·resolver). docker 대역이라 allow 규칙을 통과한다
          NGINX_IP=$(getent hosts nginx | awk '{print $1}')
          curl -fsSk --max-time 5 --resolve "$DOMAIN:443:$NGINX_IP" "https://$DOMAIN/actuator/health" | grep -q '"UP"'
          # 핵심 API 스모크: 없는 계정 로그인 → 401 AUTH_INVALID_CREDENTIALS. nginx → Spring → DB 조회까지 한 번 왕복한다 (04 2026-09-10 실측 401)
          code=$(curl -sk -o /dev/null -w '%{http_code}' --max-time 5 --resolve "$DOMAIN:443:$NGINX_IP" -X POST -H 'Content-Type: application/json' \
            -d '{"email":"smoke@classet.invalid","password":"smoke-invalid-password"}' "https://$DOMAIN/api/auth/login")
          [ "$code" = 401 ] || { echo "로그인 스모크 실패 ($code, 401 기대)"; exit 1; }
          echo "헬스체크·스모크 통과: classet-backend:$BUILD_TAG_ID"
        '''
      }
    }

    // 헬스체크는 "떴는가"만 본다. 이 단계는 "뜬 것이 제대로 된 경로로 도는가"를 본다.
    // 2026-09-17 배포 #110 은 헬스체크를 통과했지만 배포 뒤 관리자 psql 로 돌려야 할
    // refresh-asset-availability.sql 이 실행되지 않아 종목 가용성 조회가 7시간 동안
    // 원본 가격 fallback 으로 돌았다 (요청 최대 132 초). 부하 측정을 하다 우연히 발견했다.
    //
    // 경고 모드다. 4단계와 같은 이유로 배포를 막지 않는다 — 팀 전체가 쓰는 dev 배포 경로라
    // 처음부터 차단으로 걸면 배포가 멈춘다. 차단으로 바꿀지는 몇 번 돌려 보고 정한다.
    // 선행 작업은 사람이 관리자 psql 로 하는 것이라 자동 복구도 하지 않는다.
    //
    // asset_missing_streak 은 게이트 조건에 넣지 않는다. 결측 구간이 없으면 0 행이 정상이다
    // (04 2026-09-17 사후 확인 "서수 2,842·결측 0행", 2026-09-20 운영 실측 READY|2842|0).
    stage('8a 준비 상태 확인') {
      when { environment name: 'BE_CHANGED', value: 'true' }
      steps {
        script {
          env.FAILED_STAGE = env.STAGE_NAME
          // 166·483 행과 같은 방식으로 붙는다. 값이 아니라 status 와 행 수만 읽는다.
          // -tA 기본 구분자가 | 라 한 줄로 받는다 (예: READY|2842|0).
          // 판정은 셸에서 끝낸다 — 이 파일이 이미 쓰고 있는 Groovy 메서드(.trim·.startsWith)만 쓰려는 것이다.
          def verdict = sh(script: '''
            cd "$INFRA"
            row=$($COMPOSE exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "select status, (select count(*) from trading_calendar_ordinal), (select count(*) from asset_missing_streak) from asset_availability_metadata where singleton"' 2>/dev/null)
            status=$(echo "$row" | cut -d"|" -f1)
            ord=$(echo "$row" | cut -d"|" -f2)
            streak=$(echo "$row" | cut -d"|" -f3)
            if [ "$status" = READY ] && [ -n "$ord" ] && [ "$ord" != 0 ]; then
              echo "OK status=$status ordinal=$ord streak=$streak"
            else
              echo "NG status=${status:-NONE} ordinal=${ord:-0} streak=${streak:-?}"
            fi
          ''', returnStdout: true).trim()
          if (verdict.startsWith('OK')) {
            echo "준비 상태 정상 — ${verdict}"
          } else {
            env.WARNINGS = "${env.WARNINGS ?: ''}준비 상태 미완(${verdict}); "
            unstable("종목 가용성 파생 데이터가 준비되지 않았다 [${verdict}]. 관리자 psql 로 Back/data-backfill/load/refresh-asset-availability.sql 1회 → verify-prices → benchmark 순서로 실행한다 (Back/data-backfill/README.md, 04 2026-09-17). 배포는 계속")
          }
        }
      }
    }

    stage('9 프론트 배포') {
      when { environment name: 'FE_CHANGED', value: 'true' }
      steps {
        script { env.FAILED_STAGE = env.STAGE_NAME }
        // BE 헬스체크 뒤에 둔다. BE 가 실패하면 화면도 그대로여야 한다 (01 §5).
        // 항상 새 디렉터리 releases/<빌드 태그> 에 만든다. 같은 SHA 를 다시 배포해도 서비스 중인 디렉터리는 건드리지 않는다.
        // 임시 디렉터리(.tmp-*)에 복사한 뒤 mv -T 로 한 번에 넣고, current 는 임시 링크 → mv -Tf 로 교체한다 (빈 순간 없음)
        sh '''
          cd "$WWW"
          rm -rf releases/.tmp-*
          tmp="releases/.tmp-$BUILD_TAG_ID"; dst="releases/$BUILD_TAG_ID"
          [ ! -e "$dst" ] || { echo "$dst 가 이미 있다 (같은 빌드 번호 재실행?). 덮어쓰지 않는다"; exit 1; }
          mkdir -p "$tmp" && cp -r "$REPO/Front/dist/." "$tmp/"
          mv -T "$tmp" "$dst"
          ln -sfn "$dst" current.tmp && mv -Tf current.tmp current
          echo "current → $(readlink current)"
          # 스모크: 실제로 서비스되는 index.html 과 첫 JS 자산이 방금 만든 디렉터리의 것과 같은지 해시로 확인한다
          NGINX_IP=$(getent hosts nginx | awk '{print $1}')
          served=$(curl -fsSk --max-time 5 --resolve "$DOMAIN:443:$NGINX_IP" "https://$DOMAIN/" | sha256sum | cut -d' ' -f1)
          local=$(sha256sum "$dst/index.html" | cut -d' ' -f1)
          [ "$served" = "$local" ] || { echo "index.html 해시 불일치 (served $served / local $local)"; exit 1; }
          asset=$(grep -oE '/assets/[^"]+\\.js' "$dst/index.html" | head -1)
          if [ -n "$asset" ]; then
            a1=$(curl -fsSk --max-time 5 --resolve "$DOMAIN:443:$NGINX_IP" "https://$DOMAIN$asset" | sha256sum | cut -d' ' -f1)
            a2=$(sha256sum "$dst$asset" | cut -d' ' -f1)
            [ "$a1" = "$a2" ] || { echo "자산 해시 불일치 $asset"; exit 1; }
          fi
          echo "FE 배포 완료: $dst"
        '''
      }
    }

    stage('10 배포 기록') {
      steps {
        script {
          env.FAILED_STAGE = env.STAGE_NAME
          def beTag = sh(script: 'grep "^BACKEND_TAG=" "$INFRA/.env" | cut -d= -f2', returnStdout: true).trim()
          def imageId = sh(script: "docker image inspect classet-backend:${beTag} --format '{{.Id}}' 2>/dev/null || true", returnStdout: true).trim()
          def feDir = sh(script: 'readlink "$WWW/current" 2>/dev/null || true', returnStdout: true).trim()
          def feHash = sh(script: 'sha256sum "$WWW/current/index.html" 2>/dev/null | cut -d" " -f1 || true', returnStdout: true).trim()
          def flywayAfter = sh(script: '''cd "$INFRA" && $COMPOSE exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "select version from flyway_schema_history where success order by installed_rank desc limit 1"' 2>/dev/null || true''', returnStdout: true).trim()
          record.backend = [tag: beTag, image_id: imageId]
          record.frontend = [dir: feDir, index_sha256: feHash]
          record.flyway_after = flywayAfter
          record.env_hash = env.ENV_HASH
          // 누가 배포를 승인했나 (6a). FE·문서만 바뀐 배포는 승인 단계를 건너뛰므로 null 이다
          record.approved_by = env.APPROVER
          record.checks = [db_integration: 'skipped']
          // 6단계 스캔 결과. 다음 빌드가 이 값을 기준으로 "CRITICAL 이 늘었는지"를 본다.
          // 스캔이 돌지 않았으면(BE 변경 없음) 넣지 않는다 — 넣으면 기준이 0 으로 리셋된다
          if (env.TRIVY_CRITICAL) {
            record.trivy = [scanner: "trivy ${env.TRIVY_VERSION}", image: "classet-backend:${env.BUILD_TAG_ID}",
                            critical: env.TRIVY_CRITICAL, high: env.TRIVY_HIGH]
          }
          record.warnings = env.WARNINGS ?: ''
          record.status = 'deployed'
          record.finished_at = nowIso()
          saveRecord(record)
          archiveArtifacts artifacts: 'deploy-record.json', allowEmptyArchive: true
          // 여기까지 왔으면 이번 커밋의 배포 대상은 전부 반영됐다 (바뀐 게 없어도 성립). post 가 마커·latest.json 을 갱신한다
          env.DEPLOY_DONE = 'true'
        }
      }
    }

    // 배포와 기록이 끝난 뒤 참고용으로 분석한다. 토큰 미설정·2노드 Spark 작업 중에는 스크립트가 건너뛴다 (Infra/sonarqube/README.md).
    // 분석 실패·품질 기준 미달·시간 초과는 이 단계만 UNSTABLE 로 표시하고 빌드 결과는 바꾸지 않는다 — 빌드가 UNSTABLE 이면
    // deploy 상태가 failed 라 릴리스 MR 이 막힌다 (11 정리와 같은 이유). unstable() 은 빌드 결과까지 바꾸므로 쓰지 않고
    // error 를 던져 catchError(buildResult: 'SUCCESS') 가 잡게 한다. 앞 단계에서 이미 UNSTABLE 이면 그 결과는 그대로다.
    // 시간 제한은 Jenkins timeout 단계가 아니라 셸 timeout 으로 건다. timeout 단계는 '중단'으로 분류돼 catchError 가 다시 던지고
    // 빌드가 ABORTED 가 된다. 사람이 누른 중단만 그대로 전파한다 (catchInterruptions: false)
    // 스크립트 종료 코드 3 은 품질 기준 미달(분석은 /sonar/ 에 올라감)이라 분석 실패와 나눠 알린다.
    // 10 단계가 기록을 먼저 썼으므로 이 단계의 경고는 기록에 다시 덧붙인다 (post 가 latest.json 을 이 기록으로 돌린다)
    stage('10a SonarQube 분석') {
      when { expression { env.BE_CHANGED == 'true' || env.FE_CHANGED == 'true' } }
      steps {
        script {
          env.FAILED_STAGE = env.STAGE_NAME
          // 전체 제한(options timeout 40분) 안에 분석(최대 12분 30초)과 11 정리·post 가 들어가야 한다. 6a 승인 대기가 길었으면 건너뛴다.
          // 40 - 12.5 - 2.5(여유) = 25분. 비교는 셸에서 한다 (Groovy 숫자 변환은 샌드박스 승인이 필요할 수 있다. 6단계와 같은 방식)
          def t = sh(script: """
            m=\$(( (\$(date +%s) * 1000 - ${currentBuild.startTimeInMillis}) / 60000 ))
            if [ "\$m" -gt 25 ]; then echo "\$m skip"; else echo "\$m run"; fi
          """, returnStdout: true).trim().split(' ')
          if (t[1] == 'skip') {
            echo "SonarQube: 빌드 시작 뒤 ${t[0]}분이 지나 전체 제한(40분) 안에 끝나지 않을 수 있어 분석을 건너뛴다"
            env.WARNINGS = "${env.WARNINGS ?: ''}SonarQube 건너뜀(${t[0]}분 경과); "
          } else {
            catchError(buildResult: 'SUCCESS', stageResult: 'UNSTABLE', catchInterruptions: false) {
              // 스크립트 안의 분석 컨테이너 제한(600초 + 20초)보다 길게 둔 뒷받침이다. 124 는 시간 초과, 137 은 유예 뒤 강제 종료
              def rc = sh(script: 'timeout --kill-after=30s 12m bash "$REPO/Infra/scripts/sonar-scan.sh"', returnStatus: true)
              if (rc != 0) {
                def why = (rc == 124 || rc == 137) ? '시간 초과' : (rc == 3 ? '품질 기준 미달' : '분석 실패')
                def seen = (rc == 3) ? '분석 결과는 /sonar/ 에 반영됐다' : '이번 분석은 /sonar/ 에 반영되지 않았을 수 있다'
                env.WARNINGS = "${env.WARNINGS ?: ''}SonarQube ${why}(rc=${rc}, 빌드 결과 영향 없음); "
                error("SonarQube ${why} (rc=${rc}). 배포는 끝났고 빌드 결과는 바꾸지 않는다. ${seen}")
              }
            }
          }
          if ((env.WARNINGS ?: '') != (record.warnings ?: '')) {
            record.warnings = env.WARNINGS ?: ''
            saveRecord(record)
            echo "배포 기록 경고 갱신: ${record.warnings}"
          }
        }
      }
    }

    stage('11 정리') {
      when { environment name: 'DEPLOY_DONE', value: 'true' }
      steps {
        script { env.FAILED_STAGE = env.STAGE_NAME }
        // 배포가 끝난 뒤에만. 현재·직전·pinned(릴리스 태그) 는 항상 남기고, 나머지 빌드 태그 중 최근 KEEP 개를 유지한다.
        // docker image prune 은 하지 않는다 (다른 이미지까지 지운다). 수동 정리는 05 §14.6
        // 항목별로 지우고, 못 지운 항목(다른 컨테이너가 쓰는 이미지 등)은 로그만 남기고 넘어간다. 뒷정리 실패가 배포 결과를
        // FAILURE 로 바꾸면 안 된다 (04 2026-09-21 #150·#151). WARNINGS 에도 넣지 않는다 — UNSTABLE 도 deploy 상태가 failed 라 릴리스가 막힌다
        // 후보를 거르는 grep 은 남는 줄이 없으면 1 로 끝나서 || true 를 둔다 (지울 것이 없는 정상 상태). 목록 조회 실패는 그대로 실패시킨다
        sh '''#!/bin/bash
          set -euo pipefail
          keep_list=$(printf '%s\\n' "$BUILD_TAG_ID" "$PREV_BE_TAG" "$(basename "${PREV_FE:-none}")" $(cat "$RELEASES/pinned" 2>/dev/null || true) | grep -v '^$' | sort -u)
          echo "보호 목록:"; echo "$keep_list"
          tags=$(docker image ls classet-backend --format '{{.Tag}}')
          old_tags=$(echo "$tags" | grep -v '^latest$' | grep -vxF -f <(echo "$keep_list") | tail -n +$((KEEP + 1)) || true)
          for tag in $old_tags; do
            docker image rm "classet-backend:$tag" || echo "정리 건너뜀: classet-backend:$tag"
          done
          docker image ls classet-backend
          cd "$WWW/releases"
          dirs=$(ls -1dt */ | sed 's#/$##')
          old_dirs=$(echo "$dirs" | grep -vxF -f <(echo "$keep_list") | tail -n +$((KEEP + 1)) || true)
          for dir in $old_dirs; do
            rm -rf -- "$dir" || echo "정리 건너뜀: releases/$dir"
          done
          ls -1dt */ | sed 's#/$##'
        '''
      }
    }
  }

  post {
    always {
      script {
        // 배포 단계가 전부 끝났으면 결과가 UNSTABLE(경고) 이어도 기준점을 옮긴다. 실패·중단이면 옮기지 않는다
        if (env.DEPLOY_DONE == 'true') {
          sh 'echo "$SHA" > "$LAST_DEPLOY" && ln -sfn "deploy-$BUILD_NUMBER.json" "$RELEASES/latest.json"'
          echo "배포 완료 ${env.BUILD_TAG_ID} (BE=${env.BE_CHANGED}, FE=${env.FE_CHANGED}, NGINX=${env.NGINX_CHANGED}, 경고=${env.WARNINGS ?: '없음'})"
        } else if (record.build) {
          // 운영 변경 전에 만든 기록에 실패 결과를 덧붙인다. latest.json 은 건드리지 않는다
          record.status = 'failed'
          record.failed_stage = env.FAILED_STAGE
          record.finished_at = nowIso()
          saveRecord(record)
        }
      }
    }
    unstable { script { notify('UNSTABLE') } }
    failure  { script { notify('FAILURE') } }
    aborted  { script { notify('ABORTED') } }
    // 다른 post 조건이 전부 끝난 뒤라 결과가 확정돼 있다. always 가 실패해 FAILURE 가 되면 그것도 failed 로 게시된다
    cleanup  { script { deployStatus(currentBuild.currentResult) } }
  }
}
