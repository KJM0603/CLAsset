package com.classet.tutor.learning;

import com.classet.learning.chapter2.dto.Chapter2PracticeRequest;
import com.classet.tutor.dto.TutorTurnRequest.Prior;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;

/** Only identifiers and calculation inputs are accepted; never browser-supplied facts or dates. */
public record LearningTutorRequest(
        @NotNull Mode mode,
        @Size(max = 80) String pageId,
        @Size(max = 80) String situation,
        @Valid Chapter2PracticeRequest practice,
        @Size(max = 80) String scenarioId,
        @Size(max = 80) String resultToken,
        @NotBlank @Size(max = 500) String message,
        @Size(max = 2) List<@NotNull @Valid Prior> prior,
        @Size(max = 500) String searchTopic) {
    public LearningTutorRequest(Mode mode, String pageId, String situation, Chapter2PracticeRequest practice,
                                String scenarioId, String resultToken, String message, List<Prior> prior) {
        this(mode, pageId, situation, practice, scenarioId, resultToken, message, prior, null);
    }
    public enum Mode { C1, C2_PRE, C2_RESULT, C3_PRE, C3_RESULT }
}
