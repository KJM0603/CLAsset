#!/bin/bash
# Infra/scripts/setup-server.sh — EC2 초기 셋업 (01-인프라-아키텍처.md §9 단계 3·4·5·7 중 비대화·비위험 부분)
#
# 사용: ./setup-server.sh service | data      (ubuntu 사용자로 실행. 내부에서 sudo)
#
# 재실행 안전: 각 단계는 목표 상태를 검사해 "unchanged / changed / FAILED(<이유>)" 로그를 남긴다.
#   - 파일 존재만으로 완료 처리하지 않는다 (버전·필수 파일·설정 내용으로 판정)
#   - 불완전한 설치는 자동 삭제하지 않고 명확히 실패한다 (폐기 절차는 05 런북)
#   - 설정 파일은 내용이 다를 때만 .bak.<시각> 백업 후 교체. 같으면 손대지 않는다
#   - NameNode 포맷은 name/data 디렉터리가 모두 비어 있을 때만 1회
# 다루지 않는 것 (05 런북에서 수동): UFW, .env, .htpasswd, deploy key, 레포 클론
set -euo pipefail

ROLE="${1:-}"
# 두 번째 인자 --hadoop-config-only : Hadoop 설정 파일(core/hdfs/yarn/capacity-scheduler)만 생성·적용한다 (Infra/docs/08 §4.3).
#   패키지·Docker·venv·swap·systemd 는 건드리지 않는다. 적용 뒤 반영은 `~/hadoop-ctl.sh stop && ~/hadoop-ctl.sh start`.
# HADOOP_MODE=single (기본) | cluster : cluster 는 2노드 실험용. RPC 주소를 사설망 이름/IP 로, 웹앱·admin·localizer 는 127.0.0.1 유지.
#   원복은 HADOOP_MODE=single ./setup-server.sh data --hadoop-config-only (08 §6). cluster 는 /etc/hosts 에 두 이름이 있어야 한다.
HADOOP_CONFIG_ONLY=0
[ "${2:-}" = --hadoop-config-only ] && HADOOP_CONFIG_ONLY=1
HADOOP_MODE="${HADOOP_MODE:-single}"
case "$HADOOP_MODE" in single|cluster) ;; *) echo "HADOOP_MODE must be single|cluster (got: $HADOOP_MODE)" >&2; exit 1 ;; esac
DATA_HOST=classet-data
DATA_IP=172.26.0.178

HADOOP_VERSION=3.5.0
HADOOP_TGZ_URL="https://dlcdn.apache.org/hadoop/common/hadoop-${HADOOP_VERSION}/hadoop-${HADOOP_VERSION}.tar.gz"
HADOOP_SHA_URL="https://downloads.apache.org/hadoop/common/hadoop-${HADOOP_VERSION}/hadoop-${HADOOP_VERSION}.tar.gz.sha512"
HADOOP_PREFIX="/opt/hadoop-${HADOOP_VERSION}"
HADOOP_LINK=/opt/hadoop
HADOOP_EXTRACT_TMP=/opt/.hadoop-extract.tmp
HADOOP_DATA=/home/ubuntu/hadoop-data
PYSPARK_VERSION=4.1.3
VENV=/home/ubuntu/venv
SWAP_FILE=/swapfile
SWAP_SIZE=4G
# node_exporter 는 데이터 서버에만 설치한다. 서비스 서버는 docker-compose.monitoring.yml 로 띄운다
NODE_EXPORTER_VERSION=1.12.1
NODE_EXPORTER_TGZ_URL="https://github.com/prometheus/node_exporter/releases/download/v${NODE_EXPORTER_VERSION}/node_exporter-${NODE_EXPORTER_VERSION}.linux-amd64.tar.gz"
NODE_EXPORTER_SHA_URL="https://github.com/prometheus/node_exporter/releases/download/v${NODE_EXPORTER_VERSION}/sha256sums.txt"
NODE_EXPORTER_BIN=/usr/local/bin/node_exporter
NODE_EXPORTER_USER=node_exporter
# 텍스트파일 수집기. 스크립트(backup-pull.sh)가 여기에 .prom 을 쓰면 node_exporter 가 지표로 내보낸다 (05 §17.7)
NODE_EXPORTER_TEXTFILE_DIR=/var/lib/node_exporter/textfile
DL_DIR=/home/ubuntu/downloads
JAVA_HOME_DETECTED=""

log() { printf '[setup %s] %s\n' "$(date +%H:%M:%S)" "$*"; }
die() { printf '[setup %s] FAILED: %s\n' "$(date +%H:%M:%S)" "$*" >&2; exit 1; }

APT_LOCK_WAIT_MAX=900

# unattended-upgrades 가 dpkg 락을 잡고 있으면 기다린다 (실측: apt-get update 직후 데일리 잡이 뜨며 lock-frontend 를 잡아 exit 100)
wait_for_apt_lock() {
  local waited=0
  command -v fuser >/dev/null 2>&1 || return 0
  while sudo fuser /var/lib/dpkg/lock-frontend /var/lib/dpkg/lock /var/lib/apt/lists/lock >/dev/null 2>&1; do
    if [ "$waited" -eq 0 ]; then log "apt: lock held by another process (unattended-upgrades?) — waiting up to ${APT_LOCK_WAIT_MAX}s"; fi
    sleep 10; waited=$((waited + 10))
    [ "$waited" -lt "$APT_LOCK_WAIT_MAX" ] || die "apt lock still held after ${APT_LOCK_WAIT_MAX}s (sudo fuser -v /var/lib/dpkg/lock-frontend 로 확인)"
  done
  if [ "$waited" -gt 0 ]; then log "apt: lock released after ${waited}s"; fi
}

