package com.classet.test.dto;

import java.util.List;
import lombok.Builder;
import lombok.Getter;

@Getter
@Builder
public class TestResultResponse {

    private final String contentVersion;
    private final Tendency tendency;
    private final List<JourneySummary> journeySummaries;
    private final Knowledge knowledge;
    private final List<UnfamiliarConcept> unfamiliarConcepts;

    @Getter
    @Builder
    public static class Tendency {

        private final String type;
        private final String name;
        private final String description;
    }

    @Getter
    @Builder
    public static class JourneySummary {

        private final String questionId;
        private final String text;
    }

    @Getter
    @Builder
    public static class Knowledge {

        private final int correctCount;
        private final int totalCount;
    }

    @Getter
    @Builder
    public static class UnfamiliarConcept {

        private final String conceptTag;
        private final int chapter;
        private final int bundle;
        private final String pageId;
    }
}
