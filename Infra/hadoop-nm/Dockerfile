# Infra/hadoop-nm/Dockerfile — 2노드 실험용 YARN NodeManager (서비스 EC2 에서 컨테이너로 실행, Infra/docs/08 §5.1)
# 빌드(레포 루트에서): docker build -f Infra/hadoop-nm/Dockerfile -t classet-nm:<코드 SHA> .   (nm-ctl.sh build 가 한다)
# 데이터 서버와 같은 것: Hadoop 3.5.0(sha512 대조), OpenJDK 17, Python 3.12 venv /home/ubuntu/venv (pyspark 4.1.3 + classet_spark), uid 1000 ubuntu.
# 경로를 데이터 서버와 똑같이 맞춰 spark.executorEnv.PYSPARK_PYTHON=/home/ubuntu/venv/bin/python 이 그대로 통한다.
FROM ubuntu:24.04
ARG HADOOP_VERSION=3.5.0
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      openjdk-17-jdk-headless python3 python3-venv curl ca-certificates procps tzdata \
    && apt-get clean && rm -r -f /var/lib/apt/lists/*
RUN set -eux; cd /tmp; \
    curl -fsSL --retry 3 -o hadoop.tgz "https://dlcdn.apache.org/hadoop/common/hadoop-${HADOOP_VERSION}/hadoop-${HADOOP_VERSION}.tar.gz"; \
    curl -fsSL --retry 3 -o hadoop.sha "https://downloads.apache.org/hadoop/common/hadoop-${HADOOP_VERSION}/hadoop-${HADOOP_VERSION}.tar.gz.sha512"; \
    expected=$(sed 's/^[^:=]*[:=]//' hadoop.sha | tr -d ' \n\r' | tr 'A-F' 'a-f'); \
    actual=$(sha512sum hadoop.tgz | cut -d' ' -f1); [ "$expected" = "$actual" ]; \
    tar -xzf hadoop.tgz -C /opt; ln -s "/opt/hadoop-${HADOOP_VERSION}" /opt/hadoop; rm -f hadoop.tgz hadoop.sha
ENV JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64 HADOOP_HOME=/opt/hadoop HADOOP_CONF_DIR=/opt/hadoop/etc/hadoop \
    PATH=/opt/hadoop/bin:/opt/hadoop/sbin:/usr/lib/jvm/java-17-openjdk-amd64/bin:$PATH TZ=Asia/Seoul
# venv: 데이터 서버는 editable 설치지만 여기서는 같은 SHA 를 non-editable 로 넣는다 (08 §5.1)
COPY AI/spark-pipeline /tmp/spark-pipeline
RUN python3 -m venv /home/ubuntu/venv && /home/ubuntu/venv/bin/pip install -q --no-cache-dir "pyspark==4.1.3" /tmp/spark-pipeline \
    && rm -r -f /tmp/spark-pipeline && chown -R ubuntu:ubuntu /home/ubuntu/venv
COPY Infra/hadoop-nm/conf/ /opt/hadoop/etc/hadoop/
COPY Infra/hadoop-nm/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh && chown -R ubuntu:ubuntu /opt/hadoop-${HADOOP_VERSION}/etc && mkdir -p /hadoop-data && chown ubuntu:ubuntu /hadoop-data
USER ubuntu
WORKDIR /home/ubuntu
VOLUME ["/hadoop-data"]
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
