package com.classet.engine;

import com.classet.engine.api.AssetOutcome;
import com.classet.engine.api.BacktestRun;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.ComparisonResult;
import com.classet.engine.api.Holding;
import com.classet.engine.api.IntervalReport;
import com.classet.engine.api.IssueRef;
import com.classet.engine.core.IssueMatcher;
import com.classet.engine.spi.CashRateProvider;
import com.classet.engine.spi.PriceProvider;
import com.classet.engine.spi.TradingCalendar;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.NavigableMap;
import java.util.TreeMap;
import java.util.TreeSet;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 백필 산출물(Back/data-backfill/out)을 SPI에 직접 물려 실데이터로 엔진을 돌리는 통합 스모크.
 * 데이터 계약(계산 정책 §8) ↔ 엔진 SPI의 배관 검증이 목적이다.
 *
 * - 백필 산출물이 없으면 스킵한다 (CI에서는 out/이 gitignore라 자동 스킵)
 * - GOLD_REP이 아직 비어 있으면(금 CSV 미투입) 임시 플랫 시계열로 대체하고 금 배분 0으로 돌린다
 * - cash_rate.csv가 없으면 금리 0으로 돌린다 (ECOS 키 투입 전 임시 — 정책은 콜금리 1일물, API v6 10.2)
 */
class RealDataIntegrationSmokeTest {

    private static final Path OUT = Path.of("..", "data-backfill", "out");

