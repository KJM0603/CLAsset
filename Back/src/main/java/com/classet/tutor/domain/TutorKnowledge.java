package com.classet.tutor.domain;

import com.classet.result.dto.ResultVersionResponse;
import com.classet.tutor.retrieval.KnowledgeSearchResult.Hit;
import java.util.List;

/** Per-turn server evidence. A READY search result is still subject to answer sufficiency checks. */
public record TutorKnowledge(Status status, String corpusVersion, String retrieverVersion,
                             List<Hit> hits, ResultVersionResponse versions) {
    public enum Status { DISABLED, READY, NO_MATCH, KNOWN_GAP, UNAVAILABLE }

    public TutorKnowledge {
        hits = List.copyOf(hits);
    }

    public static TutorKnowledge disabled() {
        return new TutorKnowledge(Status.DISABLED, null, null, List.of(), null);
    }

    public boolean enabled() {
        return status != Status.DISABLED;
    }
}
