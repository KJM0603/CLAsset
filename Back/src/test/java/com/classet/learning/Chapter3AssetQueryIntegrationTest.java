package com.classet.learning;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.classet.learning.dto.Chapter3AssetQuery;
import com.classet.learning.dto.Chapter3AssetResponse;
import com.classet.learning.service.Chapter3AssetQueryService;
import com.classet.marketdata.entity.AssetMasterType;
import com.classet.marketdata.repository.AssetAvailabilityRepository;
import io.micrometer.core.instrument.MeterRegistry;
import java.math.BigDecimal;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.InvalidDataAccessApiUsageException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.MountableFile;

@ActiveProfiles("prod")
@SpringBootTest
@Testcontainers
@Transactional
class Chapter3AssetQueryIntegrationTest {

    private static final List<LocalDate> TRADING_DAYS = List.of(
            LocalDate.of(2020, 2, 19),
            LocalDate.of(2020, 2, 20),
            LocalDate.of(2020, 2, 21),
            LocalDate.of(2020, 2, 24),
            LocalDate.of(2020, 2, 25),
            LocalDate.of(2020, 2, 26),
            LocalDate.of(2020, 2, 27),
            LocalDate.of(2020, 2, 28),
            LocalDate.of(2020, 3, 2),
            LocalDate.of(2020, 3, 3),
            LocalDate.of(2020, 3, 4),
            LocalDate.of(2020, 3, 23));

    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:17")
            .withDatabaseName("classet_chapter3_asset_test")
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
    private JdbcTemplate jdbc;

    @Autowired
    private Chapter3AssetQueryService service;

    @Autowired
    private AssetAvailabilityRepository availabilityRepository;

    @Autowired
    private MeterRegistry meterRegistry;

    @BeforeEach
    void seedMarketData() {
        jdbc.batchUpdate(
                "INSERT INTO trading_calendar (trade_date) VALUES (?)",
                TRADING_DAYS.stream().map(date -> new Object[]{date}).toList());
        jdbc.update("""
                INSERT INTO asset_master
                    (asset_id, type, name, symbol, data_start, data_end)
                VALUES
                    ('000001', 'ETF', '공통 이름', '000001', DATE '2020-02-19', DATE '2020-03-23'),
                    ('069500', 'ETF', '공통 이름', '069500', DATE '2020-02-19', DATE '2020-03-23'),
                    ('111111', 'ETF', '허용 결측', '111111', DATE '2020-02-19', DATE '2020-03-23'),
                    ('222222', 'ETF', '초과 결측', '222222', DATE '2020-02-19', DATE '2020-03-23'),
                    ('333333', 'ETF', '늦은 시작', '333333', DATE '2020-02-20', DATE '2020-03-23'),
                    ('444444', 'ETF', '이른 종료', '444444', DATE '2020-02-19', DATE '2020-03-04'),
                    ('005930', 'STOCK', '삼성전자', '005930', DATE '2020-02-19', DATE '2020-03-23'),
                    ('BOND_REP', 'BOND_REP', '채권 대표', 'KTB-TR', DATE '2020-02-19', DATE '2020-03-23'),
                    ('GOLD_REP', 'GOLD_REP', '금 대표', 'KRX-GOLD-1KG', DATE '2020-02-19', DATE '2020-03-23')
                """);

        insertPrices("000001", TRADING_DAYS);
        insertPrices("069500", TRADING_DAYS);
        insertPrices("111111", withoutRange(1, 5));
        insertPrices("222222", withoutRange(1, 6));
        insertPrices("333333", TRADING_DAYS.subList(1, TRADING_DAYS.size()));
        insertPrices("444444", TRADING_DAYS.subList(0, 11));
        insertPrices("005930", TRADING_DAYS);
        insertPrices("BOND_REP", TRADING_DAYS);
        insertPrices("GOLD_REP", TRADING_DAYS);

        // 운영 반입과 동일하게 기초 데이터 적재 후 거래일 서수·연속 결측 구간을 한 번 파생한다.
        jdbc.execute("SELECT refresh_asset_availability_metadata()");

        // V15 가 실제 시장 프로필을 싣고 오는데 여기 시드는 069500·005930 같은 실제 코드를 쓴다.
        // 이 클래스가 보는 것은 범위·결측·유형 규칙이라, 규모 정렬이 순서를 흔들지 않게 비운다.
        // 규모 정렬과 분류 전달은 AssetQueryIntegrationTest 가 검증한다 (S15P21A607-219).
        jdbc.update("DELETE FROM asset_profile");
    }

    @Test
    void filtersByFullPeriodMissingLimitAndTypeThenSortsByNameAndCode() {
        assertThat(service.findAssets("SCENARIO_01", new Chapter3AssetQuery("ETF")))
                .containsExactly(
                        new Chapter3AssetResponse("000001", "공통 이름", null, null),
                        new Chapter3AssetResponse("069500", "공통 이름", null, null),
                        new Chapter3AssetResponse("111111", "허용 결측", null, null));
    }

    @Test
    void stockQueryExcludesEtfsAndRepresentativeSeries() {
        assertThat(service.findAssets("SCENARIO_01", new Chapter3AssetQuery("STOCK")))
                .containsExactly(new Chapter3AssetResponse("005930", "삼성전자", null, null));
    }

    @Test
    void noMatchingAssetReturnsEmptyList() {
        jdbc.update("DELETE FROM daily_price WHERE asset_id = '005930'");
        jdbc.update("DELETE FROM asset_master WHERE asset_id = '005930'");

        assertThat(service.findAssets("SCENARIO_01", new Chapter3AssetQuery("STOCK"))).isEmpty();
    }

