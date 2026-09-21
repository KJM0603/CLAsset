package com.classet.engine;

import com.classet.engine.api.AssetClass;
import com.classet.engine.api.AssetOutcome;
import com.classet.engine.api.BacktestResult;
import com.classet.engine.api.BacktestRun;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.ComparisonResult;
import com.classet.engine.api.ComparisonType;
import com.classet.engine.api.EngineConfig;
import com.classet.engine.api.Holding;
import com.classet.engine.api.RebalancingPolicy;
import com.classet.engine.core.GridComparator;
import com.classet.engine.support.FixtureCalendar;
import com.classet.engine.support.FixturePrices;
import com.classet.engine.support.FixtureRates;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * T8 + T10: 같은 조건 비교 격자 탐색과 끝 상태 (계산 정책 §6 v1.2).
 *
 * 픽스처 손계산 (사용자 40/30/20/10):
 * - 주식 +100% (MDD -60%, t5~t9) / 채권 +14.5% 단조 상승 / 금 +2.9% (t2 소폭 낙폭) / 현금 0%
 * - 사용자: 수익률 +44.93%, MDD = 0.9353/1.4085 − 1 ≈ −33.60%
 * - SAME_RISK_MAX_RETURN: 주식 45% 이상은 낙폭이 사용자보다 크다(45/55 → −36.1%). 주식 40%에서 채권을
 *   최대로 채운 (40,60,0,0) = 수익률 +48.7%, MDD −33.07%
 * - SAME_RETURN_MIN_RISK: 수익률 ≥ 44.93%는 주식 40%가 필요하고(35/65 → +44.4%), 그중 낙폭 최소도 (40,60,0,0)
 * - NEAREST_BETTER: 사용자 이상 조합 중 L1 거리 최소는 거리 10인 (40,30,25,5)·(40,35,15,10)·(40,35,20,5) 동률
 *   → 사전순 (40,30,25,5). 그 MDD −33.58%는 사용자 −33.60%보다 간신히 작다
 *
 * v1.3: 격자 3종 뒤에 REBALANCING_TOGGLE(같은 배분, 정책만 반대)이 항상 붙는다. 30일 픽스처라 분기 실행일이 없어
 * 토글 결과는 사용자 결과와 같다. 리밸런싱이 실제로 일어나는 케이스는 T15.
 *
 * 승자는 테스트 안의 브루트포스 참조 구현(모든 격자 조합을 spec으로 만들어 engine.run)으로도 재확인한다.
 * 격자 로직({@code f·unit})과 다른 경로(금액 × 정규화 경로)이므로 독립된 검산이다.
 */
class T8GridComparisonTest {

    private static final LocalDate START = LocalDate.of(2020, 6, 1);
    private static final LocalDate END = LocalDate.of(2020, 7, 10);
    private static final double EPS = 1e-12;

    private BacktestEngine engine() {
        FixturePrices prices = new FixturePrices()
                .putCsv("S1", "t8_stock.csv")
                .putCsv("S2", "t8_stock.csv")
                .putCsv("BOND_REP", "t8_bond.csv")
                .putCsv("GOLD_REP", "t8_gold.csv");
        return new BacktestEngine(prices, new FixtureCalendar(), new FixtureRates(0.0),
                EngineConfig.defaults().withMinSpanYears(0));
    }

    private BacktestSpec userSpec() {
        // 주식 400만(ETF 200만 + 단일종목 200만, 같은 시계열) / 채권 300만 / 금 200만 / 현금 100만
        return new BacktestSpec(10_000_000L, START, END,
                List.of(new Holding("S1", 2_000_000L)),
                List.of(new Holding("S2", 2_000_000L)),
                3_000_000L, 2_000_000L, 1_000_000L);
    }

    @Test
    @DisplayName("T8: 격자 조합 수 — 5%p 4자산 1,771개, 주식 0 고정 시 231개")
    void comboCounts() {
        assertEquals(1771, GridComparator.combos(5, true).size());
        assertEquals(231, GridComparator.combos(5, false).size());
    }

