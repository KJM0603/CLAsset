package com.classet.migration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/** 기존 가격 데이터가 들어 있는 V10 DB를 V11로 올릴 때 가용성 메타데이터가 백필되는지 검증한다. */
@Testcontainers
class V11AssetAvailabilityMigrationTest {

    private static final String SCHEMA = "asset_availability_v11";

    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:17")
            .withDatabaseName("classet_asset_availability_migration_test")
            .withUsername("bootstrap_admin")
            .withPassword("ephemeral-admin-password");

    @Test
    void keepsExistingDataStaleUntilExplicitRefreshBuildsAvailabilityMetadata() throws SQLException {
        migrateTo("10");
        seedExistingPriceData();

        migrateTo("11");

        assertThat(count(SCHEMA + ".trading_calendar_ordinal")).isZero();
        assertThat(metadataStatus()).isEqualTo("STALE");

        execute("SELECT " + SCHEMA + ".refresh_asset_availability_metadata()");

        assertThat(metadataStatus()).isEqualTo("READY");
        assertThat(queryInts("SELECT trade_seq FROM " + SCHEMA
                + ".trading_calendar_ordinal ORDER BY trade_date"))
                .containsExactly(1, 2, 3, 4, 5, 6, 7, 8);
        assertThat(queryRows("SELECT asset_id, start_trade_seq, end_trade_seq, missing_trading_days FROM "
                + SCHEMA + ".asset_missing_streak ORDER BY asset_id, start_trade_seq"))
                .containsExactly(
                        List.of("ETF_5", 3, 7, 5),
                        List.of("STOCK_6", 2, 7, 6));
        assertThatThrownBy(() -> execute("DELETE FROM " + SCHEMA
                + ".trading_calendar WHERE trade_date = DATE '2026-01-05'"))
                .isInstanceOf(SQLException.class);
        assertThat(metadataStatus()).isEqualTo("READY");

        execute("INSERT INTO " + SCHEMA + ".daily_price "
                + "(asset_id, trade_date, close_adj) VALUES ('STOCK_6', DATE '2026-01-08', 100)");
        assertThat(metadataStatus()).isEqualTo("STALE");

        execute("SELECT " + SCHEMA + ".refresh_asset_availability_metadata()");
        assertThat(metadataStatus()).isEqualTo("READY");

        assertThat(queryRows("SELECT asset_id, start_trade_seq, end_trade_seq, missing_trading_days FROM "
                + SCHEMA + ".asset_missing_streak WHERE asset_id = 'STOCK_6' ORDER BY start_trade_seq"))
                .containsExactly(
                        List.of("STOCK_6", 2, 4, 3),
                        List.of("STOCK_6", 6, 7, 2));

        execute("UPDATE " + SCHEMA + ".asset_master SET data_start = DATE '2026-01-05' "
                + "WHERE asset_id = 'ETF_5'");
        assertThat(metadataStatus()).isEqualTo("STALE");

        assertThatThrownBy(() -> execute(
                "SELECT " + SCHEMA + ".refresh_asset_availability_metadata()"))
                .isInstanceOf(SQLException.class)
                .hasMessageContaining("asset_master data range mismatch for 1 ETF/STOCK assets");
        assertThat(metadataStatus()).isEqualTo("STALE");
    }

    private static void migrateTo(String targetVersion) {
        Flyway.configure()
                .dataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword())
                .locations("classpath:db/migration")
                .schemas(SCHEMA)
                .defaultSchema(SCHEMA)
                .target(targetVersion)
                .load()
                .migrate();
    }

    private static void seedExistingPriceData() throws SQLException {
        try (Connection connection = connect(); Statement statement = connection.createStatement()) {
            statement.execute("INSERT INTO " + SCHEMA + ".trading_calendar (trade_date) VALUES "
                    + "(DATE '2026-01-02'), (DATE '2026-01-05'), (DATE '2026-01-06'), (DATE '2026-01-07'), "
                    + "(DATE '2026-01-08'), (DATE '2026-01-09'), (DATE '2026-01-12'), (DATE '2026-01-13')");
            statement.execute("INSERT INTO " + SCHEMA
                    + ".asset_master (asset_id, type, name, symbol, data_start, data_end) VALUES "
                    + "('ETF_5', 'ETF', '5일 결측 ETF', '111111', DATE '2026-01-02', DATE '2026-01-13'), "
                    + "('STOCK_6', 'STOCK', '6일 결측 종목', '222222', DATE '2026-01-02', DATE '2026-01-13'), "
                    + "('BOND_REP', 'BOND_REP', '채권 대표', 'KTB-TR', DATE '2026-01-02', DATE '2026-01-13')");
            statement.execute("INSERT INTO " + SCHEMA + ".daily_price (asset_id, trade_date, close_adj) VALUES "
                    + "('ETF_5', DATE '2026-01-02', 100), ('ETF_5', DATE '2026-01-05', 100), "
                    + "('ETF_5', DATE '2026-01-13', 100), "
                    + "('STOCK_6', DATE '2026-01-02', 100), ('STOCK_6', DATE '2026-01-13', 100)");
        }
    }

    private static Connection connect() throws SQLException {
        return DriverManager.getConnection(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
    }

    private static void execute(String sql) throws SQLException {
        try (Connection connection = connect(); Statement statement = connection.createStatement()) {
            statement.execute(sql);
        }
    }

    private static int count(String qualifiedTable) throws SQLException {
        try (Connection connection = connect(); Statement statement = connection.createStatement();
             ResultSet resultSet = statement.executeQuery("SELECT count(*) FROM " + qualifiedTable)) {
            resultSet.next();
            return resultSet.getInt(1);
        }
    }

    private static String metadataStatus() throws SQLException {
        try (Connection connection = connect(); Statement statement = connection.createStatement();
             ResultSet resultSet = statement.executeQuery(
                     "SELECT status FROM " + SCHEMA + ".asset_availability_metadata WHERE singleton")) {
            resultSet.next();
            return resultSet.getString(1);
        }
    }

    private static List<Integer> queryInts(String sql) throws SQLException {
        List<Integer> rows = new ArrayList<>();
        try (Connection connection = connect(); Statement statement = connection.createStatement();
             ResultSet resultSet = statement.executeQuery(sql)) {
            while (resultSet.next()) {
                rows.add(resultSet.getInt(1));
            }
        }
        return rows;
    }

    private static List<List<Object>> queryRows(String sql) throws SQLException {
        List<List<Object>> rows = new ArrayList<>();
        try (Connection connection = connect(); Statement statement = connection.createStatement();
             ResultSet resultSet = statement.executeQuery(sql)) {
            while (resultSet.next()) {
                rows.add(List.of(
                        resultSet.getString(1),
                        resultSet.getInt(2),
                        resultSet.getInt(3),
                        resultSet.getInt(4)));
            }
        }
        return rows;
    }
}
