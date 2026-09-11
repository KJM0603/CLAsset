package com.classet.test.dto;

import java.util.List;
import lombok.Builder;
import lombok.Getter;

@Getter
@Builder
public class TestResultResponse {

    private final Tendency tendency;
    private final Knowledge knowledge;
    private final List<UnfamiliarConcept> unfamiliarConcepts;

    @Getter
    @Builder
    public static class Tendency {

        private final String type;
        private final String name;
        private final String subtitle;
        private final String description;
    }

    @Getter
    @Builder
    public static class Knowledge {

        private final String level;
        private final String text;
        private final String description;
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
