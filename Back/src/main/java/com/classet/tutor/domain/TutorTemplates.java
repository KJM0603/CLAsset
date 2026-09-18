package com.classet.tutor.domain;

import com.classet.interpretation.dto.ResultInterpretationResponse;
import com.classet.tutor.dto.TutorTurnResponse;
import com.classet.tutor.dto.TutorTurnResponse.Source;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * LLM 없이 만드는 준비된 답. AI 호출이나 검증이 실패했을 때, 투자 조언 요청을 학습 쪽으로 돌릴 때 쓴다.
 * 문장은 검수한 개념 카드와 계산 사실 문장만 쓴다.
 */
public final class TutorTemplates {

    static final String FALLBACK_FEEDBACK = "지금은 AI 설명을 만들지 못해 준비된 설명으로 안내할게요.";
    static final String REDIRECT_FEEDBACK = "특정 종목을 사거나 팔지, 비중을 얼마로 둘지는 정해 드릴 수 없어요. "
            + "대신 이 결과가 어떻게 만들어졌는지 함께 읽어 볼 수 있어요.";
    static final String REDIRECT_BODY = "이 숫자가 어떤 자산에서 나왔는지부터 같이 살펴볼 수 있어요.";
    static final String REDIRECT_LIMIT = "과거 결과는 미래를 예측하거나 보장하지 않아요.";
    private static final Map<String, TutorTurnResponse.NextQuestion> NEXT_QUESTIONS = Map.of(
            "Q.CHECK", new TutorTurnResponse.NextQuestion("Q.CHECK",
                    "이 설명에서 새롭게 알게 된 점은 무엇인가요?", List.of("잘 모르겠어요", "쉬운 말로 다시 설명해 주세요")),
            "Q.SUMMARY", new TutorTurnResponse.NextQuestion("Q.SUMMARY",
                    "이 결과를 내 말로 한두 문장으로 정리해 볼까요?", List.of("잘 모르겠어요")),
            "Q.FREE", new TutorTurnResponse.NextQuestion("Q.FREE",
                    "더 궁금한 점이 있으면 물어보세요.", List.of("최대 낙폭이 무슨 뜻이에요?", "기여도는 어떻게 읽어요?")));
    private static final TutorTurnResponse.NextQuestion REDIRECT_NEXT = new TutorTurnResponse.NextQuestion(
            "Q.FREE", "이 결과에서 가장 궁금한 점은 무엇인가요?",
            List.of("가장 크게 끌어내린 자산이 궁금해요", "최대 낙폭이 무슨 뜻이에요?"));

    /** 이번 범위에서 규칙이 처음 고른 개념 카드로 답한다. 더 쉬운 설명을 원하면 쉬운 문장을 쓴다. */
    public TutorTurnResponse fallback(String turnId, TutorContext context, String notice) {
        ResultInterpretationResponse.Scope scope = context.scope();
        Optional<ResultInterpretationResponse.Explanation> first = scope.explanations().stream().findFirst();
        Optional<ResultInterpretationResponse.Concept> concept = first.flatMap(explanation -> context.concepts().stream()
                .filter(candidate -> candidate.id().equals(explanation.conceptId()))
                .findFirst());
        String body = concept.map(card -> context.easier() ? card.easierBody() : card.body()).orElse(null);
        String limit = concept.map(ResultInterpretationResponse.Concept::limit).orElse(scope.limits().getFirst());
        List<String> factIds = first.map(ResultInterpretationResponse.Explanation::reasonFactIds)
                .orElse(List.of(scope.keyFactId()));
        return new TutorTurnResponse(turnId, Source.TEMPLATE_FALLBACK, scope.scopeId(), factIds, List.of(),
                new TutorTurnResponse.Explanation(FALLBACK_FEEDBACK, body, limit,
                        concept.map(card -> List.of(card.id())).orElse(List.of()), scope.misconceptionIds()),
                NEXT_QUESTIONS.get(context.stage().nextQuestionId()), notice);
    }

    /** 투자 조언 요청에는 정해 줄 수 없다고 말하고 이 결과의 핵심 숫자부터 함께 읽자고 돌린다. */
    public TutorTurnResponse redirect(String turnId, TutorContext context, String notice) {
        ResultInterpretationResponse.Scope scope = context.scope();
        Optional<ResultInterpretationResponse.Fact> key = scope.facts().stream()
                .filter(fact -> fact.id().equals(scope.keyFactId()))
                .findFirst();
        String body = key.map(fact -> fact.text() + " " + REDIRECT_BODY).orElse(REDIRECT_BODY);
        return new TutorTurnResponse(turnId, Source.TEMPLATE_REDIRECT, scope.scopeId(),
                key.map(fact -> List.of(fact.id())).orElse(List.of()), List.of(),
                new TutorTurnResponse.Explanation(REDIRECT_FEEDBACK, body, REDIRECT_LIMIT, List.of(), List.of()),
                REDIRECT_NEXT, notice);
    }
}
