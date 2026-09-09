// 서비스 서버 배포 파이프라인. 설계는 Infra/docs/01-인프라-아키텍처.md §5, 서버 절차는 05 §13.
//
// 실행 주체: 서비스 서버의 jenkins 컨테이너 (DooD). 서버 클론 /home/ubuntu/S15P21A607 을 호스트와 같은 경로로 마운트해
// 그 안에서 git 동기화 → 빌드 → compose 를 한다. 잡 워크스페이스에는 클론하지 않는다 (skipDefaultCheckout).
// 이 파일은 Jenkins 가 dev 의 것을 읽는다 (잡 정의: Infra/jenkins/casc.yaml). 수정도 dev 병합 뒤에 반영된다.
//
// 아직 골격인 단계 (01 §12 일정 9/15~ 게이트 보강): 4 테스트·JaCoCo, 6 Trivy, post 의 Mattermost 알림.
// jenkins 자기 자신은 이 파이프라인이 갱신하지 않는다. 이미지·casc.yaml 이 바뀌면 사람이 05 §13.3 을 다시 한다.

pipeline {
  agent any

  options {
    skipDefaultCheckout()
    disableConcurrentBuilds()
    timestamps()
    timeout(time: 30, unit: 'MINUTES')
  }

  environment {
    REPO = '/home/ubuntu/S15P21A607'
    INFRA = '/home/ubuntu/S15P21A607/Infra'
    COMPOSE = 'docker compose -f docker-compose.yml -f docker-compose.prod.yml'
    WWW = '/home/ubuntu/classet-www'
    // 마지막으로 배포에 성공한 커밋. 변경 감지의 기준점. 없으면(첫 실행) 전부 배포한다
    LAST_DEPLOY = '/var/jenkins_home/classet-last-deployed-sha'
    KEEP = '5'
    DOMAIN = 'j15a607.p.ssafy.io'
  }

  stages {
    stage('1 서버 레포 동기화') {
      steps {
        dir(env.REPO) {
          sh '''
            git fetch origin dev
            git checkout -f dev
            git reset --hard origin/dev
            git log --oneline -1
          '''
          script {
            env.SHA = sh(script: 'git rev-parse --short=7 HEAD', returnStdout: true).trim()
          }
        }
      }
    }

    stage('2 변경 감지') {
      steps {
        dir(env.REPO) {
          script {
            def prev = sh(script: "cat '${env.LAST_DEPLOY}' 2>/dev/null || true", returnStdout: true).trim()
            def prevExists = prev && sh(script: "git cat-file -e ${prev}^{commit}", returnStatus: true) == 0
            def changed
            if (prevExists) {
              // 문서와 데이터 적재 스크립트는 배포 대상이 아니다 (01 §5)
              changed = sh(
                script: "git diff --name-only ${prev} HEAD -- Back Front Infra ':(exclude)Infra/docs' ':(exclude)Back/data-backfill'",
                returnStdout: true
              ).trim()
              echo "기준 ${prev} → ${env.SHA}. 변경 파일:\n${changed ?: '(없음)'}"
            } else {
              changed = 'ALL'
              echo '이전 배포 기록 없음 → 전부 배포'
            }
            def files = changed == 'ALL' ? [] : changed.split('\n').toList()
            env.BE_CHANGED = (changed == 'ALL' || files.any { it.startsWith('Back/') || it.startsWith('Infra/') }) ? 'true' : 'false'
            env.FE_CHANGED = (changed == 'ALL' || files.any { it.startsWith('Front/') }) ? 'true' : 'false'
            echo "BE_CHANGED=${env.BE_CHANGED} FE_CHANGED=${env.FE_CHANGED}"
          }
        }
      }
    }

    stage('3 환경변수 검증') {
      steps {
        dir(env.INFRA) {
          script {
            // 값은 출력하지 않는다. 해시만 남겨 어떤 설정으로 배포됐는지 추적한다 (01 §6). BACKEND_TAG 는 배포마다 바뀌므로 빼고 잰다
            sh 'echo ".env (BACKEND_TAG 제외) sha256: $(grep -v "^BACKEND_TAG=" .env | sha256sum | cut -c1-12)"'
            def rc = sh(script: 'bash scripts/check-env.sh .env.example .env', returnStatus: true)
            if (rc == 1) { error('환경변수 계약 위반. 빌드 전에 중단') }
            if (rc == 2) { unstable('환경변수 경고 (죽은 키 등). 배포는 계속') }
          }
        }
      }
    }

    stage('4 테스트·품질 게이트') {
      steps {
        echo '[예정] gradle test → JaCoCo → Trivy fs. 9/15~ 게이트 보강 (01 §12). Testcontainers 는 DooD 에서 호스트 게이트웨이 설정이 필요해 별도 검증 후 켠다'
      }
    }

    stage('5 빌드') {
      parallel {
        stage('BE 이미지') {
          when { environment name: 'BE_CHANGED', value: 'true' }
          steps {
            dir(env.REPO) {
              // SHA + latest 이중 태그. .env 의 BACKEND_TAG 가 배포 버전이고 latest 는 별칭 (01 §5 롤백)
              sh 'docker build -t classet-backend:$SHA -t classet-backend:latest Back'
            }
          }
        }
        stage('FE 산출물') {
          when { environment name: 'FE_CHANGED', value: 'true' }
          steps {
            dir(env.REPO) {
              // Node 버전은 Front/.nvmrc 가 정본. 호스트 경로를 -v 로 넘기므로 REPO 는 컨테이너·호스트 경로가 같아야 한다.
              // uid 1000 으로 돌려 node_modules·dist 가 root 소유가 되지 않게 한다 (다음 git 동기화가 지울 수 있어야 함)
              sh '''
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
    }

    stage('6 이미지 스캔') {
      when { environment name: 'BE_CHANGED', value: 'true' }
      steps {
        echo '[예정] Trivy image (CRITICAL 만 실패). 9/15~ 게이트 보강'
      }
    }

    stage('7 백엔드 배포') {
      when { environment name: 'BE_CHANGED', value: 'true' }
      steps {
        dir(env.INFRA) {
          // .env 는 BACKEND_TAG 한 줄만 바꾼다 (sed -i 는 600 권한을 유지한다). 롤백은 이 값을 이전 SHA 로 되돌리는 것 (01 §5)
          // up 대상은 이름을 명시한다. 서비스를 안 적으면 jenkins 자기 자신까지 재생성하려 든다
          sh '''
            sed -i "s/^BACKEND_TAG=.*/BACKEND_TAG=$SHA/" .env
            grep -q "^BACKEND_TAG=$SHA$" .env
            $COMPOSE config --quiet
            $COMPOSE up -d db backend nginx
            $COMPOSE exec -T nginx nginx -t
            $COMPOSE exec -T nginx nginx -s reload
          '''
        }
      }
    }

    stage('8 헬스체크 게이트') {
      when { environment name: 'BE_CHANGED', value: 'true' }
      steps {
        dir(env.INFRA) {
          // 2초 간격 최대 120초. Flyway 실패·기동 실패는 여기서 걸린다. 실패하면 backend 로그를 남기고 중단 (FE 교체 전)
          sh '''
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
            echo "헬스체크 통과: classet-backend:$SHA"
          '''
        }
      }
    }

    stage('9 옛 이미지 정리') {
      when { environment name: 'BE_CHANGED', value: 'true' }
      steps {
        // 통과 후에만. SHA 태그 최근 KEEP 개 유지 (image ls 는 최신순). latest 는 별칭이라 제외. 빌드 잔여 레이어는 dangling 정리
        sh '''
          docker image ls classet-backend --format '{{.Repository}}:{{.Tag}}' | grep -v ':latest$' | tail -n +$((KEEP + 1)) | xargs -r docker image rm
          docker image prune -f >/dev/null
          docker image ls classet-backend
        '''
      }
    }

    stage('10 프론트 배포') {
      when { environment name: 'FE_CHANGED', value: 'true' }
      steps {
        // BE 헬스체크 뒤에 둔다. BE 가 실패하면 화면도 그대로여야 한다 (01 §5).
        // releases/<SHA> 에 두고 current 를 상대 링크로 교체한다. nginx 는 부모 디렉터리를 마운트하므로 재시작 없이 반영된다
        sh '''
          rel="$WWW/releases/$SHA"
          rm -rf "$rel" && mkdir -p "$rel" && cp -r "$REPO/Front/dist/." "$rel/"
          ln -sfn "releases/$SHA" "$WWW/current.tmp" && mv -Tf "$WWW/current.tmp" "$WWW/current"
          readlink "$WWW/current"
          ls -1dt "$WWW"/releases/*/ | tail -n +$((KEEP + 1)) | xargs -r rm -rf
          NGINX_IP=$(getent hosts nginx | awk '{print $1}')
          code=$(curl -sk -o /dev/null -w '%{http_code}' --max-time 5 --resolve "$DOMAIN:443:$NGINX_IP" "https://$DOMAIN/")
          [ "$code" = 200 ] || { echo "FE 응답 $code (200 기대)"; exit 1; }
          echo "FE 배포 완료: releases/$SHA"
        '''
      }
    }
  }

  post {
    success {
      sh 'echo "$SHA" > "$LAST_DEPLOY"'
      echo "배포 완료 ${env.SHA} (BE=${env.BE_CHANGED}, FE=${env.FE_CHANGED})"
    }
    unstable {
      echo "[예정] Mattermost 알림 (UNSTABLE ${env.SHA})"
    }
    failure {
      // 게이트가 막은 건은 04-운영기록에 남긴다 (01 §5). 알림은 [예정]
      echo "[예정] Mattermost 알림 (FAILURE ${env.SHA})"
    }
  }
}
