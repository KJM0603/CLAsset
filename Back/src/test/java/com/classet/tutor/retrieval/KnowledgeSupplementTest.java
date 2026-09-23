package com.classet.tutor.retrieval;

import static org.assertj.core.api.Assertions.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayInputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class KnowledgeSupplementTest {
    private final KnowledgeCatalog catalog = KnowledgeCatalogLoader.loadCurrent();
    private final KnowledgeRetriever retriever = new KnowledgeRetriever(catalog);

    @Test void extendsBaselineWithoutEditingItsNotesAndSources() {
        var baseline = KnowledgeCatalogLoader.loadDefault();
        assertThat(catalog.chunks()).hasSize(29).containsAll(baseline.chunks());
        assertThat(catalog.sources()).hasSize(30).containsAll(baseline.sources());
        assertThat(catalog.corpusVersion()).isNotEqualTo(baseline.corpusVersion());
    }

    @ParameterizedTest
    @CsvSource({"국내 감염 사례 공식 집계 증가,N27", "공장 생산중단 기간 피해 규모,N28",
                "당시 한국은행 기준금리 동결,N29", "ETF 구성자산 시장가격 순자산가치,N30"})
    void reviewedSupplementRanksFirstForItsTopic(String question, String expected) {
        var result = retriever.search(new KnowledgeSearchRequest(question, KnowledgeContext.C3_PRE,
                LocalDate.of(2020, 2, 18), 3));
        assertThat(result.hits().getFirst().chunkId()).isEqualTo(expected);
    }

    @ParameterizedTest @CsvSource({"N27,2020-02-17", "N28,2020-02-07", "N29,2020-01-17"})
    void excludesHistoricalMaterialOnAndBeforeLatestPublicationDate(String id, String publication) {
        var chunk = catalog.chunks().stream().filter(c -> c.id().equals(id)).findFirst().orElseThrow();
        var date = LocalDate.parse(publication);
        for (var cutoff : List.of(date, date.minusDays(1))) {
            assertThat(retriever.search(new KnowledgeSearchRequest(chunk.title(), KnowledgeContext.C3_PRE, cutoff, 5)).hits())
                    .extracting(h -> h.chunkId()).doesNotContain(id);
        }
        assertThat(retriever.search(new KnowledgeSearchRequest(chunk.title(), KnowledgeContext.C3_PRE, date.plusDays(1), 5)).hits())
                .extracting(h -> h.chunkId()).contains(id);
    }

    @Test void historyCannotLeakIntoChapterOneTwoOrLab() {
        for (var context : List.of(KnowledgeContext.C1, KnowledgeContext.C2, KnowledgeContext.LAB)) {
            assertThat(retriever.search(new KnowledgeSearchRequest("국내 감염 공장 생산중단 당시 기준금리", context, null, 5)).hits())
                    .extracting(h -> h.chunkId()).doesNotContain("N27", "N28", "N29");
        }
    }

    @ParameterizedTest
    @CsvSource({"https://kind.krx.co.kr.evil.example/x", "http://m.krx.co.kr/x", "https://attacker@kind.krx.co.kr/x", "https://m.krx.co.kr:8443/x"})
    void extendedAllowlistStillRejectsLookalikesAndCredentials(String url) throws Exception {
        var mapper = new ObjectMapper();
        var tree = mapper.valueToTree(catalog);
        ((com.fasterxml.jackson.databind.node.ObjectNode) tree.path("sources").get(0)).put("url", url);
        assertThatThrownBy(() -> KnowledgeCatalogLoader.load(new ByteArrayInputStream(mapper.writeValueAsBytes(tree))))
                .isInstanceOf(IllegalStateException.class);
    }

    @Test void recordsExistingQuestionRegressionWithoutClaimingNewHoldoutAccuracy() throws Exception {
        var mapper = new ObjectMapper();
        var rows = new ArrayList<Map<String, Object>>();
        int scored = 0, hit3 = 0;
        for (var q : mapper.readTree(Path.of("../docs/tutor-rag/phase1/questions.json").toFile()).path("questions")) {
            String id = q.path("id").asText();
            var context = q.path("context").asText().equals("C3")
                    ? (Integer.parseInt(id.substring(3)) <= 5 ? KnowledgeContext.C3_PRE : KnowledgeContext.C3_RESULT)
                    : KnowledgeContext.valueOf(q.path("context").asText());
            var found = retriever.search(new KnowledgeSearchRequest(q.path("question").asText(), context,
                    context == KnowledgeContext.C3_PRE ? LocalDate.of(2020, 2, 18) : null, 3))
                    .hits().stream().map(h -> h.chunkId()).toList();
            var expected = new ArrayList<String>();
            q.path("note_ids").forEach(n -> expected.add(n.asText()));
            boolean ready = q.path("status").asText().startsWith("READY");
            boolean hit = found.stream().anyMatch(expected::contains);
            if (ready) { scored++; if (hit) hit3++; }
            rows.add(Map.of("id", id, "top3", found, "baselineExpected", expected, "scored", ready, "hitAt3", hit));
        }
        var report = Map.of("scope", "Previously seen questions; regression only, not a new holdout or answer accuracy",
                "corpusVersion", catalog.corpusVersion(), "scored", scored, "hitAt3", hit3, "rows", rows);
        Path output = Path.of("build/reports/knowledge-supplement/regression.json");
        Files.createDirectories(output.getParent());
        mapper.writerWithDefaultPrettyPrinter().writeValue(output.toFile(), report);
        assertThat(scored).isEqualTo(37);
        assertThat((double) hit3 / scored).isGreaterThanOrEqualTo(0.8);
    }
}
