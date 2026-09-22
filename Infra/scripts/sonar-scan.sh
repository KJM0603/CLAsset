#!/usr/bin/env bash
# dev 배포 완료 후 실행. 비밀값을 source/명령 인자로 넘기지 않는다.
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

umask 077
TOKEN_FILE=$(mktemp /home/ubuntu/jenkins-work/sonar-token.XXXXXX)
SCAN_NAME="classet-sonar-scan-$$"
cleanup() {
  docker rm -f "$SCAN_NAME" >/dev/null 2>&1 || true
  rm -f "$TOKEN_FILE"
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
timeout --signal=TERM --kill-after=20s 600 docker run --rm --name "$SCAN_NAME" --init --memory=3g --cpus=2 \
  -u 1000:1000 --group-add "$(stat -c %g /var/run/docker.sock)" --network host \
  --env-file "$TOKEN_FILE" -e HOME=/tmp -e CI=true -e GRADLE_USER_HOME=/gradle-cache \
  -e "SONAR_HOST_URL=http://$SONAR_IP:9000/sonar" \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v "$ROOT:/repo" -w /repo/Back \
  -v /home/ubuntu/jenkins-work/cache/gradle:/gradle-cache \
  eclipse-temurin:21-jdk-jammy \
  ./gradlew --no-daemon --max-workers=2 -Dorg.gradle.jvmargs=-Xmx768m \
    test sonar -Dsonar.qualitygate.wait=true -Dsonar.qualitygate.timeout=180