    @Test
    @DisplayName("실데이터 배관: 백필 CSV → SPI → 엔진 실행 + 격자 비교")
    void runsOnRealBackfillData() throws IOException {
        Assumptions.assumeTrue(Files.exists(OUT.resolve("daily_price.csv")),
                "백필 산출물이 없어 스킵: " + OUT.toAbsolutePath());

        // ── CSV 로드 ──────────────────────────────────────────
        TreeSet<LocalDate> calendarDays = new TreeSet<>();
        for (String line : readDataLines(OUT.resolve("trading_calendar.csv"))) {
            calendarDays.add(LocalDate.parse(line.trim()));
        }
        Map<String, NavigableMap<LocalDate, Double>> priceMap = new HashMap<>();
        for (String line : readDataLines(OUT.resolve("daily_price.csv"))) {
            String[] c = line.split(",");
            priceMap.computeIfAbsent(c[0], k -> new TreeMap<>())
                    .put(LocalDate.parse(c[1]), Double.parseDouble(c[2]));
        }

        boolean goldPlaceholder = priceMap.getOrDefault("GOLD_REP", new TreeMap<>()).isEmpty();
        if (goldPlaceholder) {
            NavigableMap<LocalDate, Double> flat = new TreeMap<>();
            for (LocalDate d : calendarDays) flat.put(d, 1.0);
            priceMap.put("GOLD_REP", flat);
            System.out.println("[통합스모크] GOLD_REP 없음 → 임시 플랫 시계열 사용 (금 CSV 투입 전)");
        }

        Map<LocalDate, Double> cdRates = new HashMap<>();
        if (Files.exists(OUT.resolve("cash_rate.csv"))) {
            for (String line : readDataLines(OUT.resolve("cash_rate.csv"))) {
                String[] c = line.split(",");
                cdRates.put(LocalDate.parse(c[0]), Double.parseDouble(c[1]));
            }
        } else {
            System.out.println("[통합스모크] cash_rate.csv 없음 → 금리 0 임시 적용 (ECOS 키 투입 전)");
        }

        // ── SPI 구현 (Spring 어댑터가 할 일을 인라인으로) ─────────
        PriceProvider prices = id -> priceMap.getOrDefault(id, Collections.emptyNavigableMap());
        TradingCalendar calendar = new TradingCalendar() {
            @Override
            public List<LocalDate> tradingDaysBetween(LocalDate from, LocalDate to) {
                return new ArrayList<>(calendarDays.subSet(from, true, to, true));
            }

            @Override
            public LocalDate nextTradingDayOnOrAfter(LocalDate d) {
                return calendarDays.ceiling(d);
            }

            @Override
            public LocalDate prevTradingDayOnOrBefore(LocalDate d) {
                return calendarDays.floor(d);
            }
        };
        CashRateProvider rates = d -> {
            Double r = cdRates.get(d);
            if (r != null) return r;
            // 직전 고시금리 (간단 조회 — 어댑터에서는 SQL로)
            for (LocalDate cur = d; cur.isAfter(d.minusDays(14)); cur = cur.minusDays(1)) {
                Double v = cdRates.get(cur);
                if (v != null) return v;
            }
            return 0.0;
        };

        BacktestEngine engine = BacktestEngine.withDefaults(prices, calendar, rates);

        // ── 실데이터 리허설 한 판: 2016-01-04 ~ 2020-12-30 ──────
        BacktestSpec spec = new BacktestSpec(
                10_000_000L,
                LocalDate.of(2016, 1, 4), LocalDate.of(2020, 12, 30),
                List.of(new Holding("069500", 2_000_000L)),   // KODEX 200
                List.of(new Holding("005930", 2_000_000L)),   // 삼성전자
                3_000_000L,                                    // 채권 = KTB 지수(총수익)
                0L,                                            // 금 0원 (플레이스홀더 오염 방지)
                3_000_000L);

        long t0 = System.nanoTime();
        BacktestRun run = engine.runWithComparisons(spec);
        long ms = (System.nanoTime() - t0) / 1_000_000;

        var user = run.user();
        System.out.printf("[통합스모크] %s~%s (%d거래일) %dms%n",
                user.actualStart(), user.actualEnd(), user.dates().size(), ms);
        System.out.printf("[통합스모크] 최종 %,d원, 수익률 %+.2f%%, MDD %.2f%%%n",
                user.finalValue(), user.returnRate() * 100, user.maxDrawdown() * 100);
        for (IntervalReport iv : user.intervals()) {
            System.out.printf("[통합스모크] 구간 %s %s~%s (%+.2f%%)%n",
                    iv.types(), iv.start(), iv.end(), iv.returnRate() * 100);
        }
        for (ComparisonResult c : run.comparisons()) {
            System.out.printf("[통합스모크] 비교 %s %s → %+.2f%% / MDD %.2f%%%n",
                    c.type(), java.util.Arrays.toString(c.weightsPct()),
                    c.result().returnRate() * 100, c.result().maxDrawdown() * 100);
        }

        // ── 배관 검증 어서션 ──────────────────────────────────
        assertEquals(LocalDate.of(2016, 1, 4), user.actualStart());
        assertTrue(user.dates().size() > 1_000, "5년치 거래일이 로드돼야 함");
        assertTrue(user.finalValue() > 0);
        assertTrue(Double.isFinite(user.returnRate()));
        assertTrue(user.maxDrawdown() <= 0);
        assertTrue(!user.intervals().isEmpty() && user.intervals().size() <= 3);
        assertEquals(4, run.comparisons().size(), "격자 3종(개선 여지 있음) + 토글 1종");
        double endSum = user.endAssets().values().stream().mapToDouble(AssetOutcome::endRatio).sum();
        assertEquals(1.0, endSum, 1e-9);
        long assetSum = user.endAssets().values().stream().mapToLong(AssetOutcome::endValue).sum();
        assertEquals(user.finalValue(), assetSum, "자산군 평가금 합 = 총 평가금 (규칙 A)");
        assertTrue(ms < 3_000, "실데이터 5년 + 격자: " + ms + "ms");

        // ── 변동 구간 → 경제 이슈 연결 (모의 이슈, v3.2 5.5 흐름) ──
        // 실데이터 구간(코로나)에 실제 사건 날짜로 만든 모의 이슈를 매칭한다.
        // 데이터 담당의 GDELT 산출물이 오면 이 목록만 DB 조회로 바뀐다.
        IntervalReport covid = user.intervals().get(0);
        assertEquals(LocalDate.of(2020, 1, 20), covid.start(), "코로나 구간 시작 (실데이터 고정)");
        assertEquals(LocalDate.of(2020, 4, 17), covid.end(), "코로나 구간 끝 (실데이터 고정)");

        List<IssueRef> published = List.of(
                new IssueRef(1, LocalDate.of(2020, 1, 20), LocalDate.of(2020, 1, 20), 0.90), // 국내 첫 확진 (구간 첫날 — 경계 겹침)
                new IssueRef(2, LocalDate.of(2020, 3, 11), LocalDate.of(2020, 3, 11), 0.95), // WHO 팬데믹 선언
                new IssueRef(3, LocalDate.of(2020, 3, 15), LocalDate.of(2020, 3, 23), 0.85), // 연준 제로금리·QE (9일 — 겹침 일수 1위)
                new IssueRef(4, LocalDate.of(2020, 3, 16), LocalDate.of(2020, 3, 16), 0.80), // 한은 빅컷 (4순위 → 최대 3개에서 탈락)
                new IssueRef(5, LocalDate.of(2020, 1, 15), LocalDate.of(2020, 1, 15), 0.99), // 미중 1단계 합의 — 구간 이전 ✗
                new IssueRef(6, LocalDate.of(2020, 4, 20), LocalDate.of(2020, 4, 20), 0.99)  // WTI 마이너스 유가 — 구간 이후 ✗
        );
        List<IssueRef> matched = IssueMatcher.match(covid.start(), covid.end(), published, IssueMatcher.DEFAULT_LIMIT);

        System.out.printf("[통합스모크] 구간 %s~%s 매칭 이슈: %s%n", covid.start(), covid.end(),
                matched.stream().map(IssueRef::issueId).toList());
        assertEquals(List.of(3L, 2L, 1L), matched.stream().map(IssueRef::issueId).toList(),
                "결정적 순서: 겹침 일수(연준 9일) → 점수(WHO .95 > 첫확진 .90), 한은 빅컷은 4순위 탈락, 기간 밖 2건 제외");
    }

    private static List<String> readDataLines(Path file) throws IOException {
        List<String> lines = Files.readAllLines(file, StandardCharsets.UTF_8);
        List<String> out = new ArrayList<>(lines.size());
        for (int i = 1; i < lines.size(); i++) { // 헤더(BOM 포함 가능) 스킵
            String line = lines.get(i).trim();
            if (!line.isEmpty()) out.add(line);
        }
        return out;
    }
}
