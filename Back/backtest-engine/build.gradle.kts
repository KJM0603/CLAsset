plugins {
    `java-library`
}

group = "com.classet"
version = "0.1.0"

// Windows에서 프로젝트 경로에 한글 등 비ASCII 문자가 있으면 Gradle test worker의
// 클래스패스 @argfile을 자바 런처가 시스템 코드페이지로 읽어 경로가 깨진다(ClassNotFoundException).
// 빌드 출력을 ASCII 경로로 옮겨 회피한다. ASCII 경로에 클론한 환경·CI에는 적용되지 않는다.
if (projectDir.absolutePath.any { it.code > 127 }) {
    layout.buildDirectory.set(
        file(System.getProperty("java.io.tmpdir") + "/classet-backtest-engine-build")
    )
}

java {
    toolchain {
        languageVersion = JavaLanguageVersion.of(21)
    }
}

repositories {
    mavenCentral()
}

// 소스는 UTF-8. 지정하지 않으면 Windows 기본 코드페이지(MS949)로 읽혀 한글 리터럴이 깨진다
// (엔진 오류 메시지가 한글이므로 필수).
tasks.withType<JavaCompile>().configureEach {
    options.encoding = "UTF-8"
}

// 수동 확인용 데모 서버 (JDK 내장 HttpServer, 의존성 0).
// 라이브러리 본체를 오염시키지 않도록 별도 소스셋으로 분리한다.
sourceSets {
    create("demo") { // 기본 소스 경로: src/demo/java, src/demo/resources
        compileClasspath += sourceSets["main"].output
        runtimeClasspath += sourceSets["main"].output
    }
}

dependencies {
    testImplementation(platform("org.junit:junit-bom:5.10.3"))
    testImplementation("org.junit.jupiter:junit-jupiter")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

tasks.register<JavaExec>("demoServer") {
    group = "application"
    description = "백필 CSV를 물려 엔진을 실행하는 로컬 데모 서버"
    mainClass = "com.classet.engine.demo.DemoServer"
    classpath = sourceSets["demo"].runtimeClasspath
    // 실행 JVM도 컴파일과 같은 툴체인(21)을 쓴다. 지정하지 않으면 Gradle 데몬 JVM(예: 17)으로 실행되어
    // UnsupportedClassVersionError가 난다.
    javaLauncher = javaToolchains.launcherFor(java.toolchain)
}

tasks.test {
    useJUnitPlatform()
    testLogging {
        events("passed", "failed", "skipped")
        showStandardStreams = true
    }
}
