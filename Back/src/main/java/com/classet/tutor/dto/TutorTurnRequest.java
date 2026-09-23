package com.classet.tutor.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.util.List;

/**
 * AI 튜터 한 턴 요청. 서버는 대화를 저장하지 않으므로 지금 답하는 질문 문장과 직전 문답은 화면이 보낸다.
 *
 * @param portfolioId  해석할 원본 Portfolio ID
 * @param scopeId      {@code P} 또는 {@code I1}~{@code I3}
 * @param questionId   답하는 질문 ID ({@code Q.EXPECTATION}, {@code Q.CHECK}, {@code Q.SUMMARY}, {@code Q.FREE})
 * @param questionText 화면에 보인 질문 문장. {@code Q.EXPECTATION}은 서버 문장을 쓰므로 무시하고,
 *                     그 밖의 질문에서는 믿지 않는 데이터로만 다룬다
 * @param choiceId     성찰 질문 선택지 ID. {@code Q.EXPECTATION}에서만 쓴다
 * @param message      사용자가 직접 쓴 답이나 누른 칩 문장. {@code choiceId}와 둘 중 하나는 있어야 한다
 * @param prior        직전 문답 최대 두 개. 서버는 믿지 않는 데이터로만 다룬다
 */
public record TutorTurnRequest(
        @NotNull @Positive Long portfolioId,
        @NotNull @Pattern(regexp = "P|I[1-3]") String scopeId,
        @NotBlank @Size(max = 40) String questionId,
        @Size(max = MAX_QUESTION_LENGTH) String questionText,
        @Size(max = 40) String choiceId,
        @Size(max = MAX_MESSAGE_LENGTH) String message,
        @Size(max = 2) List<@NotNull @Valid Prior> prior,
        @Size(max = MAX_MESSAGE_LENGTH) String searchTopic
) {
    public TutorTurnRequest(Long portfolioId, String scopeId, String questionId, String questionText,
                            String choiceId, String message, List<Prior> prior) {
        this(portfolioId, scopeId, questionId, questionText, choiceId, message, prior, null);
    }

    public static final int MAX_QUESTION_LENGTH = 300;
    public static final int MAX_MESSAGE_LENGTH = 500;

    /** 직전 문답. */
    public record Prior(@Size(max = MAX_QUESTION_LENGTH) String tutorQuestion,
                        @Size(max = MAX_MESSAGE_LENGTH) String userAnswer) {
    }
}
