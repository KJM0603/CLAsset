package com.classet.learning;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.classet.global.exception.BusinessException;
import com.classet.learning.dto.LearningStatusResponse;
import com.classet.learning.exception.LearningErrorCode;
import com.classet.learning.service.LearningChapterCompletionService;
import java.nio.file.Path;
import java.time.OffsetDateTime;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.MountableFile;

@ActiveProfiles("prod")
@SpringBootTest
@Testcontainers
class LearningChapterCompletionIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:17")
            .withDatabaseName("classet_learning_completion_test")
            .withUsername("bootstrap_admin")
            .withPassword("ephemeral-admin-password")
            .withEnv("APP_DB_USER", "classet_app")
            .withEnv("APP_DB_PASSWORD", "ephemeral-app-password")
            .withCopyFileToContainer(
                    MountableFile.forHostPath(
                            Path.of("..", "Infra", "db", "init", "01-app-role.sh"), 0744),
                    "/docker-entrypoint-initdb.d/01-app-role.sh");

    @DynamicPropertySource
    static void databaseProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("app.database.name", postgres::getDatabaseName);
        registry.add("app.database.username", () -> "classet_app");
        registry.add("app.database.password", () -> "ephemeral-app-password");
        registry.add("classet.jwt.secret", () -> "test-jwt-secret-value-with-at-least-32-bytes");
        registry.add("classet.jwt.access-seconds", () -> 1800L);
    }

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private LearningChapterCompletionService service;

    private Long userId;

    @BeforeEach
    void setUp() {
        jdbc.update("DELETE FROM learning_chapter_completion");
        jdbc.update("DELETE FROM learning_response");
        jdbc.update("DELETE FROM users");
        userId = insertUser("completion@example.com");
    }

    @Test
    void duplicateCompletionKeepsOneRowAndFirstCompletedAt() {
        service.complete(userId, 1);
        OffsetDateTime firstCompletedAt = completedAt(userId, 1);

        service.complete(userId, 1);

        assertThat(jdbc.queryForObject("""
                SELECT count(*)
                FROM learning_chapter_completion
                WHERE user_id = ? AND chapter_id = ?
                """, Integer.class, userId, 1)).isEqualTo(1);
        assertThat(completedAt(userId, 1)).isEqualTo(firstCompletedAt);
    }

    @Test
    void completionsAreSeparatedByUser() {
        Long otherUserId = insertUser("other-completion@example.com");
        service.complete(userId, 1);
        service.complete(otherUserId, 1);
        service.complete(otherUserId, 2);

        assertThat(service.getStatus(userId).chapters()).containsExactly(
                status(1, true, true),
                status(2, false, true),
                status(3, false, false));
        assertThat(service.getStatus(otherUserId).chapters()).containsExactly(
                status(1, true, true),
                status(2, true, true),
                status(3, false, true));
    }

    @Test
    void incompletePreviousChapterRejectsCompletionWithoutCreatingRow() {
        assertThatThrownBy(() -> service.complete(userId, 2))
                .isInstanceOf(BusinessException.class)
                .satisfies(exception -> assertThat(((BusinessException) exception).getErrorCode())
                        .isEqualTo(LearningErrorCode.PREVIOUS_CHAPTER_NOT_COMPLETED));
        assertThat(completionCount(userId, 2)).isZero();

        service.complete(userId, 1);
        assertThatThrownBy(() -> service.complete(userId, 3))
                .isInstanceOf(BusinessException.class)
                .satisfies(exception -> assertThat(((BusinessException) exception).getErrorCode())
                        .isEqualTo(LearningErrorCode.PREVIOUS_CHAPTER_NOT_COMPLETED));
        assertThat(completionCount(userId, 3)).isZero();
    }

    @Test
    void completingPreviousChapterChangesOnlyNextChapterUnlock() {
        assertThat(service.getStatus(userId).chapters()).containsExactly(
                status(1, false, true),
                status(2, false, false),
                status(3, false, false));

        service.complete(userId, 1);
        assertThat(service.getStatus(userId).chapters()).containsExactly(
                status(1, true, true),
                status(2, false, true),
                status(3, false, false));

        service.complete(userId, 2);
        assertThat(service.getStatus(userId).chapters()).containsExactly(
                status(1, true, true),
                status(2, true, true),
                status(3, false, true));

        service.complete(userId, 3);
        assertThat(service.getStatus(userId).chapters()).containsExactly(
                status(1, true, true),
                status(2, true, true),
                status(3, true, true));
    }

    private LearningStatusResponse.ChapterStatus status(
            Integer chapterId,
            boolean completed,
            boolean unlocked
    ) {
        return new LearningStatusResponse.ChapterStatus(chapterId, completed, unlocked);
    }

    private Long insertUser(String email) {
        return jdbc.queryForObject("""
                INSERT INTO users (email, nickname, password)
                VALUES (?, 'completion test', 'test-password-hash')
                RETURNING id
                """, Long.class, email);
    }

    private OffsetDateTime completedAt(Long completionUserId, Integer chapterId) {
        return jdbc.queryForObject("""
                SELECT completed_at
                FROM learning_chapter_completion
                WHERE user_id = ? AND chapter_id = ?
                """, OffsetDateTime.class, completionUserId, chapterId);
    }

    private int completionCount(Long completionUserId, Integer chapterId) {
        return jdbc.queryForObject("""
                SELECT count(*)
                FROM learning_chapter_completion
                WHERE user_id = ? AND chapter_id = ?
                """, Integer.class, completionUserId, chapterId);
    }
}