    @Test
    @DisplayName("T8: 사용자 결과 — 수익률·MDD·최종 평가금액 손계산 일치")
    void userResultMatchesHandCalc() {
        BacktestRun run = engine().runWithComparisons(userSpec());

        // 최종: 4M×2.0 + 3M×1.145 + 2M×1.029 + 1M = 14,493,000
        assertEquals(0.4493, run.user().returnRate(), 1e-9);
        assertEquals(14_493_000L, run.user().finalValue());

        // 사용자 MDD: peak t5 = .4×2.0+.3×1.025+.2×1.005+.1, trough t9 = .4×0.8+.3×1.045+.2×1.009+.1
        double peak = 0.4 * 2.0 + 0.3 * 1.025 + 0.2 * 1.005 + 0.1;
        double trough = 0.4 * 0.8 + 0.3 * 1.045 + 0.2 * 1.009 + 0.1;
        assertEquals(trough / peak - 1.0, run.user().maxDrawdown(), 1e-9);

        // T10: 끝 비중 — 합 1, 주식 = 0.8/1.4493
        double endSum = run.user().endAssets().values().stream()
                .mapToDouble(AssetOutcome::endRatio).sum();
        assertEquals(1.0, endSum, 1e-12);
        // 비중은 소수 8자리로 확정되고 잔차를 가장 큰 자산군이 흡수하므로
        // 원시값과 최대 1.5e-8까지 벌어질 수 있다 (규칙 B, T12에서 별도 검증)
        assertEquals(0.8 / 1.4493, run.user().endAssets().get(AssetClass.STOCK).endRatio(), 2e-8);

        // 규칙 A: 자산군 평가금 합 = 총 평가금 (반올림 잔차 흡수)
        long assetSum = run.user().endAssets().values().stream()
                .mapToLong(AssetOutcome::endValue).sum();
        assertEquals(run.user().finalValue(), assetSum);
    }

    @Test
    @DisplayName("T8: 승자 3종 — 사용자 기준선 제약 비교 손계산·브루트포스 일치")
    void gridWinners() {
        BacktestEngine engine = engine();
        BacktestSpec user = userSpec();
        BacktestRun run = engine.runWithComparisons(user);
        assertEquals(4, run.comparisons().size(), "40/30/20/10은 격자 3종 모두 개선 여지가 있고 토글 1종은 항상 붙는다");

        ComparisonResult sameRisk = byType(run, ComparisonType.SAME_RISK_MAX_RETURN);
        assertArrayEquals(new int[]{40, 60, 0, 0}, sameRisk.weightsPct());
        assertEquals(0.487, sameRisk.result().returnRate(), 1e-9);

        ComparisonResult sameReturn = byType(run, ComparisonType.SAME_RETURN_MIN_RISK);
        assertArrayEquals(new int[]{40, 60, 0, 0}, sameReturn.weightsPct());

        ComparisonResult nearest = byType(run, ComparisonType.NEAREST_BETTER);
        assertArrayEquals(new int[]{40, 30, 25, 5}, nearest.weightsPct());

        // 토글: 같은 배분, 정책만 반대(없음 → 분기). 30일 픽스처라 분기 실행일이 없어 결과는 사용자와 같다
        ComparisonResult toggle = byType(run, ComparisonType.REBALANCING_TOGGLE);
        assertArrayEquals(new int[]{40, 30, 20, 10}, toggle.weightsPct());
        assertEquals(RebalancingPolicy.QUARTERLY, toggle.spec().rebalancing());
        assertEquals(user.stockTotal(), toggle.spec().stockTotal());
        assertEquals(user.bondAmount(), toggle.spec().bondAmount());
        assertEquals(run.user().finalValue(), toggle.result().finalValue());
        assertEquals(0, toggle.result().rebalancing().count());

        assertWinnersMatchOracle(engine, user, run);
    }

