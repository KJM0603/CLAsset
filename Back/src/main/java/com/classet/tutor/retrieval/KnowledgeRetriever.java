package com.classet.tutor.retrieval;

import com.classet.tutor.retrieval.KnowledgeCatalog.Citation;
import com.classet.tutor.retrieval.KnowledgeCatalog.Chunk;
import com.classet.tutor.retrieval.KnowledgeSearchResult.Hit;
import com.classet.tutor.retrieval.KnowledgeSearchResult.Status;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/** Immutable in-process BM25 index. No network, database, user history or model calls. */
public final class KnowledgeRetriever {
    public static final String VERSION = "lexical-bm25-ko-v1";
    private static final double K1 = 1.2;
    private static final double B = 0.75;
    private static final double MIN_SCORE = 1.0;
    private static final double RELATIVE_FLOOR = 0.25;

    private record Indexed(Chunk chunk, Map<String, Integer> terms, int length) { }
    private record Scored(Chunk chunk, double score) { }

    private final KnowledgeCatalog catalog;
    private final Map<String, Citation> sources;
    private final List<Indexed> documents;

    public KnowledgeRetriever(KnowledgeCatalog catalog) {
        KnowledgeCatalogLoader.validate(catalog);
        this.catalog = catalog;
        this.sources = catalog.sources().stream()
                .collect(Collectors.toUnmodifiableMap(Citation::id, Function.identity()));
        this.documents = catalog.chunks().stream().map(chunk -> {
            String tags = String.join(" ", chunk.tags());
            Map<String, Integer> terms = KoreanSearchTerms.terms(chunk.title() + " " + chunk.title() + " "
                    + tags + " " + tags + " " + chunk.body() + " " + chunk.limits());
            return new Indexed(chunk, terms, terms.values().stream().mapToInt(Integer::intValue).sum());
        }).toList();
    }

    public KnowledgeSearchResult search(KnowledgeSearchRequest request) {
        // Filter before scoring: disallowed documents do not affect ranking or returned citations.
        List<Indexed> eligible = documents.stream().filter(d -> eligible(d.chunk(), request)).toList();
        Map<String, Integer> query = KoreanSearchTerms.terms(request.query());
        Map<String, Integer> frequencies = new HashMap<>();
        for (Indexed doc : eligible) {
            doc.terms().keySet().forEach(term -> frequencies.merge(term, 1, Integer::sum));
        }
        double averageLength = eligible.stream().mapToInt(Indexed::length).average().orElse(1.0);
        List<Scored> ranked = eligible.stream()
                .map(d -> new Scored(d.chunk(), score(d, query, frequencies, eligible.size(), averageLength)))
                .filter(d -> d.score() >= MIN_SCORE)
                .sorted(Comparator.comparingDouble(Scored::score).reversed().thenComparing(d -> d.chunk().id()))
                .toList();
        double floor = ranked.isEmpty() ? MIN_SCORE : ranked.getFirst().score() * RELATIVE_FLOOR;
        List<Hit> hits = ranked.stream().filter(d -> d.score() >= floor).limit(request.limit()).map(d -> {
            Chunk c = d.chunk();
            return new Hit(c.id(), c.kind(), c.title(), c.body(), c.limits(), c.temporalPolicy(),
                    c.runtimeDependencies(), c.sourceIds().stream().map(sources::get).toList(), d.score());
        }).toList();
        return new KnowledgeSearchResult(catalog.corpusVersion(), VERSION,
                hits.isEmpty() ? Status.NO_MATCH : Status.CANDIDATES_FOUND, hits);
    }

    private boolean eligible(Chunk chunk, KnowledgeSearchRequest request) {
        if (!chunk.contexts().contains(request.context())) {
            return false;
        }
        if (request.cutoffExclusive() != null && KnowledgeCatalogLoader.historical(chunk)) {
            return chunk.sourceIds().stream().map(sources::get)
                    .filter(s -> !"project_first_party".equals(s.authority()))
                    .allMatch(s -> LocalDate.parse(s.publishedDate()).isBefore(request.cutoffExclusive()));
        }
        return true;
    }

    private static double score(Indexed doc, Map<String, Integer> query, Map<String, Integer> df,
                                int count, double averageLength) {
        double result = 0;
        for (String term : query.keySet().stream().sorted().toList()) {
            int tf = doc.terms().getOrDefault(term, 0);
            if (tf == 0) {
                continue;
            }
            double idf = Math.log(1 + (count - df.get(term) + 0.5) / (df.get(term) + 0.5));
            double normalized = tf * (K1 + 1) / (tf + K1 * (1 - B + B * doc.length() / averageLength));
            result += KoreanSearchTerms.weight(term) * idf * normalized;
        }
        return result;
    }
}
