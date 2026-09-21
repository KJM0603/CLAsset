package com.classet;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * 같은 버전 번호의 마이그레이션이 둘이면 Flyway 가 기동 자체를 거부한다.
 *
 * <p>2026-09-21 dev 에 {@code V12__economic_issue_ranking.sql} 이 있는 상태로 다른 브랜치의
 * {@code V12__portfolio_comparison_type_v2.sql} 이 병합됐고, 배포된 backend 가
 * "Found more than one migration with version 12" 로 재시작 루프에 빠져 서비스가 멈췄다.
 * 두 브랜치는 서로 다른 파일을 추가했으므로 git 충돌이 나지 않았다. 이 검사가 그 자리를 대신한다.
 */
class FlywayMigrationVersionTest {

    private static final Pattern VERSIONED = Pattern.compile("^V(\\d+)__.+\\.sql$");

    @Test
    @DisplayName("Flyway 마이그레이션 버전 번호는 하나씩만 존재한다")
    void versionsAreUnique() throws IOException {
        Path directory = Path.of("src/main/resources/db/migration");
        assertThat(directory).isDirectory();
        List<String> names;
        try (Stream<Path> files = Files.list(directory)) {
            names = files.map(path -> path.getFileName().toString()).filter(name -> VERSIONED.matcher(name).matches()).toList();
        }
        assertThat(names).isNotEmpty();
        Map<Integer, List<String>> byVersion = names.stream().collect(Collectors.groupingBy(name -> {
            Matcher matcher = VERSIONED.matcher(name);
            matcher.matches();
            return Integer.parseInt(matcher.group(1));
        }));
        Map<Integer, List<String>> duplicated = byVersion.entrySet().stream()
                .filter(entry -> entry.getValue().size() > 1)
                .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
        assertThat(duplicated)
                .as("같은 버전 번호의 마이그레이션 파일. 나중 파일의 번호를 올린다")
                .isEmpty();
    }
}
