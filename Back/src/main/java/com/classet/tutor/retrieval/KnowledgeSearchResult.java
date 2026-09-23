package com.classet.tutor.retrieval;

import com.classet.tutor.retrieval.KnowledgeCatalog.Citation;
import com.classet.tutor.retrieval.KnowledgeCatalog.Kind;
import java.util.List;

/** A candidate is not a verified answer. Score is lexical relevance, never factual confidence. */
public record KnowledgeSearchResult(String corpusVersion, String retrieverVersion, Status status,
                                    List<Hit> hits) {
    public enum Status { CANDIDATES_FOUND, NO_MATCH }

    public record Hit(String chunkId, Kind kind, String title, String body, String limits,
                      String temporalPolicy, List<String> runtimeDependencies,
                      List<Citation> sources, double score) {
        public Hit {
            runtimeDependencies = List.copyOf(runtimeDependencies);
            sources = List.copyOf(sources);
        }
    }

    public KnowledgeSearchResult {
        hits = List.copyOf(hits);
    }
}
