package com.classet.tutor.retrieval;

import java.time.LocalDate;

/** C3_PRE cutoff must come from the scenario's decision date; same-day publications are excluded. */
public record KnowledgeSearchRequest(String query, KnowledgeContext context, LocalDate cutoffExclusive, int limit) {
    public KnowledgeSearchRequest {
        if (query == null || query.isBlank() || query.length() > 1000) {
            throw new IllegalArgumentException("Query must contain 1..1000 characters");
        }
        if (context == null || limit < 1 || limit > 5) {
            throw new IllegalArgumentException("Context and limit 1..5 are required");
        }
        if (context == KnowledgeContext.C3_PRE && cutoffExclusive == null) {
            throw new IllegalArgumentException("C3_PRE requires the server scenario decision date");
        }
        query = query.strip();
    }
}
