package com.classet.tutor.retrieval;

import java.util.List;
import java.util.Set;

/** Reviewed summaries only. One short note is one chunk; its limits travel with its body. */
public record KnowledgeCatalog(
        String schemaVersion, String corpusVersion, List<Citation> sources, List<Chunk> chunks) {

    public enum Kind {
        GENERAL_CONCEPT, PROJECT_DEFINITION, HISTORICAL_FACT, HISTORICAL_UNCERTAINTY, PROJECT_POLICY
    }

    public record Citation(String id, String title, String authority, String url, String path,
                           String locator, String publishedDate, String historicalUse) {
    }

    public record Chunk(String id, Kind kind, String title, String body, String limits, List<String> tags,
                        Set<KnowledgeContext> contexts, List<String> sourceIds,
                        List<String> runtimeDependencies, String temporalPolicy) {
        public Chunk {
            tags = List.copyOf(tags);
            contexts = Set.copyOf(contexts);
            sourceIds = List.copyOf(sourceIds);
            runtimeDependencies = List.copyOf(runtimeDependencies);
        }
    }

    public KnowledgeCatalog {
        sources = List.copyOf(sources);
        chunks = List.copyOf(chunks);
    }
}
