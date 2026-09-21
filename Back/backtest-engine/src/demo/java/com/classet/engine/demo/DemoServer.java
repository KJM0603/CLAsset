package com.classet.engine.demo;

import com.classet.engine.BacktestEngine;
import com.classet.engine.api.AssetClass;
import com.classet.engine.api.AssetOutcome;
import com.classet.engine.api.BacktestResult;
import com.classet.engine.api.BacktestRun;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.ComparisonResult;
import com.classet.engine.api.EngineConfig;
import com.classet.engine.api.EngineException;
import com.classet.engine.api.Holding;
import com.classet.engine.api.IntervalReport;
import com.classet.engine.api.IssueRef;
import com.classet.engine.api.RebalancingPolicy;
import com.classet.engine.api.AssetContribution;
import com.classet.engine.core.IssueMatcher;
import com.classet.engine.core.Rounding;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.io.InputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

/**
 * 엔진 수동 확인용 로컬 데모 서버 (JDK 내장 HttpServer, 의존성 0).
 *
 * <p>API v4 계약을 그대로 흉내 낸다 — 종목 조회(6.1) → 백테스트(6.2) → 그래프(7.4) → 비교(7.2).
 * DB 대신 메모리 맵에 실행 결과를 보관하며, 이 클래스가 곧 Spring 어댑터의 레퍼런스다.
 * 인증(JWT)은 데모 범위 밖이라 생략한다.
 */
public final class DemoServer {

    private static final AtomicLong ID_SEQ = new AtomicLong(1);

    private record StoredRun(long portfolioId, long resultId, BacktestSpec spec, BacktestResult result,
                             List<ComparisonResult> comparisons, Long parentId, String comparisonType) {
    }

    private final BackfillData data;
    private final BacktestEngine engine;
    private final Map<Long, StoredRun> runs = new ConcurrentHashMap<>();

    private DemoServer(BackfillData data) {
        this.data = data;
        this.engine = BacktestEngine.withDefaults(data, data, data);
    }

