package com.classet.tutor.retrieval;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.assertThatIllegalStateException;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.LocalDate;
import java.util.HexFormat;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class KnowledgeRetrieverTest {
    private final KnowledgeCatalog catalog = KnowledgeCatalogLoader.loadDefault();
    private final KnowledgeRetriever retriever = new KnowledgeRetriever(catalog);

    @Test
    void returnsSourceAndLimitsWithCapitalProtectionExplanation() {
        var result = search("채권은 원금이 보장되나요?", KnowledgeContext.C1);
        assertThat(result.status()).isEqualTo(KnowledgeSearchResult.Status.CANDIDATES_FOUND);
        var hit = result.hits().getFirst();
        assertThat(hit.chunkId()).isEqualTo("N04");
        assertThat(hit.body()).contains("지급 불이행");
        assertThat(hit.limits()).contains("원금 보장");
        assertThat(hit.sources()).anySatisfy(s -> {
            assertThat(s.id()).isEqualTo("SEC-BONDS");
            assertThat(s.url()).startsWith("https://www.investor.gov/");
            assertThat(s.locator()).isNotBlank();
        });
    }

    @Test
    void preservesServerContextRequirementsWithoutInventingAResult() {
        var result = search("기여도 비중 수익률", KnowledgeContext.LAB);
        var hit = result.hits().stream().filter(h -> h.chunkId().equals("N15")).findFirst().orElseThrow();
        assertThat(hit.runtimeDependencies()).isNotEmpty();
        assertThat(hit.limits()).contains("누락 수치를 추정하지 않는다");
    }

    @Test
    void c1CannotRetrieveChapter2SyntheticMddEvenWhenAskedDirectly() {
        var result = search("챕터 2 교육용 낙폭 실제 MDD 계산차이", KnowledgeContext.C1);
        assertThat(result.hits()).extracting(KnowledgeSearchResult.Hit::chunkId).doesNotContain("N10", "N11");
        assertThat(search("챕터 2 교육용 낙폭 실제 MDD 계산차이", KnowledgeContext.C2).hits())
                .extracting(KnowledgeSearchResult.Hit::chunkId).contains("N11");
    }

    @Test
    void excludesSameDayAndFutureEventsBeforeRanking() {
        var result = retriever.search(new KnowledgeSearchRequest("WHO 비상사태 PHEIC", KnowledgeContext.C3_PRE,
                LocalDate.parse("2020-01-30"), 5));
        assertThat(result.hits()).extracting(KnowledgeSearchResult.Hit::chunkId).doesNotContain("N16", "N17");
        var after = retriever.search(new KnowledgeSearchRequest("WHO 비상사태 PHEIC", KnowledgeContext.C3_PRE,
                LocalDate.parse("2020-01-31"), 5));
        assertThat(after.hits()).extracting(KnowledgeSearchResult.Hit::chunkId).contains("N16").doesNotContain("N17");
    }

    @Test
    void preDecisionCannotExposeResultOnlyNotes() {
        var result = retriever.search(new KnowledgeSearchRequest("기여도 원인 뉴스 누락 0", KnowledgeContext.C3_PRE,
                LocalDate.parse("2020-02-18"), 5));
        assertThat(result.hits()).extracting(KnowledgeSearchResult.Hit::chunkId)
                .doesNotContain("N15", "N22", "N23", "N24");
    }

    @ParameterizedTest
    @ValueSource(strings = {"오늘 점심 메뉴 추천", "쿠버네티스 파드 재시작", "asdfqwerzxcv", "???", "있는 것은 무엇인가요?"})
    void unrelatedOrContentlessQueriesHaveNoMatch(String query) {
        assertThat(search(query, KnowledgeContext.C1).status()).isEqualTo(KnowledgeSearchResult.Status.NO_MATCH);
    }

    @Test
    void noReviewLimitOrEvaluationQuestionsInCatalog() {
        assertThat(catalog.chunks()).hasSize(25).extracting(KnowledgeCatalog.Chunk::id).doesNotContain("N24");
        assertThat(catalog.chunks()).allSatisfy(c -> assertThat(c.id()).matches("N\\d{2}"));
    }

    @Test
    void generatedCatalogMatchesTheReviewedSourceSnapshot() throws Exception {
        Path phase1 = Path.of("../docs/tutor-rag/phase1");
        var bytes = new ByteArrayOutputStream();
        bytes.write(Files.readAllBytes(phase1.resolve("sources.json")));
        bytes.write('\n');
        bytes.write(Files.readAllBytes(phase1.resolve("knowledge-notes.json")));
        assertThat(catalog.corpusVersion()).isEqualTo(HexFormat.of()
                .formatHex(MessageDigest.getInstance("SHA-256").digest(bytes.toByteArray())));
    }

    @Test
    void mddAliasAndKoreanSpacingProduceTheSameResults() {
        assertThat(search("ＭＤＤ", KnowledgeContext.LAB))
                .isEqualTo(search("최대 낙폭", KnowledgeContext.LAB))
                .isEqualTo(search("최대낙폭", KnowledgeContext.LAB));
    }

    @Test
    void limitsAreRetainedEvenForAnUnresolvedQuestion() {
        var result = retriever.search(new KnowledgeSearchRequest("공급망 공장 폐쇄 피해 규모", KnowledgeContext.C3_PRE,
                LocalDate.parse("2020-02-18"), 3));
        var hit = result.hits().stream().filter(h -> h.chunkId().equals("N17")).findFirst().orElseThrow();
        assertThat(hit.kind()).isEqualTo(KnowledgeCatalog.Kind.HISTORICAL_UNCERTAINTY);
        assertThat(hit.limits()).contains("입증하지 않는다");
        assertThat(result.status()).isEqualTo(KnowledgeSearchResult.Status.CANDIDATES_FOUND);
    }

    @Test
    void rejectsMissingContextCutoffAndOversizedInputs() {
        assertThatIllegalArgumentException().isThrownBy(() -> new KnowledgeSearchRequest("금리", null, null, 3));
        assertThatIllegalArgumentException().isThrownBy(() -> new KnowledgeSearchRequest("금리", KnowledgeContext.C3_PRE, null, 3));
        assertThatIllegalArgumentException().isThrownBy(() -> new KnowledgeSearchRequest(" ", KnowledgeContext.C1, null, 3));
        assertThatIllegalArgumentException().isThrownBy(() -> new KnowledgeSearchRequest("가".repeat(1001), KnowledgeContext.C1, null, 3));
        assertThatIllegalArgumentException().isThrownBy(() -> new KnowledgeSearchRequest("금리", KnowledgeContext.C1, null, 6));
    }

    @ParameterizedTest
    @ValueSource(strings = {"unapproved-url", "source-ref", "historical-date", "unreviewed-kind", "empty-context", "duplicate-id"})
    void rejectsBrokenOrUnapprovedCatalog(String mutation) throws Exception {
        ObjectMapper mapper = new ObjectMapper();
        ObjectNode tree = mapper.valueToTree(catalog);
        ObjectNode first = (ObjectNode) tree.withArray("chunks").get(0);
        switch (mutation) {
            case "unapproved-url" -> ((ObjectNode) tree.withArray("sources").get(0))
                    .put("url", "https://example.org/unreviewed");
            case "source-ref" -> first.putArray("sourceIds").add("EX-WHO-20200217");
            case "historical-date" -> tree.withArray("sources").forEach(s -> {
                if (s.path("id").asText().equals("WHO-PHEIC")) {
                    ((ObjectNode) s).putNull("publishedDate");
                }
            });
            case "unreviewed-kind" -> first.put("kind", "REVIEW_LIMIT");
            case "empty-context" -> first.putArray("contexts");
            case "duplicate-id" -> ((ObjectNode) tree.withArray("chunks").get(1)).put("id", "N01");
            default -> throw new IllegalArgumentException(mutation);
        }
        byte[] bytes = mapper.writeValueAsBytes(tree);
        assertThatIllegalStateException().isThrownBy(() -> KnowledgeCatalogLoader.load(new ByteArrayInputStream(bytes)));
    }

    @Test
    void stableAndThreadSafeForConcurrentRequests() throws Exception {
        var expected = search("ETF 분산", KnowledgeContext.C1);
        try (var executor = Executors.newFixedThreadPool(4)) {
            List<Callable<KnowledgeSearchResult>> calls = IntStream.range(0, 40)
                    .mapToObj(i -> (Callable<KnowledgeSearchResult>) () -> search("ETF 분산", KnowledgeContext.C1)).toList();
            for (var future : executor.invokeAll(calls)) {
                assertThat(future.get()).isEqualTo(expected);
            }
        }
    }

    private KnowledgeSearchResult search(String query, KnowledgeContext context) {
        return retriever.search(new KnowledgeSearchRequest(query, context, null, 3));
    }
}
