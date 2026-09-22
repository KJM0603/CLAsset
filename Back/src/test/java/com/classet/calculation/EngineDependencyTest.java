package com.classet.calculation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.classet.calculation.config.EngineConfiguration;
import com.classet.engine.BacktestEngine;
import com.classet.engine.api.AssetClass;
import com.classet.engine.api.BacktestRun;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.ComparisonType;
import com.classet.engine.api.EngineConfig;
import com.classet.engine.api.EngineException;
import com.classet.engine.api.ErrorCode;
import com.classet.engine.api.Holding;
import com.classet.engine.spi.CashRateProvider;
import com.classet.engine.spi.PriceProvider;
import com.classet.engine.spi.TradingCalendar;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.NavigableMap;
import java.util.TreeMap;
import org.junit.jupiter.api.Test;

/**
 * 복합 빌드로 편입한 backtest-engine이 앱 클래스패스에서 실제로 실행되는지 확인한다.
 * DB·Spring 컨텍스트 없이 메모리 SPI로 엔진을 한 번 돌린다. 계산 규칙 자체의 검증은 엔진 모듈의 T1~T12가 담당한다.
 */
class EngineDependencyTest {

    private static final LocalDate START = LocalDate.of(2020, 1, 2);
    private static final LocalDate END = LocalDate.of(2021, 1, 4);

    @Test
    void 엔진_설정_빈은_계산_정책_기본값을_돌려준다() {
        EngineConfig config = new EngineConfiguration().engineConfig();

        assertThat(config).isEqualTo(EngineConfig.defaults());
        assertThat(config.amountUnit()).isEqualTo(10_000L);
        assertThat(config.bondRepAssetId()).isEqualTo("BOND_REP");
    }

    @Test
    void 메모리_SPI로_엔진을_실행하면_비교_3종을_포함한_결과가_나온다() {
        BacktestEngine engine = BacktestEngine.withDefaults(new FlatPrices(), new WeekdayCalendar(), date -> 0.02);
        BacktestSpec spec = new BacktestSpec(
                1_000_000L, START, END,
                List.of(new Holding("069500", 400_000L)), List.of(),
                300_000L, 200_000L, 100_000L);

        BacktestRun run = engine.runWithComparisons(spec);

        assertThat(run.user().finalValue()).isPositive();
        assertThat(run.user().endAssets().keySet()).containsExactlyInAnyOrder(AssetClass.values());
        long endValueSum = run.user().endAssets().values().stream().mapToLong(a -> a.endValue()).sum();
        assertThat(endValueSum).isEqualTo(run.user().finalValue());
        assertThat(run.user().maxDrawdown()).isNegative();
        // v1.3: 격자 비교는 사용자보다 엄격히 나은 조합이 있을 때만(0~3개), 토글 비교는 항상 1개.
        assertThat(run.comparisons()).hasSizeBetween(1, 4);
        assertThat(run.comparisons()).extracting(c -> c.type())
                .contains(ComparisonType.REBALANCING_TOGGLE)
                .isSubsetOf(ComparisonType.SAME_RISK_MAX_RETURN, ComparisonType.SAME_RETURN_MIN_RISK,
                        ComparisonType.NEAREST_BETTER, ComparisonType.REBALANCING_TOGGLE);
    }

    @Test
    void 정책_위반은_엔진_예외로_전달된다() {
        BacktestEngine engine = BacktestEngine.withDefaults(new FlatPrices(), new WeekdayCalendar(), date -> 0.02);
        BacktestSpec tooShort = new BacktestSpec(
                1_000_000L, START, START.plusMonths(6),
                List.of(), List.of(),
                500_000L, 300_000L, 200_000L);

        assertThatThrownBy(() -> engine.run(tooShort))
                .isInstanceOf(EngineException.class)
                .extracting(e -> ((EngineException) e).code())
                .isEqualTo(ErrorCode.PERIOD_TOO_SHORT);
    }

    /**
     * 모든 자산이 매일 1원씩 오르되 2020년 3월 한 달은 20% 낮은 값으로 내려앉는 시계열.
     * 낙폭이 있어야 MDD 구간과 MDD_DEFENSE 비교가 생긴다. 2019-12-02부터 2021-01-29까지 주중을 덮는다.
     */
    private static final class FlatPrices implements PriceProvider {
        @Override
        public NavigableMap<LocalDate, Double> series(String assetId) {
            NavigableMap<LocalDate, Double> s = new TreeMap<>();
            double v = 10_000.0;
            for (LocalDate d : WeekdayCalendar.weekdays(LocalDate.of(2019, 12, 2), LocalDate.of(2021, 1, 29))) {
                boolean dip = d.getYear() == 2020 && d.getMonthValue() == 3;
                s.put(d, dip ? v * 0.8 : v);
                v++;
            }
            return s;
        }
    }

    /** 주중(월~금)을 거래일로 보는 달력 */
    private static final class WeekdayCalendar implements TradingCalendar {
        static List<LocalDate> weekdays(LocalDate from, LocalDate to) {
            List<LocalDate> out = new ArrayList<>();
            for (LocalDate d = from; !d.isAfter(to); d = d.plusDays(1)) {
                if (d.getDayOfWeek() != DayOfWeek.SATURDAY && d.getDayOfWeek() != DayOfWeek.SUNDAY) {
                    out.add(d);
                }
            }
            return out;
        }

        @Override
        public List<LocalDate> tradingDaysBetween(LocalDate from, LocalDate to) {
            return weekdays(from, to);
        }

        @Override
        public LocalDate nextTradingDayOnOrAfter(LocalDate d) {
            while (d.getDayOfWeek() == DayOfWeek.SATURDAY || d.getDayOfWeek() == DayOfWeek.SUNDAY) d = d.plusDays(1);
            return d;
        }

        @Override
        public LocalDate prevTradingDayOnOrBefore(LocalDate d) {
            while (d.getDayOfWeek() == DayOfWeek.SATURDAY || d.getDayOfWeek() == DayOfWeek.SUNDAY) d = d.minusDays(1);
            return d;
        }
    }
}
