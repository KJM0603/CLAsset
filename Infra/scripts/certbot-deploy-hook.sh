#!/bin/bash
# certbot 갱신이 성공했을 때만 실행된다. /etc/letsencrypt/renewal-hooks/deploy/ 에 설치한다 (05 §11).
# nginx 컨테이너가 새 인증서를 읽도록 reload 한다. 인증서는 /etc/letsencrypt 가 ro 마운트돼 있어 파일은 이미 보인다.
set -euo pipefail

COMPOSE_DIR=/home/ubuntu/S15P21A607/Infra

cd "$COMPOSE_DIR"
if docker compose -f docker-compose.yml -f docker-compose.prod.yml exec -T nginx nginx -s reload; then
  logger -t certbot-deploy-hook "nginx reloaded for ${RENEWED_DOMAINS:-unknown}"
else
  logger -t certbot-deploy-hook "nginx reload FAILED for ${RENEWED_DOMAINS:-unknown}"
  exit 1
fi
