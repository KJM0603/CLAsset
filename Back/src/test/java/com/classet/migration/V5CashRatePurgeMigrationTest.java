package com.classet.migration;

import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.MountableFile;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * V5(cash_rate 컬럼 교체)가 옛 CD91 값을 콜금리로 조용히 넘기지 않는지 검증한다.
 *
 * <p>cash_rate 행에는 출처·버전이 없어 실행 시 구분할 수 없다. 그래서 V5는 data_version 이
 * 콜금리 버전(krx-2026-09-09 이후)임을 증명하지 못하면 cash_rate 를 비우고, 콜금리 이전 데이터셋
 * 표식(data_version)도 지운다. 이 테스트는 V4까지 적용한 DB에 각 상황을 시드한 뒤 V5를 적용해
 * 그 규칙을 확인한다. 케이스마다 별도 스키마를 써서 컨테이너 하나로 돈다.
 */
@Testcontainers
class V5CashRatePurgeMigrationTest {

    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:17")
            .withDatabaseName("classet_migration_test")
            .withUsername("bootstrap_admin")
            .withPassword("ephemeral-admin-password")
            .withEnv("APP_DB_USER", "classet_app")
            .withEnv("APP_DB_PASSWORD", "ephemeral-app-password")
            .withCopyFileToContainer(
                    MountableFile.forHostPath(Path.of("..", "Infra", "db", "init", "01-app-role.sh"), 0744),
                    "/docker-entrypoint-initdb.d/01-app-role.sh");

    @Test
    void purgesCd91RatesAndStaleDatasetMarkerWhenOldVersionIsLoaded() throws SQLException {
        String schema = "purge_cd91";
        migrateTo(schema, "4");
        try (Connection c = connect(); Statement s = c.createStatement()) {
            s.execute(insertDataVersion(schema, "krx-2026-09-07.v1"));
            s.execute("INSERT INTO " + schema + ".cash_rate (rate_date, cd91_rate) VALUES "
                    + "(DATE '2026-07-30', 0.031200), (DATE '2026-07-31', 0.031300)");
        }

        migrateTo(schema, "5");

        assertThat(count(schema + ".cash_rate")).isZero();
        assertThat(count(schema + ".data_version")).isZero();
        assertThat(columnNames(schema, "cash_rate")).containsExactlyInAnyOrder("rate_date", "annual_rate");
    }

    @Test
    void purgesRatesThatHaveNoDatasetVersionAtAll() throws SQLException {
        String schema = "purge_unversioned";
        migrateTo(schema, "4");
        try (Connection c = connect(); Statement s = c.createStatement()) {
            s.execute("INSERT INTO " + schema + ".cash_rate (rate_date, cd91_rate) VALUES (DATE '2026-07-31', 0.031300)");
        }

        migrateTo(schema, "5");

        assertThat(count(schema + ".cash_rate")).isZero();
    }

    @Test
    void keepsRatesWhenCallRateVersionIsAlreadyLoaded() throws SQLException {
        String schema = "keep_call_rate";
        migrateTo(schema, "4");
        try (Connection c = connect(); Statement s = c.createStatement()) {
            s.execute(insertDataVersion(schema, "krx-2026-09-09.v1"));
            s.execute("INSERT INTO " + schema + ".cash_rate (rate_date, cd91_rate) VALUES "
                    + "(DATE '2026-07-30', 0.028100), (DATE '2026-07-31', 0.028150)");
        }

        migrateTo(schema, "5");

        assertThat(count(schema + ".cash_rate")).isEqualTo(2);
        assertThat(count(schema + ".data_version")).isEqualTo(1);
        try (Connection c = connect(); Statement s = c.createStatement();
             ResultSet rs = s.executeQuery(
                     "SELECT annual_rate FROM " + schema + ".cash_rate WHERE rate_date = DATE '2026-07-31'")) {
            assertThat(rs.next()).isTrue();
            assertThat(rs.getBigDecimal(1)).isEqualByComparingTo("0.028150");
        }
    }

    @Test
    void leavesEmptyDatabaseUntouched() throws SQLException {
        // 운영 DB의 실제 상황: 첫 반입 이전이라 비어 있다
        String schema = "empty_prod";
        migrateTo(schema, "5");

        assertThat(count(schema + ".cash_rate")).isZero();
        assertThat(count(schema + ".data_version")).isZero();
        assertThat(columnNames(schema, "cash_rate")).containsExactlyInAnyOrder("rate_date", "annual_rate");
    }

    private static void migrateTo(String schema, String targetVersion) {
        Flyway.configure()
                .dataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword())
                .locations("classpath:db/migration")
                .schemas(schema)
                .defaultSchema(schema)
                .target(targetVersion)
                .load()
                .migrate();
    }

    private static String insertDataVersion(String schema, String financialDataVersion) {
        return "INSERT INTO " + schema + ".data_version "
                + "(id, financial_data_version, universe_version, collect_start, support_end, series_count, price_rows) "
                + "VALUES (1, '" + financialDataVersion + "', 'point-in-time-survivors.v1', "
                + "DATE '2015-01-02', DATE '2026-07-31', 1324, 2858672)";
    }

    private static Connection connect() throws SQLException {
        return DriverManager.getConnection(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
    }

    private static int count(String qualifiedTable) throws SQLException {
        try (Connection c = connect(); Statement s = c.createStatement();
             ResultSet rs = s.executeQuery("SELECT count(*) FROM " + qualifiedTable)) {
            rs.next();
            return rs.getInt(1);
        }
    }

    private static java.util.List<String> columnNames(String schema, String table) throws SQLException {
        var out = new java.util.ArrayList<String>();
        try (Connection c = connect(); Statement s = c.createStatement();
             ResultSet rs = s.executeQuery("SELECT column_name FROM information_schema.columns "
                     + "WHERE table_schema = '" + schema + "' AND table_name = '" + table + "'")) {
            while (rs.next()) {
                out.add(rs.getString(1));
            }
        }
        return out;
    }
}
