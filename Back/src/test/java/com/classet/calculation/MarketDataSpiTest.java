package com.classet.calculation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.classet.calculation.spi.CashRateSnapshot;
import com.classet.calculation.spi.JdbcCashRateSnapshotLoader;
import com.classet.calculation.spi.JdbcPriceProvider;
import com.classet.calculation.spi.JdbcTradingCalendar;
import com.classet.calculation.spi.MarketDataUnavailableException;
import com.classet.engine.api.AssetClass;
import com.classet.engine.api.BacktestRun;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.ComparisonType;
import com.classet.engine.api.EngineException;
import com.classet.engine.api.ErrorCode;
import com.classet.engine.api.Holding;
import java.nio.file.Path;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.NavigableMap;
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
 * DB 기반 SPI 3종(가격·거래일·콜금리)이 V2·V5 스키마를 올바르게 읽고, 그대로 엔진에 물려 실행되는지 확인한다.
 *
 * <p>Testcontainers PostgreSQL 17에 Flyway를 전부 적용한 뒤 작은 시계열을 시드한다. 각 테스트는 트랜잭션 안에서
 * 돌고 롤백되므로 서로 데이터를 공유하지 않는다. 계산 규칙의 정답은 엔진 모듈 테스트가 담당하고, 여기서는
 * 배관(테이블 → SPI → 엔진)과 결측 처리 경계만 본다.
 */
@ActiveProfiles("prod")
@SpringBootTest
@Testcontainers
@Transactional
class MarketDataSpiTest {

    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:17")
            .withDatabaseName("classet_spi_test")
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

    /** 시드 범위. 지원 기간(2015-03-01~) 안이고, 분석 기간 앞뒤로 버퍼가 있다 */
    private static final LocalDate SEED_FROM = LocalDate.of(2019, 12, 2);
    private static final LocalDate SEED_TO = LocalDate.of(2021, 1, 29);
    /** 콜금리 고시가 비어 있는 거래일. 직전 고시금리를 써야 한다 */
    private static final LocalDate RATE_GAP_DAY = LocalDate.of(2020, 6, 3);

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private JdbcPriceProvider prices;

    @Autowired
    private JdbcTradingCalendar calendar;

    @Autowired
    private JdbcCashRateSnapshotLoader cashRates;

    @Autowired
    private BacktestEngineFactory engineFactory;

    private List<LocalDate> weekdays;

    @BeforeEach
    void seedMarketData() {
        weekdays = weekdays(SEED_FROM, SEED_TO);

        jdbc.update("INSERT INTO asset_master (asset_id, type, name, symbol, listed_date, data_start, data_end) VALUES "
                + "('069500', 'ETF', 'KODEX 200', '069500', DATE '2002-10-14', ?, ?), "
                + "('BOND_REP', 'BOND_REP', 'KTB 지수(총수익)', 'KTB-TR', NULL, ?, ?), "
                + "('GOLD_REP', 'GOLD_REP', 'KRX 금현물 1kg', 'KRX-GOLD-1KG', NULL, ?, ?)",
                SEED_FROM, SEED_TO, SEED_FROM, SEED_TO, SEED_FROM, SEED_TO);

        List<Object[]> calendarRows = new ArrayList<>();
        List<Object[]> priceRows = new ArrayList<>();
        List<Object[]> rateRows = new ArrayList<>();
        double v = 10_000.0;
        for (LocalDate d : weekdays) {
            calendarRows.add(new Object[]{d});
            // ETF만 2020년 3월에 20% 내려앉아 MDD 구간이 생긴다. 채권·금은 단조 상승
            boolean dip = d.getYear() == 2020 && d.getMonthValue() == 3;
            priceRows.add(new Object[]{"069500", d, dip ? v * 0.8 : v});
            priceRows.add(new Object[]{"BOND_REP", d, v});
            priceRows.add(new Object[]{"GOLD_REP", d, v});
            if (!d.equals(RATE_GAP_DAY)) {
                rateRows.add(new Object[]{d, 0.02});
            }
            v++;
        }
        jdbc.batchUpdate("INSERT INTO trading_calendar (trade_date) VALUES (?)", calendarRows);
        jdbc.batchUpdate("INSERT INTO daily_price (asset_id, trade_date, close_adj) VALUES (?, ?, ?)", priceRows);
        jdbc.batchUpdate("INSERT INTO cash_rate (rate_date, annual_rate) VALUES (?, ?)", rateRows);
    }

