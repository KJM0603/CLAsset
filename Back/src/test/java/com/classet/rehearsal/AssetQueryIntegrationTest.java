package com.classet.rehearsal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import com.classet.rehearsal.dto.AssetQueryRequest;
import com.classet.rehearsal.dto.AssetResponse;
import com.classet.rehearsal.service.AssetQueryService;
import java.math.BigDecimal;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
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

/** 리허설 종목 조회가 전체 기간의 범위·연속 결측·유형과 규모 우선 정렬, 화면 필터용 분류 전달을 DB에서 지키는지 검증한다. */
@ActiveProfiles("prod")
@SpringBootTest
@Testcontainers
@Transactional
class AssetQueryIntegrationTest {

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
                    ('555555', 'ETF', '시작 보정 경계', '555555', DATE '2020-02-24', DATE '2020-03-23'),
                    ('666666', 'ETF', '종료 보정 경계', '666666', DATE '2020-02-19', DATE '2020-02-28'),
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
        insertPrices("555555", TRADING_DAYS.subList(3, TRADING_DAYS.size()));
        insertPrices("666666", TRADING_DAYS.subList(0, 8));
        insertPrices("005930", TRADING_DAYS);
        insertPrices("BOND_REP", TRADING_DAYS);
        insertPrices("GOLD_REP", TRADING_DAYS);

        // 운영 반입과 동일하게 파생 데이터를 생성해 리허설 조회도 READY 경로로 검증한다.
        jdbc.execute("SELECT refresh_asset_availability_metadata()");
        assertThat(jdbc.queryForObject(
                "SELECT status FROM asset_availability_metadata WHERE singleton",
                String.class)).isEqualTo("READY");
    }

    @Test
    void 프로필이_없는_종목끼리는_전체_기간_규칙을_적용해_이름과_코드순으로_반환한다() {
        clearAssetProfiles();

        assertThat(service.findSelectable(query(
                AssetQueryRequest.Type.ETF,
                LocalDate.of(2020, 2, 19),
                LocalDate.of(2020, 3, 23))))
                .containsExactly(
                        new AssetResponse("000001", "공통 이름", null, null),
                        new AssetResponse("069500", "공통 이름", null, null),
                        new AssetResponse("111111", "허용 결측", null, null));
    }

    /** 목록이 수백 개라 이름순으로는 담으려는 주요 종목에 닿지 못한다. 규모가 큰 것부터 준다. */
    @Test
    void 규모가_큰_종목부터_반환하고_규모를_모르는_종목은_뒤로_보낸다() {
        seedProfiles();

        assertThat(service.findSelectable(query(
                AssetQueryRequest.Type.ETF,
                LocalDate.of(2020, 2, 19),
                LocalDate.of(2020, 3, 23))))
                .extracting(AssetResponse::code)
                .containsExactly("111111", "069500", "000001");
    }

    /** 거르기는 정렬과 달리 순서로 전달할 수 없다. 분류가 항목마다 실려 나가야 한다. */
    @Test
    void 화면_거르기용_분류와_소분류를_항목마다_함께_반환한다() {
        seedProfiles();

        assertThat(service.findSelectable(query(
                AssetQueryRequest.Type.ETF,
                LocalDate.of(2020, 2, 19),
                LocalDate.of(2020, 3, 23))))
                .extracting(
                        AssetResponse::code, AssetResponse::category, AssetResponse::industry)
                .containsExactly(
                        tuple("111111", "국내 업종·테마", null),
                        tuple("069500", "국내 시장지수", null),
                        tuple("000001", null, null));
    }

    /** 프로필 스냅샷은 마이그레이션이 싣고 온다. 재생성이 어긋나면 화면 정렬과 필터가 통째로 빈다. */
    @Test
    void 마이그레이션이_실어_온_프로필_스냅샷을_그대로_쓴다() {
        assertThat(jdbc.queryForObject(
                "SELECT count(*) FROM asset_profile WHERE type = 'ETF'", Integer.class))
                .isGreaterThan(100);
        assertThat(jdbc.queryForObject(
                "SELECT count(*) FROM asset_profile WHERE type = 'STOCK'", Integer.class))
                .isGreaterThan(100);
        assertThat(jdbc.queryForObject(
                "SELECT size_won FROM asset_profile WHERE symbol = '069500'", Long.class))
                .isPositive();
        // 분류 어휘는 type 마다 다르다. 두 축이 섞이지 않았는지 본다.
        assertThat(jdbc.queryForList(
                "SELECT DISTINCT category FROM asset_profile WHERE type = 'ETF'", String.class))
                .containsExactlyInAnyOrder("국내 시장지수", "국내 업종·테마", "해외 주식");
        assertThat(jdbc.queryForList(
                "SELECT DISTINCT category FROM asset_profile WHERE type = 'STOCK'", String.class))
                .contains("금융", "IT", "소재", "산업재")
                .doesNotContain("국내 시장지수");
        // 소분류는 단일종목에만 있다. WICS 를 받아 그대로 싣는다.
        assertThat(jdbc.queryForObject(
                "SELECT industry FROM asset_profile WHERE symbol = '005930'", String.class))
                .isEqualTo("반도체와반도체장비");
        assertThat(jdbc.queryForObject(
                "SELECT count(*) FROM asset_profile WHERE type = 'ETF' AND industry IS NOT NULL",
                Integer.class))
                .isZero();
    }

    @Test
    void 휴장일_시작과_종료는_각각_다음과_이전_거래일로_보정한다() {
        assertThat(service.findSelectable(query(
                AssetQueryRequest.Type.ETF,
                LocalDate.of(2020, 2, 22),
                LocalDate.of(2020, 3, 1))))
                .extracting(AssetResponse::code)
                .contains("555555", "666666");
    }

    @Test
    void 단일종목_조회에는_ETF와_대표_시계열이_섞이지_않는다() {
        assertThat(service.findSelectable(query(
                AssetQueryRequest.Type.STOCK,
                LocalDate.of(2020, 2, 19),
                LocalDate.of(2020, 3, 23))))
                .containsExactly(new AssetResponse("005930", "삼성전자", "IT", "반도체와반도체장비"));
    }

    /** V15 가 실제 시장 프로필을 싣고 온다. 순서를 직접 지정하는 검증은 그 값에서 출발하지 않는다. */
    private void clearAssetProfiles() {
        jdbc.update("DELETE FROM asset_profile");
    }

    /** 규모와 분류를 한 번에 심는다. 000001 은 프로필이 없는 쪽을 맡는다. */
    private void seedProfiles() {
        clearAssetProfiles();
        jdbc.update("""
                INSERT INTO asset_profile
                    (symbol, type, size_won, category, industry, as_of) VALUES
                    ('069500', 'ETF', 1000000000000, '국내 시장지수', NULL, DATE '2026-09-22'),
                    ('111111', 'ETF', 3000000000000, '국내 업종·테마', NULL, DATE '2026-09-22')
                """);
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

    private static AssetQueryRequest query(
            AssetQueryRequest.Type type,
            LocalDate startDate,
            LocalDate endDate
    ) {
        return new AssetQueryRequest(type, startDate, endDate);
    }
}