    public static void main(String[] args) throws IOException {
        int port = Integer.parseInt(System.getProperty("demo.port", "8899"));
        Path outDir = resolveDataDir(args);
        System.out.println("[demo] 백필 산출물: " + outDir.toAbsolutePath());

        BackfillData data = new BackfillData(outDir);
        System.out.printf("[demo] 로드 완료 — 가격 %,d행, 거래일 %s~%s, 콜금리 %,d행%n",
                data.priceRows(), data.calendarStart(), data.calendarEnd(), data.cashRateRows());

        DemoServer app = new DemoServer(data);
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 0);
        server.createContext("/", safe(app::routeStatic));
        server.createContext("/api/rehearsal/asset", safe(app::routeAssets));
        server.createContext("/api/rehearsal/backtest", safe(app::routeBacktest));
        server.createContext("/api/result/graph", safe(app::routeGraph));
        server.createContext("/api/result/comparison", safe(app::routeComparison));
        server.createContext("/api/meta", safe(app::routeMeta));
        server.setExecutor(null);
        server.start();
        System.out.println("[demo] http://localhost:" + port + " 에서 실행 중 (Ctrl+C 종료)");
    }

    /** 핸들러 예외로 연결이 끊기지 않게 감싼다 — 예외를 그대로 JSON으로 돌려줘 디버깅 가능하게. */
    private static com.sun.net.httpserver.HttpHandler safe(com.sun.net.httpserver.HttpHandler inner) {
        return ex -> {
            try {
                inner.handle(ex);
            } catch (Throwable t) {
                t.printStackTrace();
                String msg = t.getClass().getSimpleName() + ": " + t.getMessage();
                Json j = new Json().obj().kv("status", 500).kv("code", "DEMO_HANDLER_ERROR").kv("message", msg).endObj();
                try {
                    send(ex, 500, "application/json; charset=utf-8", j.toString().getBytes(StandardCharsets.UTF_8));
                } catch (IOException ignored) {
                    ex.close();
                }
            }
        };
    }

    private static Path resolveDataDir(String[] args) {
        for (int i = 0; i < args.length - 1; i++) {
            if (args[i].equals("--data")) return Path.of(args[i + 1]);
        }
        String prop = System.getProperty("demo.data");
        if (prop != null) return Path.of(prop);
        List<Path> candidates = List.of(
                Path.of("..", "data-backfill", "out"),
                Path.of("Back", "data-backfill", "out"),
                Path.of("S15P21A607", "Back", "data-backfill", "out"));
        for (Path p : candidates) {
            if (Files.exists(p.resolve("daily_price.csv"))) return p;
        }
        throw new IllegalStateException("백필 산출물(out/daily_price.csv)을 찾지 못했습니다. --data <경로>로 지정하세요.");
    }

    // ── 라우트 ────────────────────────────────────────────────────────────
    private void routeStatic(HttpExchange ex) throws IOException {
        String path = ex.getRequestURI().getPath();
        if (!path.equals("/") && !path.equals("/index.html")) {
            send(ex, 404, "text/plain; charset=utf-8", "not found".getBytes(StandardCharsets.UTF_8));
            return;
        }
        try (InputStream in = DemoServer.class.getResourceAsStream("/index.html")) {
            byte[] body = in == null ? "index.html 리소스를 찾지 못했습니다".getBytes(StandardCharsets.UTF_8)
                    : in.readAllBytes();
            send(ex, 200, "text/html; charset=utf-8", body);
        }
    }

    private void routeMeta(HttpExchange ex) throws IOException {
        EngineConfig cfg = engine.config();
        Json j = new Json().obj()
                .kv("supportStart", cfg.supportStart().toString())
                .kv("supportEnd", cfg.supportEnd().toString())
                .kv("dataStart", data.calendarStart().toString())
                .kv("dataEnd", data.calendarEnd().toString())
                .kv("minSpanYears", cfg.minSpanYears())
                .kv("minAmount", cfg.minAmount())
                .kv("maxAmount", cfg.maxAmount())
                .kv("amountUnit", cfg.amountUnit())
                .kv("gridStepPct", cfg.gridStepPct())
                .kv("ffillLimitDays", cfg.ffillLimitDays())
                .kv("priceRows", data.priceRows())
                .kv("cashRateRows", data.cashRateRows())
                .endObj();
        sendJson(ex, 200, j);
    }

    private void routeAssets(HttpExchange ex) throws IOException {
        Map<String, String> q = query(ex.getRequestURI());
        String type = q.getOrDefault("type", "ETF");
        String startDate = q.get("startDate");
        if (startDate == null) {
            sendError(ex, 400, "INVALID_REQUEST", "startDate는 YYYY-MM-DD 형식의 필수 값입니다.");
            return;
        }
        LocalDate start;
        try {
            start = LocalDate.parse(startDate);
        } catch (Exception e) {
            sendError(ex, 400, "INVALID_REQUEST", "startDate 형식이 올바르지 않습니다.");
            return;
        }
        // v4 6.1은 페이지네이션을 두지 않는다. q/limit은 대규모 유니버스 확인용 선택 파라미터.
        int limit = q.containsKey("limit") ? Integer.parseInt(q.get("limit")) : 0;
        Json j = new Json().arr();
        for (BackfillData.Asset a : data.selectableAssets(type, start, q.get("q"), limit)) {
            j.obj().kv("code", a.assetId()).kv("name", a.name())
                    .kv("listedDate", a.listedDate()).kv("dataStart", a.dataStart())
                    .kv("description", a.description()).endObj();
        }
        sendJson(ex, 200, j.endArr());
    }

    private void routeBacktest(HttpExchange ex) throws IOException {
        if (!"POST".equalsIgnoreCase(ex.getRequestMethod())) {
            sendError(ex, 400, "INVALID_REQUEST", "POST만 지원합니다.");
            return;
        }
        String body = new String(ex.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
        try {
            BacktestSpec spec = parseSpec(body);
            long t0 = System.nanoTime();
            BacktestRun run = engine.runWithComparisons(spec);
            long elapsedMs = (System.nanoTime() - t0) / 1_000_000;

            long portfolioId = ID_SEQ.getAndIncrement();
            long resultId = ID_SEQ.getAndIncrement();
            runs.put(portfolioId, new StoredRun(portfolioId, resultId, spec, run.user(), run.comparisons(), null, null));

            // 비교용 자식 Portfolio 저장 (API v4 7.2 구조)
            List<Long> childIds = new ArrayList<>();
            for (ComparisonResult c : run.comparisons()) {
                long cid = ID_SEQ.getAndIncrement();
                long crid = ID_SEQ.getAndIncrement();
                // 비교 자식은 자기 spec을 갖는다 (REBALANCING_TOGGLE은 부모와 정책이 다르다)
                runs.put(cid, new StoredRun(cid, crid, c.spec(), c.result(), List.of(), portfolioId, c.type().name()));
                childIds.add(cid);
            }

            Json j = new Json().obj()
                    .kv("portfolioId", portfolioId)
                    .kv("resultId", resultId)
                    .key("portfolio").obj()
                    .kv("totalAmount", spec.totalAmount())
                    .kv("startDate", spec.requestedStart().toString())
                    .kv("endDate", spec.requestedEnd().toString())
                    .kv("rebalancing", spec.rebalancing().name())
                    .key("assets").arr();
            for (Holding h : spec.etfHoldings()) {
                j.obj().kv("type", "ETF").kv("code", h.assetId()).kv("name", data.nameOf(h.assetId())).kv("amount", h.amount()).endObj();
            }
            for (Holding h : spec.stockHoldings()) {
                j.obj().kv("type", "STOCK").kv("code", h.assetId()).kv("name", data.nameOf(h.assetId())).kv("amount", h.amount()).endObj();
            }
            j.obj().kv("type", "BOND").kv("amount", spec.bondAmount()).endObj();
            j.obj().kv("type", "GOLD").kv("amount", spec.goldAmount()).endObj();
            j.obj().kv("type", "CASH").kv("amount", spec.cashAmount()).endObj();
            j.endArr().endObj();

            j.key("result");
            writeResult(j, run.user());
            j.key("intervals");
            writeIntervals(j, run.user());
            j.key("elapsedMs").num(elapsedMs);
            j.key("comparisonPortfolioIds").arr();
            for (long cid : childIds) j.num(cid);
            j.endArr();
            sendJson(ex, 200, j.endObj());
        } catch (EngineException e) {
            sendError(ex, 400, e.code().name(), e.getMessage());
        } catch (IllegalArgumentException | java.time.DateTimeException e) {
            sendError(ex, 400, "INVALID_REQUEST", String.valueOf(e.getMessage()));
        }
    }

    private void routeGraph(HttpExchange ex) throws IOException {
        StoredRun run = lookup(ex);
        if (run == null) return;
        BacktestResult r = run.result();
        Json j = new Json().obj()
                .kv("portfolioId", run.portfolioId())
                .kv("resultId", run.resultId())
                .kv("currency", "KRW")
                .kv("actualStartDate", r.actualStart().toString())
                .kv("actualEndDate", r.actualEnd().toString())
                .key("points").arr();
        for (int i = 0; i < r.dates().size(); i++) {
            j.obj().kv("date", r.dates().get(i).toString()).kv("value", Rounding.won(r.dailyValues()[i])).endObj();
        }
        j.endArr().key("rebalanceDates").arr();
        for (LocalDate d : r.rebalancing().dates()) j.str(d.toString());
        sendJson(ex, 200, j.endArr().endObj());
    }

    private void routeComparison(HttpExchange ex) throws IOException {
        StoredRun run = lookup(ex);
        if (run == null) return;
        Json j = new Json().obj().kv("portfolioId", run.portfolioId()).key("comparisons").arr();
        for (Map.Entry<Long, StoredRun> e : sortedChildren(run.portfolioId())) {
            StoredRun child = e.getValue();
            j.obj()
                    .kv("comparisonType", child.comparisonType())
                    .kv("portfolioId", child.portfolioId())
                    .kv("rebalancing", child.spec().rebalancing().name())
                    .key("weightsPct").arr();
            ComparisonResult src = matching(run, child.comparisonType());
            if (src != null) for (int w : src.weightsPct()) j.num(w);
            j.endArr();
            j.key("result");
            writeResult(j, child.result());
            j.key("intervals");
            writeIntervals(j, child.result());
            j.endObj();
        }
        sendJson(ex, 200, j.endArr().endObj());
    }

    // ── 헬퍼 ──────────────────────────────────────────────────────────────
    private List<Map.Entry<Long, StoredRun>> sortedChildren(long parentId) {
        List<Map.Entry<Long, StoredRun>> out = new ArrayList<>();
        for (Map.Entry<Long, StoredRun> e : runs.entrySet()) {
            if (Long.valueOf(parentId).equals(e.getValue().parentId())) out.add(e);
        }
        out.sort((a, b) -> Long.compare(a.getKey(), b.getKey()));
        return out;
    }

    private ComparisonResult matching(StoredRun parent, String type) {
        for (ComparisonResult c : parent.comparisons()) {
            if (c.type().name().equals(type)) return c;
        }
        return null;
    }

    private StoredRun lookup(HttpExchange ex) throws IOException {
        Map<String, String> q = query(ex.getRequestURI());
        String raw = q.get("portfolioId");
        if (raw == null) {
            sendError(ex, 400, "INVALID_REQUEST", "portfolioId가 필요합니다.");
            return null;
        }
        StoredRun run = runs.get(Long.parseLong(raw));
        if (run == null) {
            sendError(ex, 404, "PORTFOLIO_NOT_FOUND", "포트폴리오를 찾을 수 없습니다.");
            return null;
        }
        return run;
    }

    private void writeResult(Json j, BacktestResult r) {
        j.obj()
                .kv("actualStartDate", r.actualStart().toString())
                .kv("actualEndDate", r.actualEnd().toString())
                .kv("tradingDays", r.dates().size())
                .kv("finalValue", r.finalValue())
                .kv("returnRate", r.returnRate())
                .kv("maxDrawdown", r.maxDrawdown())
                .kv("rebalanceCount", r.rebalancing().count())
                .kv("rebalanceTurnover", r.rebalancing().turnover())
                .key("endAssetRatios").arr();
        for (AssetClass c : AssetClass.values()) {
            AssetOutcome a = r.endAssets().get(c);
            j.obj().kv("type", c.name())
                    .kv("ratio", a.endRatio())
                    .kv("returnRate", a.returnRate())
                    .kv("finalValue", a.endValue())
                    .endObj();
        }
        j.endArr().endObj();
    }

    private void writeIntervals(Json j, BacktestResult r) {
        j.arr();
        int id = 1;
        for (IntervalReport iv : r.intervals()) {
            j.obj().kv("intervalId", id++).key("types").arr();
            iv.types().forEach(t -> j.str(t.name()));
            j.endArr()
                    .kv("startDate", iv.start().toString())
                    .kv("endDate", iv.end().toString())
                    .kv("returnRate", iv.returnRate())
                    .key("assets").arr();
            for (AssetContribution a : iv.assets()) {
                j.obj().kv("type", a.assetClass().name())
                        .kv("ratio", a.startWeight())
                        .kv("returnRate", a.intervalReturn())
                        .kv("contribution", a.contribution())
                        .endObj();
            }
            j.endArr();
            // 데모: 구간에 매칭되는 모의 경제 이슈 (IssueMatcher 동작 확인용)
            j.key("issues").arr();
            for (IssueRef issue : IssueMatcher.match(iv.start(), iv.end(), MockIssues.ALL, IssueMatcher.DEFAULT_LIMIT)) {
                j.obj().kv("issueId", issue.issueId())
                        .kv("title", MockIssues.titleOf(issue.issueId()))
                        .kv("eventStartDate", issue.eventStart().toString())
                        .kv("eventEndDate", issue.eventEnd().toString())
                        .kv("score", issue.score())
                        .endObj();
            }
            j.endArr().endObj();
        }
        j.endArr();
    }

    private BacktestSpec parseSpec(String body) {
        Map<String, String> m = flatJson(body);
        long total = longOf(m, "totalAmount");
        LocalDate start = LocalDate.parse(strip(m.getOrDefault("startDate", "")));
        LocalDate end = LocalDate.parse(strip(m.getOrDefault("endDate", "")));
        List<Holding> etf = holdings(m, "etf");
        List<Holding> stocks = holdings(m, "stocks");
        String rebalancingRaw = strip(m.getOrDefault("rebalancing", "NONE"));
        RebalancingPolicy rebalancing = rebalancingRaw.isBlank()
                ? RebalancingPolicy.NONE : RebalancingPolicy.valueOf(rebalancingRaw);
        return new BacktestSpec(total, start, end, etf, stocks,
                longOf(m, "bondAmount"), longOf(m, "goldAmount"), longOf(m, "cashAmount"), rebalancing);
    }

    /** 데모 전용 초간단 파서: {"a":1,"etf":[{"code":"x","amount":1}],...} 형태만 다룬다. */
    private static Map<String, String> flatJson(String body) {
        Map<String, String> out = new LinkedHashMap<>();
        String s = body.trim();
        int i = 0;
        while (i < s.length()) {
            int k1 = s.indexOf('"', i);
            if (k1 < 0) break;
            int k2 = s.indexOf('"', k1 + 1);
            if (k2 < 0) break;
            String key = s.substring(k1 + 1, k2);
            int colon = s.indexOf(':', k2);
            if (colon < 0) break;
            int v = colon + 1;
            while (v < s.length() && Character.isWhitespace(s.charAt(v))) v++;
            if (v >= s.length()) break;
            char c = s.charAt(v);
            int end;
            if (c == '[') {
                int depth = 0;
                end = v;
                while (end < s.length()) {
                    if (s.charAt(end) == '[') depth++;
                    else if (s.charAt(end) == ']' && --depth == 0) { end++; break; }
                    end++;
                }
            } else if (c == '"') {
                end = s.indexOf('"', v + 1) + 1;
            } else {
                end = v;
                while (end < s.length() && ",}\n\r ".indexOf(s.charAt(end)) < 0) end++;
            }
            out.put(key, s.substring(v, Math.min(end, s.length())).trim());
            i = end;
            if (c == '[') { // 배열 내부 키는 건너뛴다
                continue;
            }
        }
        return out;
    }

    private static List<Holding> holdings(Map<String, String> m, String key) {
        List<Holding> out = new ArrayList<>();
        String arr = m.get(key);
        if (arr == null || arr.length() < 3) return out;
        for (String part : arr.substring(1, arr.length() - 1).split("\\},")) {
            Map<String, String> item = flatJson(part.endsWith("}") ? part : part + "}");
            String code = strip(item.get("code"));
            String amount = item.get("amount");
            if (code == null || amount == null) continue;
            out.add(new Holding(code, (long) Double.parseDouble(amount.replaceAll("[^0-9.\\-]", ""))));
        }
        return out;
    }

    private static long longOf(Map<String, String> m, String key) {
        String v = m.get(key);
        if (v == null || v.isBlank()) return 0L;
        return (long) Double.parseDouble(strip(v).replaceAll("[^0-9.\\-]", ""));
    }

    private static String strip(String v) {
        if (v == null) return null;
        String s = v.trim();
        if (s.startsWith("\"") && s.endsWith("\"") && s.length() >= 2) s = s.substring(1, s.length() - 1);
        return s;
    }

    private static Map<String, String> query(URI uri) {
        Map<String, String> out = new HashMap<>();
        String q = uri.getRawQuery();
        if (q == null) return out;
        for (String pair : q.split("&")) {
            int eq = pair.indexOf('=');
            if (eq > 0) {
                out.put(URLDecoder.decode(pair.substring(0, eq), StandardCharsets.UTF_8),
                        URLDecoder.decode(pair.substring(eq + 1), StandardCharsets.UTF_8));
            }
        }
        return out;
    }

    private void sendJson(HttpExchange ex, int status, Json j) throws IOException {
        send(ex, status, "application/json; charset=utf-8", j.toString().getBytes(StandardCharsets.UTF_8));
    }

    private void sendError(HttpExchange ex, int status, String code, String message) throws IOException {
        Json j = new Json().obj().kv("status", status).kv("code", code).kv("message", message).endObj();
        sendJson(ex, status, j);
    }

    private static void send(HttpExchange ex, int status, String contentType, byte[] body) throws IOException {
        ex.getResponseHeaders().set("Content-Type", contentType);
        ex.getResponseHeaders().set("Cache-Control", "no-store");
        ex.sendResponseHeaders(status, body.length);
        ex.getResponseBody().write(body);
        ex.close();
    }
}
