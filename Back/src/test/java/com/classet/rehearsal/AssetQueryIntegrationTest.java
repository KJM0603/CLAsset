package com.classet.rehearsal;

import static org.assertj.core.api.Assertions.assertThat;

import com.classet.rehearsal.dto.AssetQueryRequest;
import com.classet.rehearsal.dto.AssetResponse;
import com.classet.rehearsal.service.AssetQueryService;
import java.nio.file.Path;
import java.time.LocalDate;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.MountableFile;

/**
 * 6.1 조회 조건을 실제 스키마(V2 asset_master·trading_calendar)로 확인한다: 휴장일 보정, 실제 시작일 이후
 * 데이터 시작 종목 제외, 실제 시작일 전에 끝난 종목 제외, 대표 시계열 비노출, 이름순·동명 시 코드순.
 */
@ActiveProfiles("prod")
@SpringBootTest
@Testcontainers
@Transactional
class AssetQueryIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:17")
            .withDatabaseName("classet_asset_query_test")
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
    private AssetQueryService service;

    @BeforeEach
    void seedAssetMaster() {
        jdbc.update("INSERT INTO trading_calendar (trade_date) VALUES "
                + "(DATE '2015-03-02'), (DATE '2017-12-29'), (DATE '2018-01-02'), "
                + "(DATE '2018-09-12'), (DATE '2020-01-02')");
        jdbc.update("INSERT INTO asset_master (asset_id, type, name, symbol, data_start, data_end) VALUES "
                + "('102110', 'ETF',   'TIGER 200',      '102110', DATE '2015-01-02', DATE '2026-07-31'), "
                + "('069500', 'ETF',   'KODEX 200',      '069500', DATE '2015-01-02', DATE '2026-07-31'), "
                + "('NEW_DAY', 'ETF',  '첫 거래일 ETF',   '123456', DATE '2015-03-02', DATE '2015-03-02'), "
                + "('305720', 'ETF',   'KODEX 2차전지',   '305720', DATE '2018-09-12', DATE '2026-07-31'), "
                + "('000001', 'ETF',   'KODEX 200',      '000001', DATE '2015-01-02', DATE '2026-07-31'), "
                + "('999990', 'ETF',   '상장폐지 ETF',    '999990', DATE '2015-01-02', DATE '2017-12-29'), "
                + "('005930', 'STOCK', '삼성전자',        '005930', DATE '2015-01-02', DATE '2026-07-31'), "
                + "('BOND_REP', 'BOND_REP', 'KTB 지수', 'KTB-TR',  DATE '2015-01-02', DATE '2026-07-31'), "
                + "('GOLD_REP', 'GOLD_REP', 'KRX 금현물', 'KRX-GOLD-1KG', DATE '2015-01-02', DATE '2026-07-31')");
    }

    @Test
    void 시작일_기준으로_데이터가_있는_같은_유형_종목만_이름순_코드순으로_돌려준다() {
        assertThat(service.findSelectable(new AssetQueryRequest(AssetQueryRequest.Type.ETF, LocalDate.of(2018, 1, 2))))
                .containsExactly(
                        new AssetResponse("000001", "KODEX 200"),
                        new AssetResponse("069500", "KODEX 200"),
                        new AssetResponse("102110", "TIGER 200"));
    }

    @Test
    void 시작일_이후_상장_종목은_그_날짜부터_나타나고_이미_끝난_종목은_그_전까지만_나타난다() {
        assertThat(service.findSelectable(new AssetQueryRequest(AssetQueryRequest.Type.ETF, LocalDate.of(2018, 9, 12))))
                .extracting(AssetResponse::code)
                .contains("305720")
                .doesNotContain("999990");
        assertThat(service.findSelectable(new AssetQueryRequest(AssetQueryRequest.Type.ETF, LocalDate.of(2017, 12, 29))))
                .extracting(AssetResponse::code)
                .contains("999990")
                .doesNotContain("305720");
    }

    @Test
    void 단일종목_조회에는_ETF와_대표_시계열이_섞이지_않는다() {
        assertThat(service.findSelectable(new AssetQueryRequest(AssetQueryRequest.Type.STOCK, LocalDate.of(2020, 1, 2))))
                .containsExactly(new AssetResponse("005930", "삼성전자"));
    }

    @Test
    void 휴장일_요청은_이후_첫_거래일로_보정해_그날_데이터가_시작하는_종목도_포함한다() {
        assertThat(service.findSelectable(
                new AssetQueryRequest(AssetQueryRequest.Type.ETF, LocalDate.of(2015, 3, 1))))
                .extracting(AssetResponse::code)
                .contains("123456");
    }
}
