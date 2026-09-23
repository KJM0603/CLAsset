package com.classet.tutor.retrieval;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/** Measures evidence discovery, not answer correctness; unresolved questions have no success score. */
@Tag("retrieval-eval")
class KnowledgeRetrievalEvalTest {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final Path QUESTIONS = Path.of("../docs/tutor-rag/phase1/questions.json");
    private static final Path FREEZE = Path.of("../docs/tutor-rag/phase2/evaluation-freeze.json");

    @Test
    void evaluateRequestedSplit() throws Exception {
        String split = System.getProperty("retrieval.split", "development");
        assertThat(split).isIn("development", "holdout");
        Map<String, String> fingerprints = fingerprints();
        if (split.equals("holdout")) {
            assertThat(Files.isRegularFile(FREEZE)).as("Freeze before viewing holdout results").isTrue();
            assertThat(MAPPER.readTree(FREEZE.toFile()).get("fingerprints"))
                    .as("Frozen implementation, corpus and questions must match")
                    .isEqualTo(MAPPER.valueToTree(fingerprints));
        }
        var catalog = KnowledgeCatalogLoader.loadDefault();
        var retriever = new KnowledgeRetriever(catalog);
        List<Map<String, Object>> rows = new ArrayList<>();
        List<Long> latencies = new ArrayList<>();
        int eligible = 0;
        int top1 = 0;
        int hit3 = 0;
        double recallSum = 0;
        double reciprocalSum = 0;
        // Warmup is unrelated to the evaluation questions.
        var warmup = new KnowledgeSearchRequest("채권 금리", KnowledgeContext.C1, null, 3);
        for (int i = 0; i < 20; i++) {
            retriever.search(warmup);
        }
        for (JsonNode q : MAPPER.readTree(QUESTIONS.toFile()).withArray("questions")) {
            if (!split.equals(q.path("split").asText())) {
                continue;
            }
            String id = q.path("id").asText();
            KnowledgeContext context = context(q);
            var request = new KnowledgeSearchRequest(q.path("question").asText(), context,
                    context == KnowledgeContext.C3_PRE ? LocalDate.parse("2020-02-18") : null, 3);
            long started = System.nanoTime();
            var result = retriever.search(request);
            long latency = System.nanoTime() - started;
            latencies.add(latency);
            List<String> found = result.hits().stream().map(KnowledgeSearchResult.Hit::chunkId).toList();
            Set<String> expected = new java.util.LinkedHashSet<>();
            q.withArray("note_ids").forEach(n -> expected.add(n.asText()));
            boolean ready = q.path("status").asText().startsWith("READY");
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("id", id);
            row.put("context", context.name());
            row.put("materialStatus", q.path("status").asText());
            row.put("expectedNotes", expected);
            row.put("retrievedNotes", found);
            row.put("status", result.status().name());
            row.put("latencyMs", latency / 1_000_000.0);
            row.put("scored", ready);
            if (ready) {
                eligible++;
                int first = IntStream.range(0, found.size())
                        .filter(i -> expected.contains(found.get(i))).findFirst().orElse(-1);
                int matched = (int) found.stream().filter(expected::contains).count();
                if (first == 0) {
                    top1++;
                }
                if (first >= 0) {
                    hit3++;
                    reciprocalSum += 1.0 / (first + 1);
                }
                double recall = (double) matched / expected.size();
                recallSum += recall;
                row.put("recallAt3", recall);
            } else {
                row.put("notice", "Candidate retrieval does not resolve this evidence/runtime gap");
            }
            rows.add(row);
        }
        assertThat(rows).hasSize(split.equals("development") ? 24 : 16);
        assertThat(eligible).isPositive();
        List<Long> sorted = latencies.stream().sorted().toList();
        Map<String, Object> report = new LinkedHashMap<>();
        report.put("evaluatedAt", Instant.now().toString());
        report.put("split", split);
        report.put("retrieverVersion", KnowledgeRetriever.VERSION);
        report.put("corpusVersion", catalog.corpusVersion());
        report.put("fingerprints", fingerprints);
        report.put("totalQuestions", rows.size());
        report.put("scoredQuestions", eligible);
        report.put("unresolvedQuestionsExcluded", rows.size() - eligible);
        report.put("top1HitRate", (double) top1 / eligible);
        report.put("hitRateAt3", (double) hit3 / eligible);
        report.put("macroRecallAt3", recallSum / eligible);
        report.put("mrrAt3", reciprocalSum / eligible);
        report.put("p95SearchMs", sorted.get((int) Math.ceil(sorted.size() * 0.95) - 1) / 1_000_000.0);
        report.put("target", "Evidence hit@3 >= 0.80; no answer accuracy claim");
        report.put("targetMet", (double) hit3 / eligible >= 0.80);
        report.put("rows", rows);
        Path output = Path.of("build/reports/knowledge-eval", split + ".json");
        Files.createDirectories(output.getParent());
        MAPPER.writerWithDefaultPrettyPrinter().writeValue(output.toFile(), report);
        System.out.printf("%s: hit@3 %d/%d, macro recall@3 %.3f; report %s%n",
                split, hit3, eligible, recallSum / eligible, output);
        // Below-target results remain visible; do not tune against the holdout or hide failures.
    }

    private static KnowledgeContext context(JsonNode q) {
        if (!q.path("context").asText().equals("C3")) {
            return KnowledgeContext.valueOf(q.path("context").asText());
        }
        int number = Integer.parseInt(q.path("id").asText().substring(3));
        return number <= 5 ? KnowledgeContext.C3_PRE : KnowledgeContext.C3_RESULT;
    }

    static Map<String, String> fingerprints() throws Exception {
        List<Path> files = new ArrayList<>();
        try (Stream<Path> paths = Files.list(Path.of("src/main/java/com/classet/tutor/retrieval"))) {
            files.addAll(paths.filter(p -> p.toString().endsWith(".java")).sorted().toList());
        }
        files.add(Path.of("src/main/resources/tutor/knowledge/catalog-v1.json"));
        files.add(Path.of("src/test/java/com/classet/tutor/retrieval/KnowledgeRetrievalEvalTest.java"));
        files.add(QUESTIONS);
        Map<String, String> hashes = new LinkedHashMap<>();
        for (Path path : files) {
            hashes.put(path.toString().replace('\\', '/'), HexFormat.of()
                    .formatHex(MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(path))));
        }
        return hashes;
    }

}
