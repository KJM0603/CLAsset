package com.classet;

import java.nio.file.Path;
import java.math.BigDecimal;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.MountableFile;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ActiveProfiles("prod")
@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
class ClassetApplicationTest {

    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:17")
            .withDatabaseName("classet_test")
            .withUsername("bootstrap_admin")
            .withPassword("ephemeral-admin-password")
            .withEnv("APP_DB_USER", "classet_app")
            .withEnv("APP_DB_PASSWORD", "ephemeral-app-password")
            .withCopyFileToContainer(
                    MountableFile.forHostPath(Path.of("..", "Infra", "db", "init", "01-app-role.sh"), 0744),
                    "/docker-entrypoint-initdb.d/01-app-role.sh");

    @DynamicPropertySource
    static void databaseProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("app.database.name", postgres::getDatabaseName);
        registry.add("app.database.username", () -> "classet_app");
        registry.add("app.database.password", () -> "ephemeral-app-password");
    }

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private Flyway flyway;

    @Autowired
    private MockMvc mvc;

    @Test
    void connectsToPostgresql17UsingNonSuperuserAppAccount() {
        Integer version = jdbcTemplate.queryForObject("SHOW server_version_num", Integer.class);
        assertThat(version).isBetween(170000, 179999);
        assertThat(jdbcTemplate.queryForObject("SELECT current_user", String.class)).isEqualTo("classet_app");
        assertThat(jdbcTemplate.queryForObject(
                "SELECT rolsuper FROM pg_roles WHERE rolname = current_user", Boolean.class)).isFalse();
        assertThat(jdbcTemplate.queryForObject("SELECT 1", Integer.class)).isEqualTo(1);
    }

    @Test
    void databaseHealthIsUpAndDetailsAreHidden() throws Exception {
        mvc.perform(get("/actuator/health"))
                .andExpect(status().isOk())
                .andExpect(content().json("{\"status\":\"UP\"}"))
                .andExpect(jsonPath("$.components").doesNotExist());
    }

    @Test
    void productionDoesNotEnableDevelopmentCors() throws Exception {
        mvc.perform(get("/api/does-not-exist").header("Origin", "http://localhost:5173"))
                .andExpect(status().isNotFound())
                .andExpect(header().doesNotExist("Access-Control-Allow-Origin"));
    }

    @Test
    void flywayAppliesV1WithAppAccountAndDoesNotReapplyIt() {
        assertThat(flyway.info().pending()).isEmpty();
        assertThat(flyway.validateWithResult().validationSuccessful).isTrue();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT count(*) FROM flyway_schema_history WHERE version = '1' AND success",
                Integer.class)).isEqualTo(1);
        assertThat(flyway.migrate().migrationsExecuted).isZero();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT pg_get_userbyid(relowner) FROM pg_class "
                        + "WHERE oid = 'public.flyway_schema_history'::regclass",
                String.class)).isEqualTo("classet_app");
    }

    @Test
    void initialSchemaContainsOnlyTheFiveAgreedBusinessTables() {
        assertThat(jdbcTemplate.queryForList(
                "SELECT tablename FROM pg_tables WHERE schemaname = 'public' "
                        + "AND tablename <> 'flyway_schema_history'", String.class))
                .containsExactlyInAnyOrder("users", "learning_progress", "portfolio", "stock_asset", "result");
        assertThat(jdbcTemplate.queryForList(
                "SELECT column_name FROM information_schema.columns "
                        + "WHERE table_schema = 'public' AND table_name = 'learning_progress'", String.class))
                .doesNotContain("status", "completed_at");
        assertThat(jdbcTemplate.queryForList(
                "SELECT column_name FROM information_schema.columns "
                        + "WHERE table_schema = 'public' AND table_name = 'result'", String.class))
                .contains("calculation_ms").doesNotContain("Field", "field");
    }

    @Test
    @Transactional
    void storesExecutionSnapshotAndPreservesItWhenRemovedFromArchive() {
        Long userId = insertUser();
        jdbcTemplate.update("INSERT INTO learning_progress (user_id) VALUES (?)", userId);
        var progress = jdbcTemplate.queryForMap(
                "SELECT current_chapter, current_content_id, current_bundle_id "
                        + "FROM learning_progress WHERE user_id = ?", userId);
        assertThat(progress.get("current_chapter")).isEqualTo(1);
        assertThat(progress.get("current_content_id")).isNull();
        assertThat(progress.get("current_bundle_id")).isNull();

        Long portfolioId = insertPortfolio(userId);
        String snapshotName = "실행 당시 이름을 보존하는 긴 ETF 종목 표시명";
        jdbcTemplate.update("""
                INSERT INTO stock_asset (portfolio_id, type, name, symbol, cost)
                VALUES (?, 'ETF', ?, '069500', 1000000)
                """, portfolioId, snapshotName);
        insertResult(portfolioId);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT is_saved FROM portfolio WHERE id = ?", Boolean.class, portfolioId)).isFalse();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT title FROM portfolio WHERE id = ?", String.class, portfolioId)).isNull();

        jdbcTemplate.update("""
                UPDATE portfolio SET title = '첫 전략', is_saved = TRUE,
                    saved_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?
                """, portfolioId);
        jdbcTemplate.update("UPDATE portfolio SET is_saved = FALSE WHERE id = ?", portfolioId);

        var snapshot = jdbcTemplate.queryForMap("""
                SELECT p.total_amount, p.cash, s.symbol, s.name, r.final_value,
                       r.return_rate, r.calculation_ms
                FROM portfolio p JOIN stock_asset s ON s.portfolio_id = p.id
                JOIN result r ON r.portfolio_id = p.id WHERE p.id = ?
                """, portfolioId);
        assertThat(snapshot.get("total_amount")).isEqualTo(10000000L);
        assertThat(snapshot.get("cash")).isEqualTo(9000000L);
        assertThat(snapshot.get("symbol")).isEqualTo("069500");
        assertThat(snapshot.get("name")).isEqualTo(snapshotName);
        assertThat(snapshot.get("final_value")).isEqualTo(9354500L);
        assertThat((BigDecimal) snapshot.get("return_rate")).isEqualByComparingTo("-0.06455");
        assertThat(snapshot.get("calculation_ms")).isNull();
        jdbcTemplate.update("UPDATE result SET calculation_ms = 1234 WHERE portfolio_id = ?", portfolioId);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT calculation_ms FROM result WHERE portfolio_id = ?", Integer.class, portfolioId))
                .isEqualTo(1234);
    }

    @Test
    @Transactional
    void preventsDuplicateEmails() {
        insertUser();
        assertThatThrownBy(this::insertUser).isInstanceOf(DuplicateKeyException.class);
    }

    @Test
    @Transactional
    void preventsDuplicateProgressForOneUser() {
        Long userId = insertUser();
        jdbcTemplate.update("INSERT INTO learning_progress (user_id) VALUES (?)", userId);
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO learning_progress (user_id) VALUES (?)", userId))
                .isInstanceOf(DuplicateKeyException.class);
    }

    @Test
    @Transactional
    void preventsDuplicateResultsForOneExecution() {
        Long portfolioId = insertPortfolio(insertUser());
        insertResult(portfolioId);
        assertThatThrownBy(() -> insertResult(portfolioId)).isInstanceOf(DuplicateKeyException.class);
    }

    @Test
    @Transactional
    void preventsStockItemsWithoutAPortfolio() {
        assertThatThrownBy(() -> jdbcTemplate.update("""
                INSERT INTO stock_asset (portfolio_id, type, name, symbol, cost)
                VALUES (-1, 'ETF', '존재하지 않는 실행', '069500', 1000000)
                """)).isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    @Transactional
    void linksComparisonToOriginalExecution() {
        Long userId = insertUser();
        Long parentId = insertPortfolio(userId);
        Long childId = insertPortfolio(userId);
        jdbcTemplate.update("""
                UPDATE portfolio SET parent_portfolio_id = ?, comparison_type = 'MIN_MDD' WHERE id = ?
                """, parentId, childId);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT parent_portfolio_id FROM portfolio WHERE id = ?", Long.class, childId))
                .isEqualTo(parentId);
        assertThatThrownBy(() -> jdbcTemplate.update("DELETE FROM portfolio WHERE id = ?", parentId))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    private Long insertUser() {
        return jdbcTemplate.queryForObject("""
                INSERT INTO users (email, nickname, password)
                VALUES ('schema-test@example.com', '테스트 사용자', 'test-only-password-hash') RETURNING id
                """, Long.class);
    }

    private Long insertPortfolio(Long userId) {
        return jdbcTemplate.queryForObject("""
                INSERT INTO portfolio (user_id, total_amount, cash, requested_start_date, requested_end_date)
                VALUES (?, 10000000, 9000000, DATE '2020-01-01', DATE '2025-01-01') RETURNING id
                """, Long.class, userId);
    }

    private void insertResult(Long portfolioId) {
        jdbcTemplate.update("""
                INSERT INTO result (portfolio_id, actual_start_date, actual_end_date,
                                    final_value, return_rate, max_drawdown)
                VALUES (?, DATE '2020-01-02', DATE '2024-12-31', 9354500, -0.06455, -0.186)
                """, portfolioId);
    }
}