    @Test
    void 가격_시계열은_거래일_오름차순으로_전체를_읽고_없는_자산은_빈_맵이다() {
        NavigableMap<LocalDate, Double> series = prices.series("069500");

        assertThat(series).hasSize(weekdays.size());
        assertThat(series.firstKey()).isEqualTo(SEED_FROM);
        assertThat(series.lastKey()).isEqualTo(SEED_TO);
        assertThat(series.get(SEED_FROM)).isEqualTo(10_000.0);
        assertThat(series.get(LocalDate.of(2020, 3, 2))).isLessThan(series.get(LocalDate.of(2020, 2, 28)));

        assertThat(prices.series("000000")).isEmpty();
    }

    @Test
    void 여러_가격_시계열은_한번에_시작일_직전값과_분석기간만_읽는다() {
        LocalDate start = LocalDate.of(2020, 3, 2);
        LocalDate end = LocalDate.of(2020, 3, 6);

        Map<String, NavigableMap<LocalDate, Double>> bounded = prices.series(
                List.of("069500", "BOND_REP", "000000"), start, end);

        assertThat(bounded).containsOnlyKeys("069500", "BOND_REP", "000000");
        assertThat(bounded.get("069500").firstKey()).isEqualTo(LocalDate.of(2020, 2, 28));
        assertThat(bounded.get("069500").lastKey()).isEqualTo(end);
        assertThat(bounded.get("069500")).hasSize(6);
        assertThat(bounded.get("BOND_REP")).hasSize(6);
        assertThat(bounded.get("000000")).isEmpty();
    }

    @Test
    void 거래일_달력은_양끝을_포함하고_주말을_거래일로_보정하며_범위_밖은_null이다() {
        LocalDate saturday = LocalDate.of(2020, 1, 4);
        LocalDate sunday = LocalDate.of(2020, 1, 5);

        assertThat(calendar.tradingDaysBetween(LocalDate.of(2020, 1, 2), LocalDate.of(2020, 1, 8)))
                .containsExactly(LocalDate.of(2020, 1, 2), LocalDate.of(2020, 1, 3),
                        LocalDate.of(2020, 1, 6), LocalDate.of(2020, 1, 7), LocalDate.of(2020, 1, 8));
        assertThat(calendar.nextTradingDayOnOrAfter(saturday)).isEqualTo(LocalDate.of(2020, 1, 6));
        assertThat(calendar.prevTradingDayOnOrBefore(sunday)).isEqualTo(LocalDate.of(2020, 1, 3));
        assertThat(calendar.nextTradingDayOnOrAfter(LocalDate.of(2020, 1, 6))).isEqualTo(LocalDate.of(2020, 1, 6));

        assertThat(calendar.nextTradingDayOnOrAfter(SEED_TO.plusDays(1))).isNull();
        assertThat(calendar.prevTradingDayOnOrBefore(SEED_FROM.minusDays(1))).isNull();
        assertThat(calendar.tradingDaysBetween(SEED_TO.plusDays(1), SEED_TO.plusDays(30))).isEmpty();
    }

    @Test
    void 콜금리_스냅샷은_고시_없는_날에_직전_고시금리를_쓰고_앞선_고시가_없으면_차단한다() {
        CashRateSnapshot snapshot = cashRates.load();

        assertThat(snapshot.size()).isEqualTo(weekdays.size() - 1);
        assertThat(snapshot.rateOn(LocalDate.of(2020, 6, 2))).isEqualTo(0.02);
        assertThat(snapshot.rateOn(RATE_GAP_DAY)).isEqualTo(0.02);
        assertThat(snapshot.rateOn(LocalDate.of(2020, 6, 6))).isEqualTo(0.02); // 토요일 → 금요일 고시

        // 데이터 부재는 사용자 입력 문제가 아니라 반입·데이터 장애 → 엔진 400 계열이 아닌 어댑터 예외(공통 500)
        assertThatThrownBy(() -> snapshot.rateOn(SEED_FROM.minusDays(1)))
                .isInstanceOf(MarketDataUnavailableException.class)
                .isNotInstanceOf(EngineException.class);
        assertThatThrownBy(() -> snapshot.rateOn(SEED_TO.plusDays(CashRateSnapshot.MAX_STALE_DAYS + 1)))
                .isInstanceOf(MarketDataUnavailableException.class);
    }

