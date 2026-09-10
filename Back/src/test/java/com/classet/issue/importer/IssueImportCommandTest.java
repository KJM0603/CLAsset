package com.classet.issue.importer;

import static org.assertj.core.api.Assertions.assertThat;

import com.classet.issue.entity.IssueDatasetStatus;
import com.classet.issue.entity.IssueDatasetVersion;
import com.classet.issue.repository.EconomicIssueRepository;
import com.classet.issue.repository.IssueDatasetVersionRepository;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.MountableFile;

/**
 * 운영 명령 형태 그대로의 수직 검증: {@code prod,issue-import} 프로필, 웹 서버 없음, 커맨드라인 옵션으로
 * 픽스처를 반입·활성화한다. 컨텍스트가 뜨는 것 자체가 러너 성공(실패면 기동 예외)이다.
 */
@ActiveProfiles({"prod", "issue-import"})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.NONE)
@Testcontainers
class IssueImportCommandTest {

    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:17")
            .withDatabaseName("classet_issue_command_test")
            .withUsername("bootstrap_admin")
            .withPassword("ephemeral-admin-password")
            .withEnv("APP_DB_USER", "classet_app")
            .withEnv("APP_DB_PASSWORD", "ephemeral-app-password")
            .withCopyFileToContainer(
                    MountableFile.forHostPath(Path.of("..", "Infra", "db", "init", "01-app-role.sh"), 0744),
                    "/docker-entrypoint-initdb.d/01-app-role.sh");

    @DynamicPropertySource
    static void commandProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("app.database.name", postgres::getDatabaseName);
        registry.add("app.database.username", () -> "classet_app");
        registry.add("app.database.password", () -> "ephemeral-app-password");
        registry.add("classet.jwt.secret", () -> "test-jwt-secret-value-with-at-least-32-bytes");
        registry.add("classet.jwt.access-seconds", () -> 1800L);

        Path bundle;
        try {
            bundle = BundleFixtures.fixtureV2(Files.createTempDirectory("classet-issue-command").resolve("fixture-handoff.v2"));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        registry.add("issue-import.path", bundle::toString);
        registry.add("issue-import.allow-synthetic", () -> "true");
        registry.add("issue-import.activate-after-import", () -> "true");
    }

    @Autowired
    private ApplicationContext context;

    @Autowired
    private IssueDatasetVersionRepository versions;

    @Autowired
    private EconomicIssueRepository issues;

    @Test
    void 명령_프로필로_기동하면_웹_없이_반입과_활성화가_끝난다() {
        IssueDatasetVersion active = versions.findActiveEconomicIssues().orElseThrow();
        assertThat(active.getDatasetVersion()).isEqualTo("fixture-handoff.v2");
        assertThat(active.getStatus()).isEqualTo(IssueDatasetStatus.ACTIVE);
        assertThat(issues.countByIdDatasetVersionId(active.getId())).isEqualTo(3);

        assertThat(context.getBeanNamesForType(SecurityFilterChain.class)).as("비웹 실행에서는 보안 필터 체인을 만들지 않는다").isEmpty();
        assertThat(context.containsBean("issueImportRunner")).isTrue();
    }
}
