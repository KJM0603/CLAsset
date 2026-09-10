package com.classet.engine.demo;

import com.classet.engine.spi.CashRateProvider;
import com.classet.engine.spi.PriceProvider;
import com.classet.engine.spi.TradingCalendar;

import java.io.IOException;
import java.io.UncheckedIOException;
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

/**
 * 백필 산출물(Back/data-backfill/out) → 엔진 SPI 구현.
 * Spring 어댑터가 JPA로 할 일을 CSV로 대체한 것이며, 조회 규칙은 동일하다.
 */
final class BackfillData implements PriceProvider, TradingCalendar, CashRateProvider {

    record Asset(String assetId, String type, String name, String symbol,
                 String listedDate, String description, String dataStart, String dataEnd) {
    }

    private final Map<String, NavigableMap<LocalDate, Double>> prices = new HashMap<>();
    private final TreeSet<LocalDate> calendar = new TreeSet<>();
    private final NavigableMap<LocalDate, Double> cashRates = new TreeMap<>();
    private final List<Asset> assets = new ArrayList<>();
    private final Path dir;

    BackfillData(Path outDir) {
        this.dir = outDir;
        for (String line : dataLines(outDir.resolve("trading_calendar.csv"))) {
            calendar.add(LocalDate.parse(line.trim()));
        }
        // 전 시리즈가 같은 거래일 축을 쓰므로 LocalDate를 공유(intern)해 수백만 행에서도 메모리를 아낀다
        Map<String, LocalDate> dateCache = new HashMap<>(4096);
        for (String line : dataLines(outDir.resolve("daily_price.csv"))) {
            int c1 = line.indexOf(',');
            int c2 = line.indexOf(',', c1 + 1);
            if (c1 < 0 || c2 < 0) continue;
            String assetId = line.substring(0, c1);
            LocalDate date = dateCache.computeIfAbsent(line.substring(c1 + 1, c2), LocalDate::parse);
            prices.computeIfAbsent(assetId, k -> new TreeMap<>())
                    .put(date, Double.parseDouble(line.substring(c2 + 1)));
        }
        for (String line : dataLines(outDir.resolve("asset_master.csv"))) {
            List<String> c = splitCsv(line);
            if (c.size() < 8) continue;
            assets.add(new Asset(c.get(0), c.get(1), c.get(2), c.get(3), c.get(4), c.get(5), c.get(6), c.get(7)));
        }
        Path rates = outDir.resolve("cash_rate.csv");
        if (Files.exists(rates)) {
            for (String line : dataLines(rates)) {
                String[] c = line.split(",");
                if (c.length < 2) continue;
                cashRates.put(LocalDate.parse(c[0]), Double.parseDouble(c[1]));
            }
        }
    }

    Path dir() {
        return dir;
    }

    int priceRows() {
        return prices.values().stream().mapToInt(Map::size).sum();
    }

    int cashRateRows() {
        return cashRates.size();
    }

    LocalDate calendarStart() {
        return calendar.first();
    }

    LocalDate calendarEnd() {
        return calendar.last();
    }

    /**
     * API v4 6.1: 요청 시작일에 투자 가능한(데이터가 존재하는) 종목만, 이름순.
     * query가 있으면 종목명·코드 부분 일치로 좁힌다 (유니버스가 커진 뒤 목록 전송량을 줄이기 위함).
     */
    List<Asset> selectableAssets(String type, LocalDate startDate, String query, int limit) {
        String q = query == null ? "" : query.trim().toLowerCase();
        List<Asset> out = new ArrayList<>();
        for (Asset a : assets) {
            if (!a.type().equals(type)) continue;
            if (a.dataStart().isEmpty() || a.dataEnd().isEmpty()) continue;
            if (LocalDate.parse(a.dataStart()).isAfter(startDate)) continue;
            if (!q.isEmpty() && !a.name().toLowerCase().contains(q) && !a.assetId().contains(q)) continue;
            out.add(a);
        }
        out.sort((x, y) -> x.name().compareTo(y.name()));
        return limit > 0 && out.size() > limit ? out.subList(0, limit) : out;
    }

    /** 필터 조건을 만족하는 전체 개수 (목록을 잘라 보낼 때 총계 표시용) */
    int selectableCount(String type, LocalDate startDate) {
        int n = 0;
        for (Asset a : assets) {
            if (!a.type().equals(type)) continue;
            if (a.dataStart().isEmpty() || a.dataEnd().isEmpty()) continue;
            if (LocalDate.parse(a.dataStart()).isAfter(startDate)) continue;
            n++;
        }
        return n;
    }

    String nameOf(String code) {
        for (Asset a : assets) {
            if (a.assetId().equals(code)) return a.name();
        }
        return code;
    }

    // ── SPI ──────────────────────────────────────────────
    @Override
    public NavigableMap<LocalDate, Double> series(String assetId) {
        return prices.getOrDefault(assetId, Collections.emptyNavigableMap());
    }

    @Override
    public List<LocalDate> tradingDaysBetween(LocalDate from, LocalDate to) {
        return new ArrayList<>(calendar.subSet(from, true, to, true));
    }

    @Override
    public LocalDate nextTradingDayOnOrAfter(LocalDate d) {
        return calendar.ceiling(d);
    }

    @Override
    public LocalDate prevTradingDayOnOrBefore(LocalDate d) {
        return calendar.floor(d);
    }

    @Override
    public double rateOn(LocalDate date) {
        Map.Entry<LocalDate, Double> e = cashRates.floorEntry(date);
        return e == null ? 0.0 : e.getValue();
    }

    /** 따옴표로 감싼 필드(설명에 쉼표 포함)를 처리하는 최소 CSV 분해 */
    private static List<String> splitCsv(String line) {
        List<String> out = new ArrayList<>(8);
        StringBuilder cur = new StringBuilder();
        boolean quoted = false;
        for (int i = 0; i < line.length(); i++) {
            char ch = line.charAt(i);
            if (quoted) {
                if (ch == '"') {
                    if (i + 1 < line.length() && line.charAt(i + 1) == '"') {
                        cur.append('"');
                        i++;
                    } else {
                        quoted = false;
                    }
                } else {
                    cur.append(ch);
                }
            } else if (ch == '"') {
                quoted = true;
            } else if (ch == ',') {
                out.add(cur.toString());
                cur.setLength(0);
            } else {
                cur.append(ch);
            }
        }
        out.add(cur.toString());
        return out;
    }

    private static List<String> dataLines(Path file) {
        try {
            List<String> lines = Files.readAllLines(file, StandardCharsets.UTF_8);
            List<String> out = new ArrayList<>(Math.max(0, lines.size() - 1));
            for (int i = 1; i < lines.size(); i++) {
                String line = lines.get(i).trim();
                if (!line.isEmpty()) out.add(line);
            }
            return out;
        } catch (IOException e) {
            throw new UncheckedIOException("백필 산출물을 읽지 못했습니다: " + file, e);
        }
    }
}
