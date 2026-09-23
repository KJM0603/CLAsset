package com.classet.tutor.domain;

import java.util.List;

/**
 * LLM 이 스키마대로 돌려준 한 턴의 답. 화면에 내보내기 전에 {@link TutorOutputValidator}를 통과해야 한다.
 *
 * @param intent            {@code ANSWER} 또는 {@code OFF_TOPIC}
 * @param userClaimType     사용자 답의 분류 (NONE, CAUSAL_GUESS, MISCONCEPTION, DONT_KNOW, QUESTION, ADVICE_REQUEST)
 * @param factRefs          근거로 쓴 계산 사실 ID
 * @param issueRefs         언급한 경제 이슈 ID
 * @param conceptRefs       설명에 쓴 개념 ID
 * @param misconceptionRefs 사용자 답에서 보인 흔한 오해 ID
 */
public record TutorModelOutput(
        String intent,
        String userClaimType,
        List<String> factRefs,
        List<Long> issueRefs,
        List<String> conceptRefs,
        List<String> misconceptionRefs,
        String feedback,
        String explanation,
        String limit,
        CheckQuestion checkQuestion,
        List<String> knowledgeRefs,
        String evidenceStatus
) {

    /** Legacy v1 payload/fixtures. v2 validation rejects missing evidence fields. */
    public TutorModelOutput(String intent, String userClaimType, List<String> factRefs, List<Long> issueRefs,
                            List<String> conceptRefs, List<String> misconceptionRefs, String feedback,
                            String explanation, String limit, CheckQuestion checkQuestion) {
        this(intent, userClaimType, factRefs, issueRefs, conceptRefs, misconceptionRefs, feedback,
                explanation, limit, checkQuestion, List.of(), null);
    }

    public static final String ADVICE_REQUEST = "ADVICE_REQUEST";
    public static final String CAUSAL_GUESS = "CAUSAL_GUESS";

    /** 답 예시만 바꾼 새 답. 질문이 없으면 그대로 돌려준다. */
    public TutorModelOutput withChips(List<String> chips) {
        if (checkQuestion == null) {
            return this;
        }
        return new TutorModelOutput(intent, userClaimType, factRefs, issueRefs, conceptRefs, misconceptionRefs,
                feedback, explanation, limit, new CheckQuestion(checkQuestion.text(), List.copyOf(chips)),
                knowledgeRefs, evidenceStatus);
    }

    /** 다음 질문과 사용자가 누를 수 있는 짧은 답 예시. */
    public record CheckQuestion(String text, List<String> chips) {
    }
}
