package com.classet.migration;

import static org.assertj.core.api.Assertions.assertThat;

import com.classet.result.dto.CalculationPolicyResponse;
import java.sql.DriverManager;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers
class V16CalculationPolicyMigrationTest {
    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:17");

    @Test
    void preservesUnknownHistoricalPolicyAndPersistsExplicitNewPolicy() throws Exception {
        // Default: this checkout. Optional location/previous version verifies a merged upstream snapshot.
        migrateTo(System.getProperty("classet.test.previousMigration", "14"));
        try (var connection = DriverManager.getConnection(
                postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
             var statement = connection.createStatement()) {
            statement.execute("INSERT INTO users (id,email,nickname,password) VALUES "
                    + "(1,'migration@example.test','migration','test-only')");
            statement.execute("INSERT INTO portfolio (id,total_amount,cash,requested_start_date,"
                    + "requested_end_date,user_id) VALUES "
                    + "(1,100,100,'2020-01-02','2021-01-04',1),"
                    + "(2,100,100,'2020-01-02','2021-01-04',1)");
            statement.execute("INSERT INTO result (portfolio_id,actual_start_date,actual_end_date,"
                    + "final_value,return_rate,max_drawdown) VALUES "
                    + "(1,'2020-01-02','2021-01-04',100,0,0)");

            migrateTo("16");

            try (var rows = statement.executeQuery(
                    "SELECT calculation_policy_id FROM result WHERE portfolio_id=1")) {
                assertThat(rows.next()).isTrue();
                assertThat(rows.getString(1)).isNull();
                assertThat(CalculationPolicyResponse.fromId(rows.getString(1)).status())
                        .isEqualTo("UNKNOWN");
            }
            try (var insert = connection.prepareStatement("INSERT INTO result "
                    + "(portfolio_id,actual_start_date,actual_end_date,final_value,return_rate,"
                    + "max_drawdown,calculation_policy_id) VALUES "
                    + "(2,'2020-01-02','2021-01-04',100,0,0,?)")) {
                insert.setString(1, CalculationPolicyResponse.ENGINE_V1);
                insert.executeUpdate();
            }
            try (var rows = statement.executeQuery(
                    "SELECT calculation_policy_id FROM result WHERE portfolio_id=2")) {
                assertThat(rows.next()).isTrue();
                assertThat(rows.getString(1)).isEqualTo(CalculationPolicyResponse.ENGINE_V1);
                assertThat(CalculationPolicyResponse.fromId(rows.getString(1)).status())
                        .isEqualTo("RECORDED");
            }
        }
    }

    private static void migrateTo(String version) {
        Flyway.configure()
                .dataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword())
                .locations(System.getProperty("classet.test.migrationLocation", "classpath:db/migration"))
                .target(version).load().migrate();
    }
}