    @Test
    void requestedCodeFilterUsesTheSameFullPeriodAndTypeRules() {
        assertThat(availabilityRepository.findAvailableAcrossPeriod(
                AssetMasterType.ETF,
                List.of("069500", "111111", "222222", "333333", "444444", "005930"),
                LocalDate.of(2020, 2, 19),
                LocalDate.of(2020, 3, 23),
                5))
                .extracting("code")
                .containsExactly("069500", "111111");
    }

    @Test
    void longGapIsAllowedWhenRequestedPeriodOverlapsNoMoreThanTheMissingLimit() {
        assertThat(availabilityRepository.findAvailableAcrossPeriod(
                AssetMasterType.ETF,
                List.of("222222"),
                LocalDate.of(2020, 2, 25),
                LocalDate.of(2020, 3, 2),
                5))
                .extracting("code")
                .containsExactly("222222");
    }

    @Test
    void longGapIsAllowedWhenTheRequestedEndCutsTheGapWithinTheMissingLimit() {
        assertThat(availabilityRepository.findAvailableAcrossPeriod(
                AssetMasterType.ETF,
                List.of("222222"),
                LocalDate.of(2020, 2, 19),
                LocalDate.of(2020, 2, 25),
                5))
                .extracting("code")
                .containsExactly("222222");
    }

    @Test
    void staleMetadataFallsBackToCurrentPricesInsteadOfFailingOpen() {
        double fallbackCountBefore = fallbackCount("stale_metadata");
        jdbc.update("""
                DELETE FROM daily_price
                WHERE asset_id = '069500'
                  AND trade_date BETWEEN DATE '2020-02-20' AND DATE '2020-02-27'
                """);

        assertThat(jdbc.queryForObject(
                "SELECT status FROM asset_availability_metadata WHERE singleton", String.class))
                .isEqualTo("STALE");
        assertThat(service.findAssets("SCENARIO_01", new Chapter3AssetQuery("ETF")))
                .extracting(Chapter3AssetResponse::code)
                .containsExactly("000001", "111111");
        assertThat(fallbackCount("stale_metadata")).isEqualTo(fallbackCountBefore + 1);
    }

    @Test
    void missingBoundaryOrdinalFallsBackInsteadOfReturningAnEmptyList() {
        double fallbackCountBefore = fallbackCount("stale_metadata_and_missing_boundary");
        jdbc.update("DELETE FROM trading_calendar_ordinal WHERE trade_date = DATE '2020-02-19'");

        assertThat(service.findAssets("SCENARIO_01", new Chapter3AssetQuery("ETF")))
                .extracting(Chapter3AssetResponse::code)
                .containsExactly("000001", "069500", "111111");
        assertThat(fallbackCount("stale_metadata_and_missing_boundary"))
                .isEqualTo(fallbackCountBefore + 1);
    }

    @Test
    void readyAndStaleRoutesBothRequireAPriceSeedOnOrBeforeTheStart() {
        jdbc.update("""
                INSERT INTO asset_master
                    (asset_id, type, name, symbol, data_start, data_end)
                VALUES
                    ('777777', 'ETF', '시드 없는 종목', '777777',
                     DATE '2020-02-19', DATE '2020-03-23')
                """);
        insertPrices("777777", TRADING_DAYS.subList(3, TRADING_DAYS.size()));

        // 파생 구간에 없는 잘못된 종목도 READY 경로의 seed 방어로 제외해야 한다.
        jdbc.update("""
                UPDATE asset_availability_metadata
                SET status = 'READY', refreshed_at = CURRENT_TIMESTAMP
                WHERE singleton
                """);
        assertThat(availabilityRepository.findAvailableAcrossPeriod(
                AssetMasterType.ETF,
                List.of("777777"),
                LocalDate.of(2020, 2, 19),
                LocalDate.of(2020, 3, 23),
                5)).isEmpty();

        jdbc.update("""
                UPDATE asset_availability_metadata
                SET status = 'STALE', refreshed_at = NULL
                WHERE singleton
                """);
        assertThat(availabilityRepository.findAvailableAcrossPeriod(
                AssetMasterType.ETF,
                List.of("777777"),
                LocalDate.of(2020, 2, 19),
                LocalDate.of(2020, 3, 23),
                5)).isEmpty();
    }

    @Test
    void representativeSeriesTypeIsRejectedByTheAvailabilityRepository() {
        assertThatThrownBy(() -> availabilityRepository.findAvailableAcrossPeriod(
                AssetMasterType.BOND_REP,
                List.of("KTB-TR"),
                LocalDate.of(2020, 2, 19),
                LocalDate.of(2020, 3, 23),
                5))
                .isInstanceOf(InvalidDataAccessApiUsageException.class)
                .hasRootCauseInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("ETF or STOCK");
    }

    private List<LocalDate> withoutRange(int fromInclusive, int toInclusive) {
        List<LocalDate> dates = new ArrayList<>(TRADING_DAYS);
        dates.subList(fromInclusive, toInclusive + 1).clear();
        return dates;
    }

    private void insertPrices(String assetId, List<LocalDate> dates) {
        List<Object[]> rows = dates.stream()
                .map(date -> new Object[]{assetId, date, BigDecimal.valueOf(100)})
                .toList();
        jdbc.batchUpdate(
                "INSERT INTO daily_price (asset_id, trade_date, close_adj) VALUES (?, ?, ?)",
                rows);
    }

    private double fallbackCount(String reason) {
        var counter = meterRegistry.find("classet.asset.availability.fallback")
                .tag("reason", reason)
                .counter();
        return counter == null ? 0 : counter.count();
    }
}
