#!/usr/bin/env bash
# dev 배포 완료 후 실행. 비밀값을 source/명령 인자로 넘기지 않는다.
# 종료 코드: 0 성공·건너뜀 / 3 분석은 올라갔고 품질 기준만 미달 / 그 밖의 0 아닌 값은 분석 실패 (Jenkinsfile 10a 가 나눠 알린다)
set -euo pipefail
set +x
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
ENV_FILE="$ROOT/Infra/sonarqube/.env"
if [ ! -f "$ENV_FILE" ] || ! grep -qE '^SONAR_TOKEN=.+$' "$ENV_FILE"; then
  echo 'SonarQube: 분석 토큰 미설정, 분석 건너뜀 (Infra/sonarqube/.env).'
  exit 0
fi
if [ "$(grep -c '^SONAR_TOKEN=' "$ENV_FILE")" -ne 1 ] || ! grep -qE '^SONAR_TOKEN=[A-Za-z0-9_]+$' "$ENV_FILE"; then
  echo 'SonarQube: SONAR_TOKEN 형식 또는 중복 키 오류 (값은 출력하지 않음).' >&2
  exit 1
fi
# 2노드 Spark 작업(서비스 서버 NodeManager 컨테이너가 데이터 서버 YARN 에 붙은 상태) 중에는 분석하지 않는다.
# 분석은 테스트를 다시 돌려 CPU 2개·메모리 3GB 를 몇 분 쓴다. 실험 측정값과 백필 작업 시간이 흔들린다 (08 §4, 04 2026-09-22).
# 반대로 분석이 도는 중에는 nm-ctl.sh start 가 시작을 거부한다. grep -q 는 쓰지 않는다 (먼저 끝나면 pipefail 에서 docker 가 SIGPIPE 로 실패한다)
if docker ps --format '{{.Names}}' | grep -x 'classet-nm' >/dev/null; then
  echo 'SonarQube: 2노드 Spark 작업 중(classet-nm 실행 중)이라 분석 건너뜀. 다음 BE/FE 배포에서 분석한다.'
  exit 0
fi
# 분석 버전 = 배포 빌드 태그. 새 코드 기준(Previous version)이 "직전 분석 뒤 바뀐 코드"가 되어 품질 기준을 배포마다 판정한다.
# 고정 버전(build.gradle 의 0.0.1-SNAPSHOT)이면 새 코드가 첫 분석부터 계속 쌓여 한 번 미달하면 계속 미달이다 (04 2026-09-22 #179·#180).
# 수동 실행은 커밋 SHA 에 -manual 을 붙인다
VERSION=${BUILD_TAG_ID:-$(git -C "$ROOT" rev-parse --short=7 HEAD)-manual}
case "$VERSION" in
  '' | *[!A-Za-z0-9._-]*) echo 'SonarQube: 분석 버전 형식 오류' >&2; exit 1 ;;
esac

umask 077
TOKEN_FILE=$(mktemp /home/ubuntu/jenkins-work/sonar-token.XXXXXX)
SCAN_LOG=$(mktemp /home/ubuntu/jenkins-work/sonar-scan-log.XXXXXX)
SCAN_NAME="classet-sonar-scan-$$"
cleanup() {
  docker rm -f "$SCAN_NAME" >/dev/null 2>&1 || true
  rm -f "$TOKEN_FILE" "$SCAN_LOG"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
awk '/^SONAR_TOKEN=/ { print; exit }' "$ENV_FILE" > "$TOKEN_FILE"
mkdir -p /home/ubuntu/jenkins-work/cache/gradle
# test 재실행: FE만 바뀐 배포에서도 같은 커밋의 바이트코드·JaCoCo를 만든다.
# Testcontainers가 쓰는 임시 DB만 사용하며 운영 DB 환경변수는 전달하지 않는다.
# host 네트워크는 Testcontainers 동적 포트용. SonarQube는 컨테이너 사설 IP로 접근한다.
SONAR_IP=$(docker inspect -f '{{with index .NetworkSettings.Networks "classet-net"}}{{.IPAddress}}{{end}}' "${SONAR_CONTAINER:-classet-sonar-sonarqube-1}")
[ -n "$SONAR_IP" ] || { echo 'SonarQube: 컨테이너 IP 없음' >&2; exit 1; }
echo "SonarQube: 분석 버전 $VERSION"
# 출력은 그대로 보여 주면서 파일에도 남긴다. 실패가 품질 기준 미달(분석은 올라감)인지 분석 자체의 실패인지 가르기 위해서다
set +e
timeout --signal=TERM --kill-after=20s 600 docker run --rm --name "$SCAN_NAME" --init --memory=3g --cpus=2 \
  -u 1000:1000 --group-add "$(stat -c %g /var/run/docker.sock)" --network host \
  --env-file "$TOKEN_FILE" -e HOME=/tmp -e CI=true -e GRADLE_USER_HOME=/gradle-cache \
  -e "SONAR_HOST_URL=http://$SONAR_IP:9000/sonar" \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v "$ROOT:/repo" -w /repo/Back \
  -v /home/ubuntu/jenkins-work/cache/gradle:/gradle-cache \
  eclipse-temurin:21-jdk-jammy \
  ./gradlew --no-daemon --max-workers=2 -Dorg.gradle.jvmargs=-Xmx768m \
    test sonar -Dsonar.qualitygate.wait=true -Dsonar.qualitygate.timeout=180 "-Dsonar.projectVersion=$VERSION" 2>&1 | tee "$SCAN_LOG"
rc=${PIPESTATUS[0]}
set -e
if [ "$rc" -ne 0 ] && grep -q 'QUALITY GATE STATUS: FAILED' "$SCAN_LOG"; then
  echo 'SonarQube: 분석은 /sonar/ 에 올라갔고 품질 기준만 통과하지 못했다 (종료 코드 3).'
  exit 3
fi
exit "$rc"