    @Test
    void 콜금리_테이블이_비어_있으면_스냅샷은_비어_있고_실행은_데이터_장애로_차단된다() {
        jdbc.update("DELETE FROM cash_rate");

        assertThat(cashRates.load().isEmpty()).isTrue();
        assertThatThrownBy(() -> engineFactory.create().run(spec()))
                .isInstanceOf(MarketDataUnavailableException.class)
                .isNotInstanceOf(EngineException.class);
    }

    @Test
    void DB_시계열로_엔진을_실행하면_비교_3종을_포함한_결과가_나온다() {
        BacktestRun run = engineFactory.create().runWithComparisons(spec());

        assertThat(run.user().actualStart()).isEqualTo(LocalDate.of(2020, 1, 2));
        assertThat(run.user().actualEnd()).isEqualTo(LocalDate.of(2021, 1, 4));
        assertThat(run.user().finalValue()).isPositive();
        assertThat(run.user().maxDrawdown()).isNegative();
        long endValueSum = run.user().endAssets().values().stream().mapToLong(a -> a.endValue()).sum();
        assertThat(endValueSum).isEqualTo(run.user().finalValue());
        assertThat(run.user().endAssets().get(AssetClass.CASH).returnRate()).isPositive();
        // v1.3: 격자 비교는 사용자보다 엄격히 나은 조합이 있을 때만(0~3개), 토글 비교는 항상 1개.
        assertThat(run.comparisons()).hasSizeBetween(1, 4);
        assertThat(run.comparisons()).extracting(c -> c.type())
                .contains(ComparisonType.REBALANCING_TOGGLE)
                .isSubsetOf(ComparisonType.SAME_RISK_MAX_RETURN, ComparisonType.SAME_RETURN_MIN_RISK,
                        ComparisonType.NEAREST_BETTER, ComparisonType.REBALANCING_TOGGLE);
    }

    @Test
    void 분석_시작일_전에_데이터가_없는_종목은_ASSET_DATA_MISSING으로_차단된다() {
        jdbc.update("INSERT INTO asset_master (asset_id, type, name, symbol, data_start, data_end) VALUES "
                + "('NEWCO', 'STOCK', '신규상장', '999999', DATE '2020-06-01', ?)", SEED_TO);
        jdbc.update("INSERT INTO daily_price (asset_id, trade_date, close_adj) VALUES ('NEWCO', DATE '2020-06-01', 100)");

        BacktestSpec spec = new BacktestSpec(
                1_000_000L, LocalDate.of(2020, 1, 2), LocalDate.of(2021, 1, 4),
                List.of(), List.of(new Holding("NEWCO", 400_000L)),
                300_000L, 200_000L, 100_000L);

        assertThatThrownBy(() -> engineFactory.create().run(spec))
                .isInstanceOf(EngineException.class)
                .extracting(e -> ((EngineException) e).code())
                .isEqualTo(ErrorCode.ASSET_DATA_MISSING);
    }

    private static BacktestSpec spec() {
        return new BacktestSpec(
                1_000_000L, LocalDate.of(2020, 1, 2), LocalDate.of(2021, 1, 4),
                List.of(new Holding("069500", 400_000L)), List.of(),
                300_000L, 200_000L, 100_000L);
    }

    private static List<LocalDate> weekdays(LocalDate from, LocalDate to) {
        List<LocalDate> out = new ArrayList<>();
        for (LocalDate d = from; !d.isAfter(to); d = d.plusDays(1)) {
            if (d.getDayOfWeek() != DayOfWeek.SATURDAY && d.getDayOfWeek() != DayOfWeek.SUNDAY) {
                out.add(d);
            }
        }
        return out;
    }
}
