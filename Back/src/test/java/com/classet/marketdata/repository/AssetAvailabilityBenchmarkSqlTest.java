package com.classet.marketdata.repository;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/** 서버 벤치마크가 실제 무필터 종목 목록 SQL에서 이탈하지 않게 고정한다. */
class AssetAvailabilityBenchmarkSqlTest {

    private static final Pattern PREPARED_QUERY = Pattern.compile(
            "PREPARE\\s+available_assets\\s*\\(VARCHAR, DATE, DATE, INTEGER\\)\\s+AS\\s+"
                    + "(.*?)\\s*;\\s*\\\\echo",
            Pattern.DOTALL);
    private static final Pattern ROUTE_QUERY = Pattern.compile(
            "PREPARE\\s+availability_route\\s*\\(DATE, DATE\\)\\s+AS\\s+"
                    + "(.*?)\\s*;\\s*PREPARE\\s+available_assets",
            Pattern.DOTALL);

    @Test
    void benchmarkUsesTheProductionUnfilteredQuery() throws IOException {
        String benchmark = Files.readString(Path.of(
                "data-backfill", "load", "benchmark-asset-availability.sql"));
        var matcher = PREPARED_QUERY.matcher(benchmark);

        assertThat(matcher.find()).isTrue();
        String benchmarkQuery = normalize(matcher.group(1));
        String productionQuery = normalize(AssetAvailabilityRepository.AVAILABLE_ASSETS_SQL
                .formatted("", "NULL::VARCHAR[]")
                .replace(":type", "$1")
                .replace(":actualStart", "$2")
                .replace(":actualEnd", "$3")
                .replace(":ffillLimitDays", "$4"));

        assertThat(benchmarkQuery).isEqualTo(productionQuery);
    }

    @Test
    void benchmarkUsesTheProductionRouteObservationQuery() throws IOException {
        String benchmark = Files.readString(Path.of(
                "data-backfill", "load", "benchmark-asset-availability.sql"));
        var matcher = ROUTE_QUERY.matcher(benchmark);

        assertThat(matcher.find()).isTrue();
        String benchmarkQuery = normalize(matcher.group(1));
        String productionQuery = normalize(AssetAvailabilityRepository.ROUTE_SQL
                .replace(":actualStart", "$1")
                .replace(":actualEnd", "$2"));

        assertThat(benchmarkQuery).isEqualTo(productionQuery);
    }

    private static String normalize(String sql) {
        return sql.replaceAll("\\s+", " ").trim();
    }
}
