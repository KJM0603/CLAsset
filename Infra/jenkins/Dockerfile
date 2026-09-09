# 서비스 서버 Jenkins 이미지. 공식 LTS 에 docker CLI + compose 플러그인 + 플러그인 목록을 얹는다 (01 §5, 05 §13).
# 서버에서 빌드한다 (레지스트리 없음):  docker compose -f docker-compose.yml -f docker-compose.prod.yml build jenkins
# DooD: 호스트 /var/run/docker.sock 을 마운트하고 compose 의 group_add 로 호스트 docker 그룹 GID 를 붙인다. 컨테이너 안에 데몬은 없다.
FROM jenkins/jenkins:lts-jdk21

USER root
# docker CLI 와 compose 플러그인만 (docker-ce 데몬은 설치하지 않는다). 저장소는 Docker 공식 apt
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl gnupg git \
 && install -m 0755 -d /etc/apt/keyrings \
 && curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc \
 && chmod a+r /etc/apt/keyrings/docker.asc \
 && echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
      > /etc/apt/sources.list.d/docker.list \
 && apt-get update \
 && apt-get install -y --no-install-recommends docker-ce-cli docker-compose-plugin \
 && rm -rf /var/lib/apt/lists/*

# 서버 클론(/home/ubuntu/S15P21A607)의 git fetch 가 호스트와 같은 credential store 를 쓴다 (05 §5). 파일은 compose 가 ro 로 마운트한다
RUN git config --system credential.helper 'store --file /home/ubuntu/.git-credentials'

USER jenkins
# 플러그인은 이미지에 굽는다. 화면에서 설치한 플러그인은 재빌드 시 사라지므로 plugins.txt 가 정본
COPY plugins.txt /usr/share/jenkins/ref/plugins.txt
RUN jenkins-plugin-cli --plugin-file /usr/share/jenkins/ref/plugins.txt

# 셋업 마법사 생략. 관리자 계정·잡·URL 은 JCasC(casc.yaml, compose 가 마운트) 가 만든다
ENV JAVA_OPTS="-Djenkins.install.runSetupWizard=false -Duser.timezone=Asia/Seoul"
ENV CASC_JENKINS_CONFIG=/var/jenkins_conf/casc.yaml
