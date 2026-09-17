package com.classet.marketdata;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;

/** 반입·검증 스크립트의 실패 게이트와 refresh 실행 순서를 고정한다. */
class DataBackfillSqlContractTest {

    @Test
    void verificationStopsOnTheFirstErrorAndRejectsEmptyCalendar() throws IOException {
        String sql = read("verify-prices.sql");

        assertThat(sql.stripLeading()).startsWith("\\set ON_ERROR_STOP on");
        assertThat(sql).contains("calendar_count = 0", "IS DISTINCT FROM", "asset missing streak mismatch");
    }

    @Test
    void loadingRequiresV11AndAnalyzesBaseTablesBeforeRefresh() throws IOException {
        String sql = read("load-prices.sql");
        int analyzeAsset = sql.indexOf("ANALYZE asset_master;");
        int analyzePrice = sql.indexOf("ANALYZE daily_price;");
        int analyzeCalendar = sql.indexOf("ANALYZE trading_calendar;");
        int refresh = sql.indexOf("SELECT refresh_asset_availability_metadata();");

        assertThat(sql).contains("version = '11'", "requires successful Flyway V11 or later");
        assertThat(analyzeAsset).isBetween(0, refresh - 1);
        assertThat(analyzePrice).isBetween(0, refresh - 1);
        assertThat(analyzeCalendar).isBetween(0, refresh - 1);
        assertThat(sql.indexOf("VACUUM (ANALYZE) daily_price;"))
                .isGreaterThan(sql.indexOf("COMMIT;"));
    }

    private static String read(String fileName) throws IOException {
        return Files.readString(Path.of("data-backfill", "load", fileName));
    }
}
