package com.classet;

import com.classet.rehearsal.entity.ComparisonType;
import com.classet.rehearsal.entity.Portfolio;
import com.classet.rehearsal.entity.StockAsset;
import com.classet.rehearsal.entity.StockAssetType;
import com.classet.rehearsal.repository.PortfolioRepository;
import com.classet.rehearsal.repository.StockAssetRepository;
import com.classet.result.entity.AssetType;
import com.classet.result.entity.IntervalType;
import com.classet.result.entity.ResultAssetRatio;
import com.classet.result.entity.ResultDailyValue;
import com.classet.result.entity.ResultInterval;
import com.classet.result.entity.ResultIntervalAsset;
import com.classet.result.entity.ResultIntervalType;
import com.classet.result.repository.ResultAssetRatioRepository;
import com.classet.result.repository.ResultDailyValueRepository;
import com.classet.result.repository.ResultIntervalAssetRepository;
import com.classet.result.repository.ResultIntervalRepository;
import com.classet.result.repository.ResultIntervalTypeRepository;
import com.classet.result.repository.ResultRepository;
import jakarta.persistence.EntityManager;
import java.nio.file.Path;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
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
        registry.add("classet.jwt.secret", () -> "test-jwt-secret-value-with-at-least-32-bytes");
        registry.add("classet.jwt.access-seconds", () -> 1800L);
    }

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private Flyway flyway;

    @Autowired
    private MockMvc mvc;

    @Autowired
    private EntityManager entityManager;

    @Autowired
    private PortfolioRepository portfolioRepository;

    @Autowired
    private StockAssetRepository stockAssetRepository;

    @Autowired
    private ResultRepository resultRepository;

    @Autowired
    private ResultIntervalRepository resultIntervalRepository;

    @Autowired
    private ResultIntervalTypeRepository resultIntervalTypeRepository;

    @Autowired
    private ResultIntervalAssetRepository resultIntervalAssetRepository;

    @Autowired
    private ResultAssetRatioRepository resultAssetRatioRepository;

    @Autowired
    private ResultDailyValueRepository resultDailyValueRepository;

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
                .andExpect(status().isUnauthorized())
                .andExpect(header().doesNotExist("Access-Control-Allow-Origin"));
    }

    @Test
    void flywayAppliesAllMigrationsWithAppAccountAndDoesNotReapplyThem() {
        assertThat(flyway.info().pending()).isEmpty();
        assertThat(flyway.validateWithResult().validationSuccessful).isTrue();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT count(*) FROM flyway_schema_history WHERE version = '1' AND success",
                Integer.class)).isEqualTo(1);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT count(*) FROM flyway_schema_history WHERE version = '4' AND success",
                Integer.class)).isEqualTo(1);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT count(*) FROM flyway_schema_history WHERE version = '5' AND success",
                Integer.class)).isEqualTo(1);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT count(*) FROM flyway_schema_history WHERE version = '11' AND success",
                Integer.class)).isEqualTo(1);
        assertThat(flyway.migrate().migrationsExecuted).isZero();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT pg_get_userbyid(relowner) FROM pg_class "
                        + "WHERE oid = 'public.flyway_schema_history'::regclass",
                String.class)).isEqualTo("classet_app");
    }

    @Test
    void schemaContainsExactlyTheAgreedTables() {
        // V1 핵심 5 + V2 가격 데이터 계약 5 + V3 결과 상세 5 + V6 경제 이슈 3 + V11 파생 메타데이터 3
        // + V15 종목 프로필 1 (표시 전용. 가격 데이터 계약과 분리돼 있어 FK 가 없다)
        // + V16 종목별 성과 분해 2
        assertThat(jdbcTemplate.queryForList(
                "SELECT tablename FROM pg_tables WHERE schemaname = 'public' "
                        + "AND tablename <> 'flyway_schema_history'", String.class))
                .containsExactlyInAnyOrder(
                        "users", "learning_progress", "portfolio", "stock_asset", "result",
                        "asset_master", "daily_price", "trading_calendar", "cash_rate", "data_version",
                        "trading_calendar_ordinal", "asset_missing_streak", "asset_availability_metadata",
                        "result_interval", "result_interval_type", "result_interval_asset",
                        "result_asset_ratio", "result_daily_value",
                        "issue_dataset_version", "economic_issue", "issue_import_attempt",
                        "learning_response", "learning_response_item",
                        "learning_chapter_completion",
                        "asset_profile",
                        "result_holding", "result_interval_holding");
        assertThat(jdbcTemplate.queryForList(
                "SELECT column_name FROM information_schema.columns "
                        + "WHERE table_schema = 'public' AND table_name = 'learning_progress'", String.class))
                .doesNotContain("status", "completed_at");
        assertThat(jdbcTemplate.queryForList(
                "SELECT column_name FROM information_schema.columns "
                        + "WHERE table_schema = 'public' AND table_name = 'result'", String.class))
                .contains(
                        "calculation_ms", "financial_data_version",
                        "calculation_policy_version", "issue_data_version", "matching_policy_version")
                .doesNotContain("universe_version", "calculated_at", "return_policy", "Field", "field");
        // V7: 이슈 버전 문자열 길이를 issue_dataset_version.dataset_version(160)과 통일 (API v7.1 1.7)
        assertThat(jdbcTemplate.queryForObject(
                "SELECT character_maximum_length FROM information_schema.columns "
                        + "WHERE table_schema = 'public' AND table_name = 'result' AND column_name = 'issue_data_version'",
                Integer.class)).isEqualTo(160);
        // V5: 현금 기준을 CD91 → 콜금리로 바꾸면서 컬럼명을 소스 중립으로 교체했다 (API v6 10.2)
        assertThat(jdbcTemplate.queryForList(
                "SELECT column_name FROM information_schema.columns "
                        + "WHERE table_schema = 'public' AND table_name = 'cash_rate'", String.class))
                .containsExactlyInAnyOrder("rate_date", "annual_rate");
        assertThat(jdbcTemplate.queryForList(
                "SELECT column_name FROM information_schema.columns "
                        + "WHERE table_schema = 'public' AND table_name = 'trading_calendar_ordinal'", String.class))
                .containsExactlyInAnyOrder("trade_date", "trade_seq");
        assertThat(jdbcTemplate.queryForList(
                "SELECT column_name FROM information_schema.columns "
                        + "WHERE table_schema = 'public' AND table_name = 'asset_missing_streak'", String.class))
                .containsExactlyInAnyOrder(
                        "asset_id", "start_trade_seq", "end_trade_seq", "missing_trading_days");
        assertThat(jdbcTemplate.queryForList(
                "SELECT column_name FROM information_schema.columns "
                        + "WHERE table_schema = 'public' AND table_name = 'asset_availability_metadata'", String.class))
                .containsExactlyInAnyOrder("singleton", "status", "refreshed_at");
        assertThat(jdbcTemplate.queryForObject(
                "SELECT status FROM asset_availability_metadata WHERE singleton", String.class))
                .isEqualTo("STALE");
    }

    @Test
    @Transactional
    void cashRateKeepsAnnualDecimalRangeAfterRename() {
        // RENAME COLUMN 뒤에도 CHECK 제약(연율 소수, 0 ≤ r < 1)이 새 컬럼을 따라가야 한다.
        // ECOS 원본은 연%("2.5")라 변환을 빠뜨리면 여기서 걸린다.
        jdbcTemplate.update("INSERT INTO cash_rate (rate_date, annual_rate) VALUES (DATE '2026-07-31', 0.028150)");
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO cash_rate (rate_date, annual_rate) VALUES (DATE '2026-07-30', 2.815)"))
                .isInstanceOf(DataIntegrityViolationException.class);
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

    @Test
    void detailTableKeysLeadWithParentIdForIndexedLookups() {
        // 조회가 전부 부모 id 기준이라 복합 PK의 선행 컬럼이 부모 id여야 PK 인덱스를 탄다 (V2·V3·V16)
        assertThat(firstPrimaryKeyColumn("result_daily_value")).isEqualTo("result_id");
        assertThat(firstPrimaryKeyColumn("result_asset_ratio")).isEqualTo("result_id");
        assertThat(firstPrimaryKeyColumn("result_interval_asset")).isEqualTo("interval_id");
        assertThat(firstPrimaryKeyColumn("result_interval_type")).isEqualTo("interval_id");
        assertThat(firstPrimaryKeyColumn("result_holding")).isEqualTo("result_id");
        assertThat(firstPrimaryKeyColumn("result_interval_holding")).isEqualTo("interval_id");
        assertThat(firstPrimaryKeyColumn("daily_price")).isEqualTo("asset_id");
    }

    @Test
    @Transactional
    void storesUninvestedAssetGroupAsZeroWithNullReturn() {
        Long resultId = insertResultReturningId(insertPortfolio(insertUser()));
        jdbcTemplate.update("""
                INSERT INTO result_asset_ratio (result_id, asset_type, ratio, return_rate, final_value)
                VALUES (?, 'GOLD', 0, NULL, 0)
                """, resultId);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT return_rate FROM result_asset_ratio WHERE result_id = ? AND asset_type = 'GOLD'",
                BigDecimal.class, resultId)).isNull();
        // 수익률이 NULL(미투자)인데 비중·평가금이 남아 있으면 거부한다 (ck_result_asset_ratio_uninvested)
        assertThatThrownBy(() -> jdbcTemplate.update("""
                INSERT INTO result_asset_ratio (result_id, asset_type, ratio, return_rate, final_value)
                VALUES (?, 'CASH', 0.1, NULL, 1000)
                """, resultId)).isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    @Transactional
    void rejectsUnknownAssetGroup() {
        Long resultId = insertResultReturningId(insertPortfolio(insertUser()));
        assertThatThrownBy(() -> jdbcTemplate.update("""
                INSERT INTO result_asset_ratio (result_id, asset_type, ratio, return_rate, final_value)
                VALUES (?, 'CRYPTO', 0.5, 0.1, 5000000)
                """, resultId)).isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    @Transactional
    void repositoriesPersistExecutionSnapshotAndResultMetadata() {
        Long userId = insertUser();
        Portfolio portfolio = portfolioRepository.saveAndFlush(new Portfolio(
                userId, 10_000_000L, 3_000_000L, 2_000_000L, 1_000_000L,
                LocalDate.of(2020, 1, 1), LocalDate.of(2025, 1, 1)));

        stockAssetRepository.saveAllAndFlush(List.of(
                new StockAsset(portfolio.getId(), StockAssetType.ETF,
                        "실행 당시 ETF 이름", "069500", 2_000_000L),
                new StockAsset(portfolio.getId(), StockAssetType.STOCK,
                        "실행 당시 종목 이름", "005930", 2_000_000L)
        ));

        com.classet.result.entity.Result result = resultRepository.saveAndFlush(
                new com.classet.result.entity.Result(
                        portfolio.getId(), LocalDate.of(2020, 1, 2), LocalDate.of(2024, 12, 30),
                        13_200_000L, new BigDecimal("0.32000000"), new BigDecimal("-0.18610000"),
                        1234, "financial-total-return-2026-09-07.v1",
                        "buy-and-hold-total-return.v2", "gdelt-20150301-20260731.v1"));

        ResultInterval interval = resultIntervalRepository.saveAndFlush(new ResultInterval(
                result.getId(), LocalDate.of(2020, 2, 19), LocalDate.of(2020, 3, 23),
                new BigDecimal("-0.18610000")));
        resultIntervalTypeRepository.saveAndFlush(new ResultIntervalType(interval.getId(), IntervalType.MDD));
        resultIntervalAssetRepository.saveAndFlush(new ResultIntervalAsset(
                interval.getId(), AssetType.STOCK, new BigDecimal("0.42000000"),
                new BigDecimal("-0.40000000"), new BigDecimal("-0.16800000")));
        resultAssetRatioRepository.saveAndFlush(new ResultAssetRatio(
                result.getId(), AssetType.STOCK, new BigDecimal("0.46000000"),
                new BigDecimal("0.51800000"), 6_072_000L));
        resultDailyValueRepository.saveAllAndFlush(List.of(
                new ResultDailyValue(result.getId(), LocalDate.of(2020, 1, 2), 10_000_000L),
                new ResultDailyValue(result.getId(), LocalDate.of(2024, 12, 30), 13_200_000L)
        ));

        Instant savedAt = Instant.parse("2026-09-09T06:30:00Z");
        portfolio.saveToArchive("안정형 전략", savedAt);
        portfolioRepository.flush();
        entityManager.clear();

        Portfolio reloadedPortfolio = portfolioRepository.findById(portfolio.getId()).orElseThrow();
        assertThat(reloadedPortfolio.isSaved()).isTrue();
        assertThat(reloadedPortfolio.getTitle()).isEqualTo("안정형 전략");
        assertThat(reloadedPortfolio.getSavedAt()).isEqualTo(savedAt);
        assertThat(reloadedPortfolio.getCreatedAt()).isNotNull();
        assertThat(reloadedPortfolio.getUpdatedAt()).isNotNull();
        assertThat(stockAssetRepository.findByPortfolioIdOrderByIdAsc(portfolio.getId()))
                .extracting(StockAsset::getSymbol)
                .containsExactly("069500", "005930");

        com.classet.result.entity.Result reloadedResult =
                resultRepository.findByPortfolioId(portfolio.getId()).orElseThrow();
        assertThat(reloadedResult.getReturnRate()).isEqualByComparingTo("0.32000000");
        assertThat(reloadedResult.getFinancialDataVersion())
                .isEqualTo("financial-total-return-2026-09-07.v1");
        assertThat(reloadedResult.getCalculationPolicyVersion())
                .isEqualTo("buy-and-hold-total-return.v2");
        assertThat(reloadedResult.getIssueDataVersion())
                .isEqualTo("gdelt-20150301-20260731.v1");
        assertThat(resultIntervalRepository.findByResultIdOrderByStartDateAscIdAsc(result.getId()))
                .extracting(ResultInterval::getId)
                .containsExactly(interval.getId());
        assertThat(resultIntervalTypeRepository.findByIdIntervalIdIn(List.of(interval.getId())))
                .extracting(ResultIntervalType::getType)
                .containsExactly(IntervalType.MDD);
        assertThat(resultIntervalAssetRepository.findByIdIntervalIdIn(List.of(interval.getId())))
                .extracting(ResultIntervalAsset::getAssetType)
                .containsExactly(AssetType.STOCK);
        assertThat(resultAssetRatioRepository.findByIdResultId(result.getId()))
                .extracting(ResultAssetRatio::getAssetType)
                .containsExactly(AssetType.STOCK);
        assertThat(resultDailyValueRepository.findByIdResultIdOrderByIdValuationDateAsc(result.getId()))
                .extracting(ResultDailyValue::getValuationDate)
                .containsExactly(LocalDate.of(2020, 1, 2), LocalDate.of(2024, 12, 30));
    }

    @Test
    @Transactional
    void archiveFlagChangesKeepOriginalPortfolioAndResult() {
        Long userId = insertUser();
        Portfolio portfolio = portfolioRepository.saveAndFlush(new Portfolio(
                userId, 1_000_000L, 0L, 0L, 1_000_000L,
                LocalDate.of(2020, 1, 1), LocalDate.of(2025, 1, 1)));
        com.classet.result.entity.Result result = resultRepository.saveAndFlush(
                new com.classet.result.entity.Result(
                        portfolio.getId(), LocalDate.of(2020, 1, 2), LocalDate.of(2024, 12, 30),
                        1_100_000L, new BigDecimal("0.10000000"), new BigDecimal("-0.05000000"),
                        10, "financial-v1", "calculation-v1", null));
        assertThat(result.getIssueDataVersion()).isNull();

        Instant firstSavedAt = Instant.parse("2026-09-09T02:00:00Z");
        portfolio.saveToArchive("첫 이름", firstSavedAt);
        portfolioRepository.flush();
        assertThat(portfolioRepository
                .findByUserIdAndSavedTrueAndParentPortfolioIdIsNullOrderBySavedAtDesc(userId))
                .extracting(Portfolio::getId)
                .containsExactly(portfolio.getId());
        assertThat(portfolioRepository
                .findByUserIdAndSavedTrueAndParentPortfolioIdIsNullAndRequestedStartDateAndRequestedEndDateOrderBySavedAtDesc(
                        userId, LocalDate.of(2020, 1, 1), LocalDate.of(2025, 1, 1)))
                .extracting(Portfolio::getId)
                .containsExactly(portfolio.getId());

        portfolio.removeFromArchive();
        portfolioRepository.flush();
        entityManager.clear();
        assertThat(portfolioRepository
                .findByUserIdAndSavedTrueAndParentPortfolioIdIsNullOrderBySavedAtDesc(userId)).isEmpty();
        assertThat(portfolioRepository.findById(portfolio.getId())).isPresent();
        assertThat(resultRepository.findByPortfolioId(portfolio.getId()))
                .get()
                .extracting(com.classet.result.entity.Result::getId)
                .isEqualTo(result.getId());

        Portfolio reloaded = portfolioRepository.findById(portfolio.getId()).orElseThrow();
        Instant secondSavedAt = Instant.parse("2026-09-09T03:00:00Z");
        reloaded.saveToArchive("다시 저장한 이름", secondSavedAt);
        portfolioRepository.flush();
        assertThat(reloaded.getId()).isEqualTo(portfolio.getId());
        assertThat(reloaded.getSavedAt()).isEqualTo(secondSavedAt);

        Portfolio comparison = portfolioRepository.saveAndFlush(Portfolio.comparison(
                userId, 1_000_000L, 200_000L, 200_000L, 200_000L,
                LocalDate.of(2020, 1, 1), LocalDate.of(2025, 1, 1),
                portfolio.getId(), ComparisonType.MAX_RETURN));
        assertThat(portfolioRepository.findByParentPortfolioIdOrderByIdAsc(portfolio.getId()))
                .extracting(Portfolio::getId)
                .containsExactly(comparison.getId());
        assertThatThrownBy(() -> comparison.saveToArchive("저장 불가", secondSavedAt))
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    @Transactional
    void archiveConditionalUpdateOnlySucceedsOnceAndKeepsTheFirstValues() {
        Long userId = insertUser();
        Portfolio portfolio = portfolioRepository.saveAndFlush(new Portfolio(
                userId, 1_000_000L, 0L, 0L, 1_000_000L,
                LocalDate.of(2020, 1, 1), LocalDate.of(2025, 1, 1)));
        Instant firstSavedAt = Instant.parse("2026-09-10T01:00:00Z");
        Instant secondSavedAt = Instant.parse("2026-09-10T02:00:00Z");

        int firstUpdate = portfolioRepository.saveToArchiveIfUnsaved(
                portfolio.getId(), userId, "첫 제목", firstSavedAt);
        int secondUpdate = portfolioRepository.saveToArchiveIfUnsaved(
                portfolio.getId(), userId, "덮어쓸 제목", secondSavedAt);

        assertThat(firstUpdate).isEqualTo(1);
        assertThat(secondUpdate).isZero();
        Portfolio saved = portfolioRepository.findById(portfolio.getId()).orElseThrow();
        assertThat(saved.isSaved()).isTrue();
        assertThat(saved.getTitle()).isEqualTo("첫 제목");
        assertThat(saved.getSavedAt()).isEqualTo(firstSavedAt);
        assertThat(saved.getUpdatedAt()).isEqualTo(firstSavedAt);

        int firstRemoval = portfolioRepository.removeFromArchiveIfSaved(
                portfolio.getId(), userId, secondSavedAt);
        int secondRemoval = portfolioRepository.removeFromArchiveIfSaved(
                portfolio.getId(), userId, secondSavedAt.plusSeconds(1));

        assertThat(firstRemoval).isEqualTo(1);
        assertThat(secondRemoval).isZero();
        Portfolio removed = portfolioRepository.findById(portfolio.getId()).orElseThrow();
        assertThat(removed.isSaved()).isFalse();
        assertThat(removed.getTitle()).isEqualTo("첫 제목");
        assertThat(removed.getSavedAt()).isEqualTo(firstSavedAt);
        assertThat(removed.getUpdatedAt()).isEqualTo(secondSavedAt);
    }

    @Test
    @Transactional
    void bulkResultRepositoriesFetchComparisonChildrenAndDetailsInStableOrder() {
        Long userId = insertUser();
        Portfolio parent = portfolioRepository.saveAndFlush(new Portfolio(
                userId, 10_000_000L, 3_000_000L, 2_000_000L, 1_000_000L,
                LocalDate.of(2020, 1, 1), LocalDate.of(2025, 1, 1)));
        Portfolio maxReturn = portfolioRepository.saveAndFlush(Portfolio.comparison(
                userId, 10_000_000L, 2_000_000L, 1_000_000L, 1_000_000L,
                LocalDate.of(2020, 1, 1), LocalDate.of(2025, 1, 1),
                parent.getId(), ComparisonType.MAX_RETURN));
        Portfolio minMdd = portfolioRepository.saveAndFlush(Portfolio.comparison(
                userId, 10_000_000L, 4_000_000L, 2_000_000L, 2_000_000L,
                LocalDate.of(2020, 1, 1), LocalDate.of(2025, 1, 1),
                parent.getId(), ComparisonType.MIN_MDD));

        StockAsset minMddStock = stockAssetRepository.saveAndFlush(new StockAsset(
                minMdd.getId(), StockAssetType.STOCK, "두 번째 자식", "005930", 2_000_000L));
        StockAsset maxReturnEtf = stockAssetRepository.saveAndFlush(new StockAsset(
                maxReturn.getId(), StockAssetType.ETF, "첫 번째 자식", "069500", 6_000_000L));

        com.classet.result.entity.Result maxReturnResult = resultRepository.saveAndFlush(
                new com.classet.result.entity.Result(
                        maxReturn.getId(), LocalDate.of(2020, 1, 2), LocalDate.of(2024, 12, 30),
                        14_000_000L, new BigDecimal("0.40000000"), new BigDecimal("-0.20000000"),
                        10, "financial-v1", "policy-v1", "issue-v1"));
        com.classet.result.entity.Result minMddResult = resultRepository.saveAndFlush(
                new com.classet.result.entity.Result(
                        minMdd.getId(), LocalDate.of(2020, 1, 2), LocalDate.of(2024, 12, 30),
                        11_000_000L, new BigDecimal("0.10000000"), new BigDecimal("-0.10000000"),
                        20, "financial-v1", "policy-v1", "issue-v1"));

        ResultInterval later = resultIntervalRepository.saveAndFlush(new ResultInterval(
                maxReturnResult.getId(), LocalDate.of(2022, 1, 1), LocalDate.of(2022, 2, 1),
                new BigDecimal("0.10000000")));
        ResultInterval earlier = resultIntervalRepository.saveAndFlush(new ResultInterval(
                maxReturnResult.getId(), LocalDate.of(2020, 2, 19), LocalDate.of(2020, 3, 23),
                new BigDecimal("-0.20000000")));
        ResultInterval otherResult = resultIntervalRepository.saveAndFlush(new ResultInterval(
                minMddResult.getId(), LocalDate.of(2021, 1, 1), LocalDate.of(2021, 2, 1),
                new BigDecimal("-0.10000000")));
        resultIntervalTypeRepository.saveAllAndFlush(List.of(
                new ResultIntervalType(earlier.getId(), IntervalType.UP20),
                new ResultIntervalType(earlier.getId(), IntervalType.MDD),
                new ResultIntervalType(later.getId(), IntervalType.DOWN20)));
        resultIntervalAssetRepository.saveAllAndFlush(List.of(
                new ResultIntervalAsset(earlier.getId(), AssetType.STOCK,
                        new BigDecimal("0.40000000"), new BigDecimal("-0.40000000"),
                        new BigDecimal("-0.16000000")),
                new ResultIntervalAsset(earlier.getId(), AssetType.BOND,
                        new BigDecimal("0.30000000"), new BigDecimal("-0.03000000"),
                        new BigDecimal("-0.00900000"))));
        resultAssetRatioRepository.saveAllAndFlush(List.of(
                new ResultAssetRatio(maxReturnResult.getId(), AssetType.STOCK,
                        new BigDecimal("0.60000000"), new BigDecimal("0.50000000"), 8_400_000L),
                new ResultAssetRatio(minMddResult.getId(), AssetType.BOND,
                        new BigDecimal("0.40000000"), new BigDecimal("0.05000000"), 4_400_000L)));
        entityManager.clear();

        List<Long> portfolioIds = List.of(maxReturn.getId(), minMdd.getId());
        List<Long> resultIds = List.of(maxReturnResult.getId(), minMddResult.getId());
        assertThat(portfolioRepository
                .findByParentPortfolioIdAndUserIdAndComparisonTypeInOrderByIdAsc(
                        parent.getId(), userId, ComparisonType.systemGeneratedOrder()))
                .extracting(Portfolio::getId)
                .containsExactly(maxReturn.getId(), minMdd.getId());
        assertThat(stockAssetRepository.findByPortfolioIdInOrderByPortfolioIdAscIdAsc(portfolioIds))
                .extracting(StockAsset::getId)
                .containsExactly(maxReturnEtf.getId(), minMddStock.getId());
        assertThat(resultRepository.findByPortfolioIdInOrderByPortfolioIdAsc(portfolioIds))
                .extracting(com.classet.result.entity.Result::getId)
                .containsExactly(maxReturnResult.getId(), minMddResult.getId());
        assertThat(resultIntervalRepository
                .findByResultIdInOrderByResultIdAscStartDateAscIdAsc(resultIds))
                .extracting(ResultInterval::getId)
                .containsExactly(earlier.getId(), later.getId(), otherResult.getId());
        assertThat(resultIntervalTypeRepository
                .findByIdIntervalIdInOrderByIdIntervalIdAscIdTypeAsc(
                        List.of(earlier.getId(), later.getId())))
                .extracting(ResultIntervalType::getType)
                .containsExactly(IntervalType.DOWN20, IntervalType.MDD, IntervalType.UP20);
        assertThat(resultIntervalAssetRepository
                .findByIdIntervalIdInOrderByIdIntervalIdAscIdAssetTypeAsc(List.of(earlier.getId())))
                .extracting(ResultIntervalAsset::getAssetType)
                .containsExactly(AssetType.BOND, AssetType.STOCK);
        assertThat(resultAssetRatioRepository
                .findByIdResultIdInOrderByIdResultIdAscIdAssetTypeAsc(resultIds))
                .extracting(ResultAssetRatio::getAssetType)
                .containsExactly(AssetType.STOCK, AssetType.BOND);
    }

    private Long insertResultReturningId(Long portfolioId) {
        insertResult(portfolioId);
        return jdbcTemplate.queryForObject(
                "SELECT id FROM result WHERE portfolio_id = ?", Long.class, portfolioId);
    }

    private String firstPrimaryKeyColumn(String table) {
        return jdbcTemplate.queryForObject("""
                SELECT kcu.column_name
                FROM information_schema.table_constraints tc
                JOIN information_schema.key_column_usage kcu
                  ON kcu.constraint_name = tc.constraint_name AND kcu.table_schema = tc.table_schema
                WHERE tc.table_schema = 'public' AND tc.table_name = ? AND tc.constraint_type = 'PRIMARY KEY'
                ORDER BY kcu.ordinal_position
                LIMIT 1
                """, String.class, table);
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
