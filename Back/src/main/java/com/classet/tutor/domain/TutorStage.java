package com.classet.tutor.domain;

import java.util.Arrays;
import java.util.Optional;

/**
 * 튜터 대화 단계. 화면이 보낸 질문 ID로 이번 턴의 할 일과 다음 질문 ID를 정한다.
 *
 * <p>예상 질문에 답 → 개념 설명과 확인 질문 → 확인 답에 피드백과 정리 요청 → 정리에 피드백 → 자유 질문.
 */
public enum TutorStage {
    EXPECTATION("Q.EXPECTATION", "EXPECTATION_FEEDBACK", "Q.CHECK"),
    CHECK("Q.CHECK", "CHECK_FEEDBACK", "Q.SUMMARY"),
    SUMMARY("Q.SUMMARY", "SUMMARY_FEEDBACK", "Q.FREE"),
    FREE("Q.FREE", "FREE_QUESTION", "Q.FREE");

    private final String questionId;
    private final String task;
    private final String nextQuestionId;

    TutorStage(String questionId, String task, String nextQuestionId) {
        this.questionId = questionId;
        this.task = task;
        this.nextQuestionId = nextQuestionId;
    }

    public static Optional<TutorStage> fromQuestionId(String questionId) {
        return Arrays.stream(values()).filter(stage -> stage.questionId.equals(questionId)).findFirst();
    }

    public String questionId() {
        return questionId;
    }

    public String task() {
        return task;
    }

    public String nextQuestionId() {
        return nextQuestionId;
    }
}