    @Test
    @DisplayName("T8: 승자는 유형별 제약을 만족하고 사용자보다 엄격히 낫다")
    void winnersAreStrictlyBetterThanUser() {
        BacktestRun run = engine().runWithComparisons(userSpec());
        BacktestResult user = run.user();

        for (ComparisonResult c : run.comparisons()) {
            BacktestResult r = c.result();
            switch (c.type()) {
                case SAME_RISK_MAX_RETURN -> {
                    assertTrue(r.maxDrawdown() >= user.maxDrawdown() - 1e-9, "낙폭이 사용자 이하");
                    assertTrue(r.returnRate() > user.returnRate(), "수익률이 사용자보다 높다");
                }
                case SAME_RETURN_MIN_RISK -> {
                    assertTrue(r.returnRate() >= user.returnRate() - 1e-9, "수익률이 사용자 이상");
                    assertTrue(r.maxDrawdown() > user.maxDrawdown(), "낙폭이 사용자보다 작다");
                }
                case NEAREST_BETTER -> {
                    assertTrue(r.maxDrawdown() >= user.maxDrawdown() - 1e-9);
                    assertTrue(r.returnRate() >= user.returnRate() - 1e-9);
                    assertTrue(r.returnRate() > user.returnRate() || r.maxDrawdown() > user.maxDrawdown(),
                            "하나는 엄격히 낫다");
                }
                case REBALANCING_TOGGLE -> assertEquals(userSpec().rebalancing().toggled(), c.spec().rebalancing());
                default -> throw new AssertionError("엔진이 폐기된 유형을 생성했다: " + c.type());
            }
        }
    }

    @Test
    @DisplayName("T8: 주식 0원 사용자 — 격자도 주식 0% 고정 (같은 주식 구성 부재)")
    void zeroStockUserRestrictsGrid() {
        BacktestEngine engine = engine();
        BacktestSpec spec = new BacktestSpec(1_000_000L, START, END,
                List.of(), List.of(), 400_000L, 300_000L, 300_000L);
        BacktestRun run = engine.runWithComparisons(spec);

        // 사용자 40/30/30(채권/금/현금): 수익률 +6.67%, 금 t2 낙폭으로 MDD ≈ −0.13%.
        // 채권 100%는 수익률·낙폭 모두 낫다 → SAME_RISK_MAX_RETURN = (0,100,0,0)
        assertTrue(run.comparisons().size() >= 1);
        for (ComparisonResult c : run.comparisons()) {
            assertEquals(0, c.weightsPct()[0], "주식 비중은 항상 0이어야 한다: " + c.type());
        }
        assertArrayEquals(new int[]{0, 100, 0, 0}, byType(run, ComparisonType.SAME_RISK_MAX_RETURN).weightsPct());

        assertWinnersMatchOracle(engine, spec, run);
    }

    @Test
    @DisplayName("T8: 격자 안에서 이미 효율적인 사용자(주식 100%·채권 100%)는 격자 비교가 생략되고 토글만 남는다")
    void efficientUserGetsOnlyToggle() {
        BacktestEngine engine = engine();

        // 주식 100%: 수익률 최대(+100%)라 더 높은 수익률 조합이 없고, 수익률 ≥ 100%인 조합도 자기 자신뿐
        BacktestSpec allStock = new BacktestSpec(10_000_000L, START, END,
                List.of(new Holding("S1", 5_000_000L)), List.of(new Holding("S2", 5_000_000L)), 0L, 0L, 0L);
        assertOnlyToggle(engine.runWithComparisons(allStock), "주식 100%");

        // 채권 100%: MDD 0이라 낙폭이 더 작을 수 없고, 낙폭 0을 유지하며 수익률이 더 높은 조합도 없다
        BacktestSpec allBond = new BacktestSpec(10_000_000L, START, END,
                List.of(new Holding("S1", 0L)), List.of(), 10_000_000L, 0L, 0L);
        assertOnlyToggle(engine.runWithComparisons(allBond), "채권 100%");
    }

    private static void assertOnlyToggle(BacktestRun run, String label) {
        assertEquals(1, run.comparisons().size(), label + " — 토글 카드만");
        assertEquals(ComparisonType.REBALANCING_TOGGLE, run.comparisons().get(0).type(), label);
    }

    // ---- 브루트포스 참조 구현 ------------------------------------------------------------------

    private record Point(int[] w, double ret, double mdd) {
    }

    /** 격자 3종 승자를 브루트포스와 대조한다. 사용자 정책이 있으면 조합 spec에도 같은 정책을 적용한다. T15에서도 쓴다. */
    static void assertWinnersMatchOracle(BacktestEngine engine, BacktestSpec user, BacktestRun run) {
        List<Point> grid = gridPoints(engine, user);
        Point base = new Point(userWeightsPct(user), run.user().returnRate(), run.user().maxDrawdown());

        for (ComparisonType type : List.of(ComparisonType.SAME_RISK_MAX_RETURN,
                ComparisonType.SAME_RETURN_MIN_RISK, ComparisonType.NEAREST_BETTER)) {
            Optional<int[]> expected = oracle(grid, base, type);
            Optional<int[]> actual = run.comparisons().stream()
                    .filter(c -> c.type() == type).map(ComparisonResult::weightsPct).findFirst();
            assertEquals(expected.isPresent(), actual.isPresent(), type + " 존재 여부");
            expected.ifPresent(e -> assertArrayEquals(e, actual.orElseThrow(), type + " 승자"));
        }
    }

