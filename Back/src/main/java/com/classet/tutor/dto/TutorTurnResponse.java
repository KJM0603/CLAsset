package com.classet.tutor.dto;

import java.util.List;

/**
 * AI 튜터 한 턴 응답. 숫자는 문장에 {@code {{factId}}}로만 들어 있고, 사실·사건·개념은 ID로 보낸다.
 * 화면은 이미 받아 둔 결과 해석 묶음과 경제 이슈 응답으로 숫자·출처·개념 카드를 그린다.
 *
 * @param turnId   턴 ID. 로그와 짝을 맞출 때 쓴다
 * @param source   답을 만든 방식
 * @param factIds  함께 보여줄 계산 사실 ID
 * @param issueIds 함께 보여줄 경제 이슈 ID (날짜가 겹친 사건)
 * @param notice   원인 단정을 막는 안내 등 서버가 붙인 고정 문장. 없으면 null
 */
public record TutorTurnResponse(
        String turnId,
        Source source,
        String scopeId,
        List<String> factIds,
        List<Long> issueIds,
        Explanation explanation,
        NextQuestion next,
        String notice,
        Knowledge knowledge,
        String searchTopic
) {
    public TutorTurnResponse(String turnId, Source source, String scopeId, List<String> factIds, List<Long> issueIds,
                             Explanation explanation, NextQuestion next, String notice, Knowledge knowledge) {
        this(turnId, source, scopeId, factIds, issueIds, explanation, next, notice, knowledge, null);
    }

    /** Echo the resolved query for further short follow-ups. It remains untrusted on the next request. */
    public TutorTurnResponse withSearchTopic(String topic) {
        return new TutorTurnResponse(turnId, source, scopeId, factIds, issueIds, explanation, next, notice,
                knowledge, topic == null || topic.isBlank() ? null : topic);
    }
    public TutorTurnResponse(String turnId, Source source, String scopeId, List<String> factIds, List<Long> issueIds,
                             Explanation explanation, NextQuestion next, String notice) {
        this(turnId, source, scopeId, factIds, issueIds, explanation, next, notice, null);
    }

    public record Knowledge(String status, String corpusVersion, String retrieverVersion, List<Reference> references) {
    }

    public record Reference(String id, String title, String limit, List<Citation> citations) {
    }

    /** URLs and titles are populated from the reviewed catalog, never the model. */
    public record Citation(String id, String title, String authority, String url) {
    }

    /** 답을 만든 방식. */
    public enum Source {
        /** 검증을 통과한 AI 답. */
        LLM,
        /** AI 호출이나 검증이 실패해 준비된 설명으로 대신한 답. */
        TEMPLATE_FALLBACK,
        /** 투자 조언 요청을 학습 쪽으로 돌린 준비된 답. */
        TEMPLATE_REDIRECT,
        /** 근거가 부족하거나 확인할 수 없어 확정 설명을 보류한다. */
        TEMPLATE_ABSTAIN,
        /** Reviewed passages, without model generation. */
        REVIEWED_MATERIAL,
        /** Deterministic explanation of the server-recorded execution policy. */
        SERVER_POLICY
    }

    /**
     * @param feedback         사용자 답에 대한 짧은 반응(채점하지 않는다)
     * @param body             가능한 설명
     * @param limit            이 설명의 한계
     * @param conceptIds       함께 보여줄 개념 카드
     * @param misconceptionIds 함께 보여줄 흔한 오해
     */
    public record Explanation(
            String feedback,
            String body,
            String limit,
            List<String> conceptIds,
            List<String> misconceptionIds
    ) {
    }

    /**
     * @param id    다음에 답할 질문 ID
     * @param chips 사용자가 누를 수 있는 짧은 답 예시(최대 세 개)
     */
    public record NextQuestion(String id, String text, List<String> chips) {
    }
}
