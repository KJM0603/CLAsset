FROM eclipse-temurin:21-jdk-jammy AS build
WORKDIR /workspace
COPY gradlew settings.gradle build.gradle gradle.properties ./
COPY gradle ./gradle
COPY backtest-engine ./backtest-engine
COPY src ./src
RUN chmod +x gradlew && ./gradlew --no-daemon bootJar

FROM eclipse-temurin:21-jre-jammy AS runtime
RUN groupadd --system classet && useradd --system --gid classet classet
WORKDIR /app
COPY --from=build --chown=classet:classet /workspace/build/libs/classet-backend.jar app.jar
USER classet
ENV SPRING_PROFILES_ACTIVE=prod
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]