    /** 모든 격자 조합을 spec으로 만들어 실제로 실행한 (수익률, MDD). 주식은 사용자 종목 비율대로 나눈다. */
    private static List<Point> gridPoints(BacktestEngine engine, BacktestSpec user) {
        long userStock = user.stockTotal();
        List<Point> out = new ArrayList<>();
        for (int[] w : GridComparator.combos(5, userStock > 0)) {
            long total = user.totalAmount();
            long stock = total * w[0] / 100;
            List<Holding> etf = new ArrayList<>();
            List<Holding> stocks = new ArrayList<>();
            long assigned = 0;
            List<Holding> all = new ArrayList<>(user.etfHoldings());
            all.addAll(user.stockHoldings());
            for (int i = 0; i < all.size(); i++) {
                Holding h = all.get(i);
                long amount = userStock == 0 ? 0
                        : (i == all.size() - 1 ? stock - assigned : stock * h.amount() / userStock);
                assigned += amount;
                (i < user.etfHoldings().size() ? etf : stocks).add(new Holding(h.assetId(), amount));
            }
            BacktestSpec spec = new BacktestSpec(total, user.requestedStart(), user.requestedEnd(),
                    etf, stocks, total * w[1] / 100, total * w[2] / 100, total * w[3] / 100, user.rebalancing());
            BacktestResult r = engine.run(spec);
            out.add(new Point(w, r.returnRate(), r.maxDrawdown()));
        }
        return out;
    }

    private static Optional<int[]> oracle(List<Point> grid, Point user, ComparisonType type) {
        Point best = null;
        for (Point p : grid) {
            boolean riskOk = p.mdd() >= user.mdd() - EPS;
            boolean returnOk = p.ret() >= user.ret() - EPS;
            boolean returnBetter = p.ret() > user.ret() + EPS;
            boolean riskBetter = p.mdd() > user.mdd() + EPS;
            boolean candidate = switch (type) {
                case SAME_RISK_MAX_RETURN -> riskOk && returnBetter;
                case SAME_RETURN_MIN_RISK -> returnOk && riskBetter;
                case NEAREST_BETTER -> riskOk && returnOk && (returnBetter || riskBetter);
                default -> false;
            };
            if (!candidate) continue;
            if (best == null || metric(p, user, type) > metric(best, user, type) + EPS) {
                best = p;
            } else if (metric(p, user, type) >= metric(best, user, type) - EPS) {
                double dp = l1(p.w(), user.w());
                double db = l1(best.w(), user.w());
                if (dp < db - EPS || (Math.abs(dp - db) <= EPS && Arrays.compare(p.w(), best.w()) < 0)) {
                    best = p;
                }
            }
        }
        return Optional.ofNullable(best).map(Point::w);
    }

    private static double metric(Point p, Point user, ComparisonType type) {
        return switch (type) {
            case SAME_RISK_MAX_RETURN -> p.ret();
            case SAME_RETURN_MIN_RISK -> p.mdd();
            case NEAREST_BETTER -> -l1(p.w(), user.w());
            default -> throw new IllegalArgumentException(type.toString());
        };
    }

    private static double l1(int[] w, int[] userPct) {
        double sum = 0;
        for (int i = 0; i < w.length; i++) sum += Math.abs(w[i] - userPct[i]);
        return sum;
    }

    private static int[] userWeightsPct(BacktestSpec user) {
        long t = user.totalAmount();
        return new int[]{
                (int) Math.round(user.stockTotal() * 100.0 / t),
                (int) Math.round(user.bondAmount() * 100.0 / t),
                (int) Math.round(user.goldAmount() * 100.0 / t),
                (int) Math.round(user.cashAmount() * 100.0 / t)};
    }

    private static ComparisonResult byType(BacktestRun run, ComparisonType type) {
        return run.comparisons().stream().filter(c -> c.type() == type).findFirst().orElseThrow();
    }
}