# sudo 는 환경변수를 넘기지 않으므로 env 로 명시한다 (24.04 needrestart 대화상자 방지)
# DPkg::Lock::Timeout 은 wait_for_apt_lock 과 별개로 apt 자체가 락을 기다리게 하는 2차 안전장치
aptget() {
  wait_for_apt_lock
  sudo env DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a apt-get -o DPkg::Lock::Timeout="$APT_LOCK_WAIT_MAX" "$@"
}
APT_UPDATED=0
apt_update_once() { if [ "$APT_UPDATED" -eq 0 ]; then aptget update -qq; APT_UPDATED=1; fi; }
pkg_installed() { dpkg-query -W -f='${Status}' "$1" 2>/dev/null | grep -q 'install ok installed'; }

# install_if_differs <src> <dst> <mode> <owner> <label>
#   dst 가 src 와 같으면 unchanged. 다르면 dst 를 .bak.<시각> 으로 백업하고 교체.
install_if_differs() {
  local src=$1 dst=$2 mode=$3 owner=$4 label=$5
  if [ -f "$dst" ] && sudo cmp -s "$src" "$dst"; then
    log "$label: unchanged"; rm -f "$src"; return
  fi
  if [ -f "$dst" ]; then sudo cp -a "$dst" "$dst.bak.$(date +%F-%H%M%S)"; fi
  sudo install -m "$mode" -o "$owner" -g "$owner" "$src" "$dst"
  rm -f "$src"
  log "$label: changed"
}

# ---------------------------------------------------------------- 공통

validate_role() {
  case "$ROLE" in service|data) ;; *) die "usage: $0 service|data" ;; esac
  [ "$(id -un)" = ubuntu ] || die "run as ubuntu (current: $(id -un))"
  [ "$EUID" -ne 0 ] || die "do not run as root"
  sudo -n true 2>/dev/null || die "passwordless sudo required"
  log "role=$ROLE host=$(hostname) script_sha256=$(sha256sum "$0" | cut -c1-12)"
}

