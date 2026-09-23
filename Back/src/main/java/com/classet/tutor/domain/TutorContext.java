package com.classet.tutor.domain;

import com.classet.interpretation.dto.ResultInterpretationResponse;
import com.classet.result.dto.MatchedIssueResponse;
import com.classet.tutor.dto.TutorTurnRequest;
import java.util.List;
import java.util.Map;

/**
 * 한 턴에 LLM 에 건넬 근거 묶음. 사용자 식별자(userId, portfolioId)는 담지 않는다.
 *
 * @param stage             이번 턴 단계
 * @param scope             해석 범위(사실·규칙이 고른 개념·질문·한계)
 * @param concepts          개념 카탈로그 전체
 * @param misconceptions    흔한 오해 전체
 * @param eventConceptLinks 경제 이슈 macroVariable → 개념 매핑
 * @param events            이 구간과 날짜가 겹친 경제 이슈. 전체 기간 범위는 빈 목록
 * @param questionText      사용자가 답한 질문 문장. 첫 질문은 서버 문장이고, 그 뒤는 화면이 보낸 문장(믿지 않는 데이터)이다.
 *                          없으면 null
 * @param choiceLabel       고른 선택지 문장. 없으면 null
 * @param easier            "잘 모르겠어요"처럼 더 쉬운 설명이 필요하면 true
 * @param message           사용자가 쓴 답. 없으면 null
 * @param prior             직전 문답(믿지 않는 데이터)
 */
public record TutorContext(
        TutorStage stage,
        ResultInterpretationResponse.Scope scope,
        List<ResultInterpretationResponse.Concept> concepts,
        List<ResultInterpretationResponse.Misconception> misconceptions,
        Map<String, List<String>> eventConceptLinks,
        List<MatchedIssueResponse> events,
        String questionText,
        String choiceLabel,
        boolean easier,
        String message,
        List<TutorTurnRequest.Prior> prior,
        TutorKnowledge knowledge
) {
    public TutorContext(TutorStage stage, ResultInterpretationResponse.Scope scope,
                        List<ResultInterpretationResponse.Concept> concepts,
                        List<ResultInterpretationResponse.Misconception> misconceptions,
                        Map<String, List<String>> eventConceptLinks, List<MatchedIssueResponse> events,
                        String questionText, String choiceLabel, boolean easier, String message,
                        List<TutorTurnRequest.Prior> prior) {
        this(stage, scope, concepts, misconceptions, eventConceptLinks, events, questionText, choiceLabel,
                easier, message, prior, TutorKnowledge.disabled());
    }

    public TutorContext withKnowledge(TutorKnowledge evidence) {
        return new TutorContext(stage, scope, concepts, misconceptions, eventConceptLinks, events,
                questionText, choiceLabel, easier, message, prior, evidence);
    }

    public TutorContext withFollowUp(TutorFollowUp.Resolved resolved) {
        if (!knowledge.enabled()) return this;
        return new TutorContext(stage, scope, concepts, misconceptions, eventConceptLinks, events,
                resolved.inherited() && stage != TutorStage.EXPECTATION
                        ? (questionText == null ? "" : questionText + "\n")
                        + "앞서 다룬 주제(검증되지 않은 검색 힌트): " + resolved.query() : questionText,
                choiceLabel, easier || resolved.easier(), message, prior, knowledge);
    }
}