apt_install_if_missing() {
  local missing=() p
  for p in "$@"; do
    if ! pkg_installed "$p"; then missing+=("$p"); fi
  done
  if [ ${#missing[@]} -eq 0 ]; then log "packages ($*): unchanged"; return; fi
  apt_update_once
  aptget install -y -qq "${missing[@]}"
  log "packages (${missing[*]}): changed (installed)"
}

ensure_base_packages() {
  local pkgs=(ca-certificates curl gnupg git tmux)
  if [ "$ROLE" = service ]; then pkgs+=(apache2-utils); fi
  if [ "$ROLE" = data ]; then pkgs+=(python3-venv); fi
  apt_install_if_missing "${pkgs[@]}"
}

set_timezone() {
  local cur; cur=$(timedatectl show -p Timezone --value)
  if [ "$cur" = Asia/Seoul ]; then log "timezone: unchanged (Asia/Seoul)"; return; fi
  sudo timedatectl set-timezone Asia/Seoul
  log "timezone: changed ($cur -> Asia/Seoul)"
}

audit_services() {
  log "audit: listening sockets (04-운영기록에 요약)"
  sudo ss -tlnpu | awk 'NR>1{print "    " $1, $5, $7}'
  log "audit: running services"
  systemctl list-units --type=service --state=running --no-pager --no-legend | awk '{print "    " $1}'
}

check_unattended_upgrades() {
  log "audit: unattended-upgrades (변경 없음)"
  if [ -f /etc/apt/apt.conf.d/20auto-upgrades ]; then sed 's/^/    /' /etc/apt/apt.conf.d/20auto-upgrades; else log "    20auto-upgrades absent"; fi
  if grep -qE '^\s*Unattended-Upgrade::Automatic-Reboot\s+"true"' /etc/apt/apt.conf.d/50unattended-upgrades 2>/dev/null; then
    log "    Automatic-Reboot: true (주의: 자동 재부팅 켜져 있음)"
  else
    log "    Automatic-Reboot: default (false)"
  fi
}

# ---------------------------------------------------------------- Docker

docker_ok() {
  command -v docker >/dev/null 2>&1 && docker --version >/dev/null 2>&1 && docker compose version >/dev/null 2>&1
}

remove_conflicting_docker() {
  local found=() p
  for p in docker.io docker-compose docker-compose-v2 docker-doc podman-docker containerd runc; do
    if pkg_installed "$p"; then found+=("$p"); fi
  done
  if [ ${#found[@]} -eq 0 ]; then log "conflicting docker packages: unchanged (none)"; return; fi
  aptget purge -y -qq "${found[@]}"
  log "conflicting docker packages: changed (purged ${found[*]})"
}

install_docker() {
  if docker_ok; then
    log "docker: unchanged ($(docker --version | cut -d, -f1), compose $(docker compose version --short))"; return
  fi
  # https://docs.docker.com/engine/install/ubuntu/ 절차 그대로
  sudo install -m 0755 -d /etc/apt/keyrings
  if [ ! -f /etc/apt/keyrings/docker.asc ]; then
    sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
    sudo chmod a+r /etc/apt/keyrings/docker.asc
  fi
  local codename arch
  codename=$(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}")
  arch=$(dpkg --print-architecture)
  sudo tee /etc/apt/sources.list.d/docker.sources >/dev/null <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $codename
Components: stable
Architectures: $arch
Signed-By: /etc/apt/keyrings/docker.asc
EOF
  aptget update -qq
  APT_UPDATED=1
  aptget install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  docker_ok || die "docker install did not converge (docker --version / docker compose version failed)"
  log "docker: changed (installed $(docker --version | cut -d, -f1), compose $(docker compose version --short))"
}

configure_docker_daemon() {
  local want; want=$(mktemp)
  cat > "$want" <<'EOF'
{
  "log-driver": "json-file",
  "log-opts": { "max-size": "10m", "max-file": "3" },
  "live-restore": true
}
EOF
  if [ -f /etc/docker/daemon.json ] && sudo cmp -s "$want" /etc/docker/daemon.json; then
    log "daemon.json: unchanged"; rm -f "$want"; return
  fi
  if [ -f /etc/docker/daemon.json ]; then sudo cp -a /etc/docker/daemon.json "/etc/docker/daemon.json.bak.$(date +%F-%H%M%S)"; fi
  sudo install -m 644 -o root -g root "$want" /etc/docker/daemon.json
  rm -f "$want"
  sudo systemctl restart docker
  log "daemon.json: changed (json-file 10m x3, live-restore; docker restarted)"
}

enable_docker_boot() {
  local changed=0 u
  for u in docker containerd; do
    if [ "$(systemctl is-enabled "$u" 2>/dev/null || true)" != enabled ]; then
      sudo systemctl enable "$u" >/dev/null 2>&1; changed=1
    fi
  done
  if ! sudo systemctl is-active --quiet docker; then sudo systemctl start docker; changed=1; fi
  if [ $changed -eq 0 ]; then log "docker boot enable: unchanged"; else log "docker boot enable: changed"; fi
}

add_docker_group() {
  if id -nG ubuntu | tr ' ' '\n' | grep -qx docker; then log "docker group: unchanged (ubuntu in docker)"; return; fi
  sudo usermod -aG docker ubuntu
  log "docker group: changed (ubuntu added to docker — 재로그인 후 docker 명령 사용 가능)"
}

# ---------------------------------------------------------------- data: Java 17

java_ok() { pkg_installed openjdk-17-jdk-headless && java -version >/dev/null 2>&1; }

install_java17() {
  if java_ok; then
    log "java17: unchanged ($(java -version 2>&1 | head -1))"
  else
    apt_update_once
    aptget install -y -qq openjdk-17-jdk-headless
    java_ok || die "java install did not converge"
    log "java17: changed (installed $(java -version 2>&1 | head -1))"
  fi
  JAVA_HOME_DETECTED="/usr/lib/jvm/java-17-openjdk-$(dpkg --print-architecture)"
  [ -x "$JAVA_HOME_DETECTED/bin/java" ] || die "JAVA_HOME not found at $JAVA_HOME_DETECTED"
}

# ---------------------------------------------------------------- data: Hadoop

hadoop_ok() {
  [ -x "$HADOOP_PREFIX/bin/hadoop" ] || return 1
  local d
  for d in common hdfs yarn; do [ -d "$HADOOP_PREFIX/share/hadoop/$d" ] || return 1; done
  JAVA_HOME="$JAVA_HOME_DETECTED" "$HADOOP_PREFIX/bin/hadoop" version 2>/dev/null | head -1 | grep -q "^Hadoop $HADOOP_VERSION$"
}

ensure_hadoop_link() {
  if [ "$(readlink -f "$HADOOP_LINK" 2>/dev/null || true)" = "$HADOOP_PREFIX" ]; then return; fi
  sudo ln -sfn "$HADOOP_PREFIX" "$HADOOP_LINK"
  log "hadoop symlink: changed ($HADOOP_LINK -> $HADOOP_PREFIX)"
}

sha512_of_file() { sha512sum "$1" | cut -d' ' -f1; }
sha256_of_file() { sha256sum "$1" | cut -d' ' -f1; }
sha512_expected() {
  # Apache .sha512 는 "file: AB CD ..." 또는 "SHA512 (file) = ab..." 형식. 둘 다 처리
  sed 's/^[^:=]*[:=]//' "$1" | tr -d ' \n\r' | tr 'A-F' 'a-f'
}

install_hadoop() {
  if [ -e "$HADOOP_PREFIX" ]; then
    if hadoop_ok; then ensure_hadoop_link; log "hadoop: unchanged ($HADOOP_PREFIX)"; return; fi
    die "$HADOOP_PREFIX exists but is incomplete (hadoop version check failed). 자동 삭제하지 않음. 05 런북 '폐기·초기화'를 따라 수동 제거 후 재실행"
  fi
  mkdir -p "$DL_DIR"
  local tgz="$DL_DIR/hadoop-${HADOOP_VERSION}.tar.gz" sha="$DL_DIR/hadoop-${HADOOP_VERSION}.tar.gz.sha512" expected
  curl -fsSL --retry 3 -o "$sha" "$HADOOP_SHA_URL"
  expected=$(sha512_expected "$sha")
  [ ${#expected} -eq 128 ] || die "unexpected sha512 file format: $sha"
  if [ -f "$tgz" ] && [ "$(sha512_of_file "$tgz")" = "$expected" ]; then
    log "hadoop tarball: already downloaded, sha512 OK"
  else
    if [ -f "$tgz" ]; then log "hadoop tarball: partial/mismatched file found, resuming download"; fi
    curl -fL --retry 3 --continue-at - -o "$tgz" "$HADOOP_TGZ_URL"
    if [ "$(sha512_of_file "$tgz")" != "$expected" ]; then
      rm -f "$tgz"; die "hadoop tarball sha512 mismatch (tarball deleted; 재실행하면 다시 받는다)"
    fi
    log "hadoop tarball sha512 OK"
  fi
  sudo rm -rf "$HADOOP_EXTRACT_TMP"
  sudo mkdir -p "$HADOOP_EXTRACT_TMP"
  sudo tar -xzf "$tgz" -C "$HADOOP_EXTRACT_TMP"
  [ -d "$HADOOP_EXTRACT_TMP/hadoop-${HADOOP_VERSION}" ] || die "unexpected tarball layout under $HADOOP_EXTRACT_TMP"
  sudo chown -R ubuntu:ubuntu "$HADOOP_EXTRACT_TMP/hadoop-${HADOOP_VERSION}"
  sudo mv "$HADOOP_EXTRACT_TMP/hadoop-${HADOOP_VERSION}" "$HADOOP_PREFIX"
  sudo rmdir "$HADOOP_EXTRACT_TMP"
  hadoop_ok || die "hadoop extracted to $HADOOP_PREFIX but version check failed"
  ensure_hadoop_link
  rm -f "$tgz"
  log "hadoop: changed (installed $HADOOP_VERSION at $HADOOP_PREFIX)"
}

write_hadoop_env() {
  local want; want=$(mktemp)
  cat > "$want" <<EOF
# classet setup-server.sh 가 관리하는 파일. 손으로 고치지 말 것 (재실행 시 덮어씀)
export JAVA_HOME=$JAVA_HOME_DETECTED
export HADOOP_HOME=$HADOOP_LINK
export HADOOP_CONF_DIR=$HADOOP_LINK/etc/hadoop
export PYSPARK_PYTHON=$VENV/bin/python
export PATH=\$PATH:$HADOOP_LINK/bin:$HADOOP_LINK/sbin
EOF
  install_if_differs "$want" /etc/profile.d/hadoop.sh 644 root "hadoop env (/etc/profile.d/hadoop.sh)"
}

write_hadoop_env_sh_block() {
  local f="$HADOOP_LINK/etc/hadoop/hadoop-env.sh" want
  want=$(mktemp)
  sed '/^# >>> classet setup >>>/,/^# <<< classet setup <<</d' "$f" > "$want"
  cat >> "$want" <<EOF
# >>> classet setup >>>  (setup-server.sh 가 관리. 이 블록은 재실행 시 교체됨)
export JAVA_HOME=$JAVA_HOME_DETECTED
export HADOOP_HEAPSIZE_MAX=1024
export HADOOP_LOG_DIR=$HADOOP_DATA/logs
export HADOOP_PID_DIR=$HADOOP_DATA/pid
# <<< classet setup <<<
EOF
  install_if_differs "$want" "$f" 644 ubuntu "hadoop-env.sh classet block"
}

xml_header() {
  cat <<'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<?xml-stylesheet type="text/xsl" href="configuration.xsl"?>
<!-- classet setup-server.sh 가 관리하는 파일. 손으로 고치지 말 것 (재실행 시 덮어씀). 변경은 스크립트에서 -->
EOF
}

write_hadoop_config() {
  local conf="$HADOOP_LINK/etc/hadoop" want d
  for d in namenode datanode tmp nm-local nm-logs logs pid node-labels; do mkdir -p "$HADOOP_DATA/$d"; done

  write_hadoop_env_sh_block

  # single: 전부 localhost/127.0.0.1 (외부 노출 없음, UFW 22 가 2차 방어)
  # cluster: RPC 만 사설망(이름은 /etc/hosts), 웹앱·admin·localizer 는 127.0.0.1 유지 (08 §4.3). 공통 bind-host 는 웹앱 주소까지 덮으므로 쓰지 않는다
  local nn_host=localhost nn_bind=127.0.0.1 dn_bind=127.0.0.1 rm_host=localhost nm_host=localhost
  if [ "$HADOOP_MODE" = cluster ]; then
    nn_host=$DATA_HOST; nn_bind=$DATA_IP; dn_bind=$DATA_IP; rm_host=$DATA_HOST; nm_host=$DATA_HOST
    getent hosts "$DATA_HOST" >/dev/null || die "cluster 모드: /etc/hosts 에 $DATA_HOST 가 없다 (08 §4.3, 사용자가 직접 추가)"
  fi
  log "hadoop config mode=$HADOOP_MODE (nn=$nn_host rm=$rm_host)"

  want=$(mktemp); { xml_header; cat <<EOF
<configuration>
  <property><name>fs.defaultFS</name><value>hdfs://$nn_host:9000</value></property>
  <property><name>hadoop.tmp.dir</name><value>$HADOOP_DATA/tmp</value></property>
</configuration>
EOF
  } > "$want"; install_if_differs "$want" "$conf/core-site.xml" 644 ubuntu "core-site.xml"

  # 기본값이 0.0.0.0 인 주소는 전부 명시. HTTP 는 모드와 무관하게 127.0.0.1 (UI 는 SSH 터널, 05 §8)
  want=$(mktemp); { xml_header; cat <<EOF
<configuration>
  <property><name>dfs.replication</name><value>1</value></property>
  <property><name>dfs.namenode.name.dir</name><value>file://$HADOOP_DATA/namenode</value></property>
  <property><name>dfs.datanode.data.dir</name><value>file://$HADOOP_DATA/datanode</value></property>
  <property><name>dfs.namenode.rpc-bind-host</name><value>$nn_bind</value></property>
  <property><name>dfs.namenode.http-address</name><value>127.0.0.1:9870</value></property>
  <property><name>dfs.namenode.secondary.http-address</name><value>127.0.0.1:9868</value></property>
  <property><name>dfs.datanode.address</name><value>$dn_bind:9866</value></property>
  <property><name>dfs.datanode.http.address</name><value>127.0.0.1:9864</value></property>
  <property><name>dfs.datanode.ipc.address</name><value>$dn_bind:9867</value></property>
</configuration>
EOF
  } > "$want"; install_if_differs "$want" "$conf/hdfs-site.xml" 644 ubuntu "hdfs-site.xml"

  # MapReduce 잡은 실행하지 않는다 (PySpark 전용). shuffle aux-service 도 두지 않는다 (13562 가 0.0.0.0 바인딩)
  want=$(mktemp); { xml_header; cat <<EOF
<configuration>
  <property><name>mapreduce.framework.name</name><value>yarn</value></property>
</configuration>
EOF
  } > "$want"; install_if_differs "$want" "$conf/mapred-site.xml" 644 ubuntu "mapred-site.xml"

  # NM 주소는 기본값이 hostname:0 (동적 포트) 이라 8041 로 고정한다. 원격 AM 이 이 포트로 컨테이너 실행을 요청한다 (08 §4.1)
  local labels=""
  if [ "$HADOOP_MODE" = cluster ]; then labels=$(cat <<EOF
  <!-- node label: 데이터 노드 = data(exclusive=false), 서비스 노드 = 기본 파티션. 라벨·노드 매핑 자체는 yarn-labels.sh apply 가 RM 에 등록한다 (08 §5.2) -->
  <property><name>yarn.node-labels.enabled</name><value>true</value></property>
  <property><name>yarn.node-labels.fs-store.root-dir</name><value>file://$HADOOP_DATA/node-labels</value></property>
EOF
  ); fi
  want=$(mktemp); { xml_header; cat <<EOF
<configuration>
  <property><name>yarn.resourcemanager.hostname</name><value>$rm_host</value></property>
  <property><name>yarn.resourcemanager.address</name><value>$rm_host:8032</value></property>
  <property><name>yarn.resourcemanager.scheduler.address</name><value>$rm_host:8030</value></property>
  <property><name>yarn.resourcemanager.resource-tracker.address</name><value>$rm_host:8031</value></property>
  <property><name>yarn.resourcemanager.admin.address</name><value>127.0.0.1:8033</value></property>
  <property><name>yarn.resourcemanager.webapp.address</name><value>127.0.0.1:8088</value></property>
  <property><name>yarn.nodemanager.hostname</name><value>$nm_host</value></property>
  <property><name>yarn.nodemanager.address</name><value>$nm_host:8041</value></property>
  <property><name>yarn.nodemanager.localizer.address</name><value>127.0.0.1:8040</value></property>
  <property><name>yarn.nodemanager.webapp.address</name><value>127.0.0.1:8042</value></property>
  <property><name>yarn.nodemanager.resource.memory-mb</name><value>8192</value></property>
  <property><name>yarn.nodemanager.resource.cpu-vcores</name><value>3</value></property>
  <property><name>yarn.scheduler.minimum-allocation-mb</name><value>512</value></property>
  <property><name>yarn.scheduler.maximum-allocation-mb</name><value>6144</value></property>
  <property><name>yarn.nodemanager.vmem-check-enabled</name><value>false</value></property>
  <property><name>yarn.nodemanager.local-dirs</name><value>$HADOOP_DATA/nm-local</value></property>
  <property><name>yarn.nodemanager.log-dirs</name><value>$HADOOP_DATA/nm-logs</value></property>
  <property><name>yarn.nodemanager.env-whitelist</name><value>JAVA_HOME,HADOOP_COMMON_HOME,HADOOP_HDFS_HOME,HADOOP_CONF_DIR,CLASSPATH_PREPEND_DISTCACHE,HADOOP_YARN_HOME,HADOOP_HOME,PATH,LANG,TZ</value></property>
$labels
</configuration>
EOF
  } > "$want"; install_if_differs "$want" "$conf/yarn-site.xml" 644 ubuntu "yarn-site.xml"

  write_capacity_scheduler "$conf"
}

# capacity-scheduler.xml: single 은 Hadoop 배포판 원본을 그대로 둔다(처음 cluster 로 갈 때 .classet-orig 로 보존, single 복귀 시 되돌림).
# cluster 는 라벨 접근 권한·파티션 용량과 AM 비율을 넣는다. 기본 AM 비율 0.1 은 data 파티션 8192MB 의 10% = 819MB 라 AM 컨테이너(1024MB)가 못 뜬다
write_capacity_scheduler() {
  local conf=$1 f="$conf/capacity-scheduler.xml" orig="$conf/capacity-scheduler.xml.classet-orig" want
  if [ "$HADOOP_MODE" = single ]; then
    if [ -f "$orig" ]; then
      want=$(mktemp); cp "$orig" "$want"; install_if_differs "$want" "$f" 644 ubuntu "capacity-scheduler.xml (원본 복귀)"
    else
      log "capacity-scheduler.xml: unchanged (배포판 원본)"
    fi
    return
  fi
  if [ ! -f "$orig" ]; then cp -a "$f" "$orig"; log "capacity-scheduler.xml: 원본을 $orig 로 보존"; fi
  want=$(mktemp); { xml_header; cat <<'EOF'
<configuration>
  <property><name>yarn.scheduler.capacity.maximum-applications</name><value>10000</value></property>
  <property><name>yarn.scheduler.capacity.maximum-am-resource-percent</name><value>0.3</value></property>
  <property><name>yarn.scheduler.capacity.resource-calculator</name><value>org.apache.hadoop.yarn.util.resource.DefaultResourceCalculator</value></property>
  <property><name>yarn.scheduler.capacity.root.queues</name><value>default</value></property>
  <property><name>yarn.scheduler.capacity.root.default.capacity</name><value>100</value></property>
  <property><name>yarn.scheduler.capacity.root.default.maximum-capacity</name><value>100</value></property>
  <property><name>yarn.scheduler.capacity.root.default.user-limit-factor</name><value>1</value></property>
  <property><name>yarn.scheduler.capacity.root.default.state</name><value>RUNNING</value></property>
  <property><name>yarn.scheduler.capacity.root.default.acl_submit_applications</name><value>*</value></property>
  <property><name>yarn.scheduler.capacity.root.default.acl_administer_queue</name><value>*</value></property>
  <property><name>yarn.scheduler.capacity.root.accessible-node-labels</name><value>data</value></property>
  <property><name>yarn.scheduler.capacity.root.accessible-node-labels.data.capacity</name><value>100</value></property>
  <property><name>yarn.scheduler.capacity.root.default.accessible-node-labels</name><value>data</value></property>
  <property><name>yarn.scheduler.capacity.root.default.accessible-node-labels.data.capacity</name><value>100</value></property>
  <property><name>yarn.scheduler.capacity.root.default.accessible-node-labels.data.maximum-capacity</name><value>100</value></property>
  <property><name>yarn.scheduler.capacity.node-locality-delay</name><value>40</value></property>
</configuration>
EOF
  } > "$want"; install_if_differs "$want" "$f" 644 ubuntu "capacity-scheduler.xml (cluster)"
}

format_namenode_if_fresh() {
  local nn="$HADOOP_DATA/namenode" dn="$HADOOP_DATA/datanode"
  if [ -f "$nn/current/VERSION" ]; then log "namenode format: unchanged (already formatted)"; return; fi
  local nn_empty=1 dn_empty=1
  if [ -d "$nn" ] && [ -n "$(ls -A "$nn")" ]; then nn_empty=0; fi
  if [ -d "$dn" ] && [ -n "$(ls -A "$dn")" ]; then dn_empty=0; fi
  if [ $nn_empty -eq 0 ] || [ $dn_empty -eq 0 ]; then
    log "namenode dir:"; ls -la "$nn" 2>/dev/null | sed 's/^/    /' || true
    log "datanode dir:"; ls -la "$dn" 2>/dev/null | sed 's/^/    /' || true
    die "namenode has no current/VERSION but namenode or datanode dir is not empty. 데이터가 있을 수 있어 포맷하지 않음. 05 런북 '폐기·초기화' 참고"
  fi
  local flog="$HADOOP_DATA/logs/namenode-format-$(date +%F-%H%M%S).log"
  if ! ( . /etc/profile.d/hadoop.sh && hdfs namenode -format -nonInteractive -clusterId classet ) >"$flog" 2>&1; then
    die "namenode format failed (log: $flog)"
  fi
  [ -f "$nn/current/VERSION" ] || die "format ran but $nn/current/VERSION missing (log: $flog)"
  log "namenode format: changed (formatted fresh, log: $flog)"
}

# ---------------------------------------------------------------- data: Python venv, swap

setup_python_venv() {
  if [ ! -x "$VENV/bin/python" ]; then
    python3 -m venv "$VENV"
    log "venv: changed (created $VENV)"
  else
    log "venv: unchanged ($VENV)"
  fi
  local have
  have=$("$VENV/bin/python" -c 'import pyspark; print(pyspark.__version__)' 2>/dev/null || true)
  if [ "$have" = "$PYSPARK_VERSION" ]; then log "pyspark: unchanged ($have)"; return; fi
  "$VENV/bin/pip" install -q --upgrade pip
  "$VENV/bin/pip" install -q "pyspark==$PYSPARK_VERSION"
  have=$("$VENV/bin/python" -c 'import pyspark; print(pyspark.__version__)')
  [ "$have" = "$PYSPARK_VERSION" ] || die "pyspark version after install is '$have', expected $PYSPARK_VERSION"
  log "pyspark: changed (installed $have)"
}

setup_swap() {
  local changed=0
  if ! swapon --show=NAME --noheadings | grep -qx "$SWAP_FILE"; then
    if [ ! -f "$SWAP_FILE" ]; then
      sudo fallocate -l "$SWAP_SIZE" "$SWAP_FILE"
      sudo chmod 600 "$SWAP_FILE"
      sudo mkswap "$SWAP_FILE" >/dev/null
    fi
    sudo swapon "$SWAP_FILE" || die "swapon $SWAP_FILE failed (파일이 불완전할 수 있음. 05 런북 '폐기·초기화'의 swap 절 참고)"
    changed=1
  fi
  if ! grep -qE "^$SWAP_FILE[[:space:]]" /etc/fstab; then
    echo "$SWAP_FILE none swap sw 0 0" | sudo tee -a /etc/fstab >/dev/null
    sudo swapon -a
    changed=1
  fi
  local want; want=$(mktemp); echo 'vm.swappiness = 10' > "$want"
  if [ -f /etc/sysctl.d/99-classet.conf ] && sudo cmp -s "$want" /etc/sysctl.d/99-classet.conf; then
    rm -f "$want"
  else
    sudo install -m 644 -o root -g root "$want" /etc/sysctl.d/99-classet.conf; rm -f "$want"
    sudo sysctl -q --system >/dev/null
    changed=1
  fi
  if [ $changed -eq 0 ]; then log "swap: unchanged ($SWAP_FILE, swappiness $(sysctl -n vm.swappiness))"; else log "swap: changed ($SWAP_FILE $SWAP_SIZE, swappiness $(sysctl -n vm.swappiness))"; fi
}

# ---------------------------------------------------------------- service: 디렉터리

setup_service_dirs() {
  local changed=0 d
  for d in /home/ubuntu/classet-www/releases /home/ubuntu/nginx-auth; do
    if [ ! -d "$d" ]; then mkdir -p "$d"; changed=1; fi
  done
  # /home/ubuntu/classet-www/current 링크는 첫 FE 배포가 만든다 (01 §9 7단계). 여기서 만들지 않는다.
  # .htpasswd 는 비밀값이라 런북에서 사용자가 직접 만든다.
  if [ $changed -eq 0 ]; then log "service dirs: unchanged"; else log "service dirs: changed (classet-www/releases, nginx-auth)"; fi
}

# ---------------------------------------------------------------- 기록용 출력

print_versions() {
  echo
  echo "===== 04-운영기록 기록용 ====="
  echo "host: $(hostname)  role: $ROLE  date: $(date +%F)"
  echo "script sha256: $(sha256sum "$0" | cut -d' ' -f1)"
  echo "os: $(. /etc/os-release; echo "$PRETTY_NAME")"
  echo "docker: $(docker --version 2>/dev/null || echo n/a)"
  echo "compose: $(docker compose version 2>/dev/null || echo n/a)"
  echo "timezone: $(timedatectl show -p Timezone --value)"
  echo "groups(ubuntu): $(id -nG ubuntu)"
  echo "swap: $(swapon --show --noheadings 2>/dev/null | tr '\n' ' ' || true)"
  if [ "$ROLE" = data ]; then
    echo "java: $(java -version 2>&1 | head -1)"
    echo "hadoop: $(JAVA_HOME="$JAVA_HOME_DETECTED" "$HADOOP_LINK/bin/hadoop" version | head -1)"
    echo "pyspark: $("$VENV/bin/python" -c 'import pyspark,sys;print(pyspark.__version__, "python", sys.version.split()[0])')"
    if [ -f "$HADOOP_DATA/namenode/current/VERSION" ]; then echo "namenode formatted: yes"; else echo "namenode formatted: no"; fi
    echo "node_exporter: $("$NODE_EXPORTER_BIN" --version 2>&1 | head -1) [$(systemctl is-active node-exporter.service 2>/dev/null || echo inactive)]"
  fi
  if command -v ufw >/dev/null 2>&1; then
    echo "ufw:"; sudo ufw status verbose | sed 's/^/  /'
  else
    echo "ufw: not installed"
  fi
  echo "=============================="
}

# 재부팅 후 Hadoop 데몬을 hadoop-ctl.sh 로 자동 기동하는 systemd 유닛.
# 유닛은 스크립트를 부르기만 한다. 기동 순서·대기·실패 판정은 hadoop-ctl.sh 가 그대로 담당한다.
install_hadoop_service() {
  local ctl=/home/ubuntu/hadoop-ctl.sh want
  [ -x "$ctl" ] || log "hadoop.service: 주의 — $ctl 없음/실행 권한 없음. 유닛은 설치하되 기동은 실패한다 (05 §8)"
  want=$(mktemp)
  cat > "$want" <<EOF
[Unit]
Description=Hadoop single-node daemons (HDFS + YARN) via hadoop-ctl.sh
Documentation=https://lab.ssafy.com/s15-bigdata-dist-sub1/S15P21A607
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
RemainAfterExit=yes
User=ubuntu
Group=ubuntu
# hadoop-ctl.sh 는 pid 파일 이름에 \$USER 를 쓴다. systemd 환경에서 비어 있으면
# pid 파일을 못 찾아 정지 실패·중복 기동이 되므로 명시한다
Environment=USER=ubuntu HOME=/home/ubuntu
ExecStart=$ctl start
ExecStop=$ctl stop
TimeoutStartSec=300
TimeoutStopSec=120

[Install]
WantedBy=multi-user.target
EOF
  install_if_differs "$want" /etc/systemd/system/hadoop.service 644 root "hadoop.service"
  sudo systemctl daemon-reload
  if [ "$(systemctl is-enabled hadoop.service 2>/dev/null || true)" != enabled ]; then
    sudo systemctl enable hadoop.service >/dev/null 2>&1; log "hadoop.service boot enable: changed"
  else
    log "hadoop.service boot enable: unchanged"
  fi
}

# 데이터 서버 호스트 지표를 서비스 서버 Prometheus 가 긁어 가도록 node_exporter 를 띄운다 (01 §4, S15P21A607-151).
# 서비스 서버는 같은 exporter 를 도커로 띄우지만 여기서는 바이너리 + systemd 다.
# 도커가 포트를 publish 하면 iptables 규칙이 UFW 앞에 꽂혀 UFW 를 그냥 통과한다.
# 이 서버는 172.26.0.0/20 을 다른 팀 서버와 공유하므로 9100 은 UFW 로 막을 수 있어야 한다.
# UFW 규칙(서비스 서버 IP 만 허용)은 이 스크립트가 다루지 않는다. 05 런북의 수동 단계다.
install_node_exporter_binary() {
  local tgz sha dir expected
  [ "$(uname -m)" = x86_64 ] || die "node_exporter: linux-amd64 빌드만 받는다. 현재 arch=$(uname -m)"
  if [ -x "$NODE_EXPORTER_BIN" ] && "$NODE_EXPORTER_BIN" --version 2>&1 | grep -q "version $NODE_EXPORTER_VERSION"; then
    log "node_exporter binary: unchanged ($NODE_EXPORTER_VERSION)"
  else
    mkdir -p "$DL_DIR"
    dir="$DL_DIR/node_exporter-${NODE_EXPORTER_VERSION}.linux-amd64"
    tgz="$dir.tar.gz"
    sha="$DL_DIR/node_exporter-${NODE_EXPORTER_VERSION}.sha256sums.txt"
    # GitHub 릴리스가 간헐적으로 500 을 낸다(2026-09-16 실측). 기본 재시도는 간격이 1·2·4초라 짧아 늘린다
    curl -fsSL --retry 5 --retry-delay 5 -o "$sha" "$NODE_EXPORTER_SHA_URL"
    expected=$(awk -v f="node_exporter-${NODE_EXPORTER_VERSION}.linux-amd64.tar.gz" '$2 == f { print $1 }' "$sha")
    [ ${#expected} -eq 64 ] || die "unexpected sha256 file format: $sha"
    curl -fL --retry 5 --retry-delay 5 -o "$tgz" "$NODE_EXPORTER_TGZ_URL"
    if [ "$(sha256_of_file "$tgz")" != "$expected" ]; then
      rm -f "$tgz"; die "node_exporter tarball sha256 mismatch (파일 삭제; 재실행하면 다시 받는다)"
    fi
    rm -rf "$dir"
    tar -xzf "$tgz" -C "$DL_DIR"
    [ -f "$dir/node_exporter" ] || die "unexpected tarball layout under $dir"
    sudo install -m 755 -o root -g root "$dir/node_exporter" "$NODE_EXPORTER_BIN"
    rm -rf "$tgz" "$sha" "$dir"
    log "node_exporter binary: changed (installed $NODE_EXPORTER_VERSION at $NODE_EXPORTER_BIN)"
  fi
  if id -u "$NODE_EXPORTER_USER" >/dev/null 2>&1; then
    log "node_exporter user: unchanged"
  else
    sudo useradd --system --no-create-home --shell /usr/sbin/nologin "$NODE_EXPORTER_USER"
    log "node_exporter user: changed"
  fi
}

# 유닛 등록·부팅 자동 기동·기동까지. 유닛 내용이 바뀐 경우에만 재시작한다.
# hadoop.service 와 달리 기동까지 여기서 한다. 지표만 읽는 가벼운 데몬이라 사람이 고를 일이 없다
install_node_exporter_service() {
  local unit=/etc/systemd/system/node-exporter.service want before="" after
  # 텍스트파일 수집기 디렉터리. ubuntu 가 쓰고 node_exporter 가 읽는다 (ProtectSystem=strict 여도 읽기는 된다)
  if [ -d "$NODE_EXPORTER_TEXTFILE_DIR" ]; then
    log "textfile dir: unchanged"
  else
    sudo install -d -m 755 -o root -g root "$(dirname "$NODE_EXPORTER_TEXTFILE_DIR")"
    sudo install -d -m 750 -o ubuntu -g "$NODE_EXPORTER_USER" "$NODE_EXPORTER_TEXTFILE_DIR"
    log "textfile dir: created $NODE_EXPORTER_TEXTFILE_DIR"
  fi
  [ -f "$unit" ] && before=$(sudo sha256sum "$unit" | cut -d' ' -f1)
  want=$(mktemp)
  cat > "$want" <<EOF
[Unit]
Description=Prometheus node_exporter (host metrics scraped by the service server)
Documentation=https://lab.ssafy.com/s15-bigdata-dist-sub1/S15P21A607
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$NODE_EXPORTER_USER
Group=$NODE_EXPORTER_USER
# 9100 은 모든 인터페이스에 연다. EC2 는 공인 IP 를 사설 IP 로 NAT 하므로 사설 IP 에
# bind 해도 외부 차단 효과가 없다. 접근 제어는 UFW 가 맡는다 (05 런북)
ExecStart=$NODE_EXPORTER_BIN --web.listen-address=:9100 --collector.textfile.directory=$NODE_EXPORTER_TEXTFILE_DIR
Restart=on-failure
RestartSec=5
# /proc, /sys 를 읽기만 하는 프로세스다. 쓰기와 권한 상승을 막아 둔다
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=read-only
ProtectKernelTunables=yes
ProtectControlGroups=yes
PrivateTmp=yes

[Install]
WantedBy=multi-user.target
EOF
  install_if_differs "$want" "$unit" 644 root "node-exporter.service"
  after=$(sudo sha256sum "$unit" | cut -d' ' -f1)
  sudo systemctl daemon-reload
  if [ "$(systemctl is-enabled node-exporter.service 2>/dev/null || true)" != enabled ]; then
    sudo systemctl enable node-exporter.service >/dev/null 2>&1; log "node-exporter.service boot enable: changed"
  else
    log "node-exporter.service boot enable: unchanged"
  fi
  if [ "$before" != "$after" ]; then
    sudo systemctl restart node-exporter.service; log "node-exporter.service: restarted (유닛 내용 변경)"
  elif [ "$(systemctl is-active node-exporter.service 2>/dev/null || true)" != active ]; then
    sudo systemctl start node-exporter.service; log "node-exporter.service: started"
  else
    log "node-exporter.service: unchanged (already running)"
  fi
}

main() {
  validate_role
  if [ "$HADOOP_CONFIG_ONLY" = 1 ]; then
    [ "$ROLE" = data ] || die "--hadoop-config-only 는 data 역할에서만"
    [ -f /etc/profile.d/hadoop.sh ] || die "/etc/profile.d/hadoop.sh 없음. 전체 셋업(setup-server.sh data) 먼저"
    JAVA_HOME_DETECTED=$(sed -n 's/^export JAVA_HOME=//p' /etc/profile.d/hadoop.sh | tail -1)
    [ -n "$JAVA_HOME_DETECTED" ] || die "JAVA_HOME 을 /etc/profile.d/hadoop.sh 에서 못 읽음"
    write_hadoop_config
    log "done (hadoop config only, mode=$HADOOP_MODE). 반영: ~/hadoop-ctl.sh stop && ~/hadoop-ctl.sh start, 확인: sudo ss -ltnp | grep java"
    return
  fi
  ensure_base_packages
  set_timezone
  audit_services
  check_unattended_upgrades
  remove_conflicting_docker
  install_docker
  configure_docker_daemon
  enable_docker_boot
  add_docker_group
  if [ "$ROLE" = data ]; then
    install_java17
    install_hadoop
    write_hadoop_env
    write_hadoop_config
    format_namenode_if_fresh
    setup_python_venv
    setup_swap
    install_hadoop_service
    install_node_exporter_binary
    install_node_exporter_service
  else
    setup_service_dirs
  fi
  print_versions
  log "done (role=$ROLE)"
}

main "$@"
