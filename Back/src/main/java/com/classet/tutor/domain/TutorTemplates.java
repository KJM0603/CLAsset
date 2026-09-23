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

    /** A failed generated metric claim is discarded in full; only reviewed definitions are returned. */
    public Optional<TutorTurnResponse> reviewedMetricDefinition(String id, TutorContext context, List<String> violations) {
        if (violations.isEmpty() || violations.stream().anyMatch(code ->
                !code.endsWith(":UNCOMPUTED_METRIC") && !code.equals("explanation:NOT_HEDGED"))) {
            return Optional.empty();
        }
        String message = context.message();
        if (message == null || !message.contains("변동성")
                || !message.matches("(?s).*(뜻|의미|차이|구분|개념).*")
                || message.matches("(?s).*(수치|순위|얼마|가장|더 낮|더 높|더 작|더 크).*")) {
            return Optional.empty();
        }
        return context.knowledge().hits().stream().filter(hit -> hit.chunkId().equals("N09")).findFirst()
                .map(hit -> new TutorTurnResponse(id, Source.REVIEWED_MATERIAL, context.scope().scopeId(), List.of(), List.of(),
                        new TutorTurnResponse.Explanation("검수된 자료로 두 개념을 설명할게요.",
                                String.join(" ", TutorOutputValidator.VOLATILITY_DEFINITIONS), hit.limits(), List.of(), List.of()),
                        new TutorTurnResponse.NextQuestion("Q.FREE", "최대 낙폭과 변동성의 차이를 내 말로 설명해 볼까요?", List.of()),
                        null, new TutorTurnResponse.Knowledge("CITED", context.knowledge().corpusVersion(),
                        context.knowledge().retrieverVersion(), List.of(new TutorTurnResponse.Reference(hit.chunkId(),
                        hit.title(), hit.limits(), hit.sources().stream().map(s -> new TutorTurnResponse.Citation(
                        s.id(), s.title(), s.authority(), s.url())).toList())))));
    }

    /** Only server-owned execution metadata can reach this template; no model or user-supplied policy. */
    public TutorTurnResponse calculationPolicy(String id, TutorContext context) {
        var recorded = context.knowledge().versions().calculationPolicy();
        var policy = com.classet.result.dto.CalculationPolicyResponse.fromId(recorded.id());
        return new TutorTurnResponse(id, Source.SERVER_POLICY, context.scope().scopeId(), List.of(), List.of(),
                new TutorTurnResponse.Explanation("이 결과에 기록된 계산 기준이에요.",
                        String.join("\n", policy.details()), policy.limit(), List.of(), List.of()),
                new TutorTurnResponse.NextQuestion("Q.FREE", "다른 학습 개념도 궁금한가요?", List.of()), null,
                new TutorTurnResponse.Knowledge("SERVER_POLICY", null, null, List.of()));
    }

    public boolean hasRecordedPolicy(TutorContext context) {
        var versions = context.knowledge().versions();
        return context.knowledge().status() == TutorKnowledge.Status.KNOWN_GAP
                && versions != null && versions.calculationPolicy() != null
                && "RECORDED".equals(com.classet.result.dto.CalculationPolicyResponse
                        .fromId(versions.calculationPolicy().id()).status());
    }

    public TutorTurnResponse abstain(String turnId, TutorContext context, String status, String notice) {
        String body = "확인된 자료만으로는 이 질문을 충분히 설명하기 어려워요. 확인되지 않은 내용을 추측해서 답하지 않을게요.";
        if (context.knowledge().status() == TutorKnowledge.Status.KNOWN_GAP) {
            body = "이 실행에 배당·비용이 반영됐는지는 현재 근거로 확인할 수 없어요. 실행에 사용된 데이터와 계산 정책 확인이 필요해요.";
        }
        return new TutorTurnResponse(turnId, Source.TEMPLATE_ABSTAIN, context.scope().scopeId(),
                List.of(), List.of(), new TutorTurnResponse.Explanation("추가 확인이 필요해요.", body,
                "자료를 찾았더라도 질문의 모든 내용을 뒷받침하는 것은 아니에요.", List.of(), List.of()),
                new TutorTurnResponse.NextQuestion("Q.FREE", "지금 학습하는 개념의 의미부터 함께 살펴볼까요?",
                        List.of()), notice,
                new TutorTurnResponse.Knowledge(status, context.knowledge().corpusVersion(),
                        context.knowledge().retrieverVersion(), List.of()));
    }

    public TutorTurnResponse learningRedirect(String id, TutorContext context) {
        return new TutorTurnResponse(id, Source.TEMPLATE_REDIRECT, context.scope().scopeId(), List.of(), List.of(),
                new TutorTurnResponse.Explanation("투자 선택을 대신 정해 드릴 수는 없어요.",
                        "대신 지금 학습하는 개념과 판단할 때 살펴볼 조건을 설명해 드릴게요.",
                        context.scope().limits().getFirst(), List.of(), List.of()),
                new TutorTurnResponse.NextQuestion("Q.FREE", "어떤 개념이 궁금한가요?", List.of()), null);
    }

    public TutorTurnResponse learningSources(String id, TutorContext context) {
        var hits = context.knowledge().hits().stream().limit(3).toList();
        var references = hits.stream().map(hit -> new TutorTurnResponse.Reference(hit.chunkId(), hit.title(), hit.limits(),
                hit.sources().stream().map(s -> new TutorTurnResponse.Citation(s.id(),
                        "project_first_party".equals(s.authority()) ? "서비스 계산·학습 기준" : s.title(),
                        s.authority(), s.url())).toList())).toList();
        // A policy note can outrank a concrete disclosure. Keep each reviewed passage and its limits visible.
        String body = hits.size() == 1 ? hits.getFirst().body() : hits.stream()
                .map(hit -> hit.title() + "\n" + hit.body() + "\n적용 한계: " + hit.limits())
                .collect(java.util.stream.Collectors.joining("\n\n"));
        String limits = hits.size() == 1 ? hits.getFirst().limits() : "자료별 적용 한계를 함께 확인해 주세요.";
        return new TutorTurnResponse(id, Source.REVIEWED_MATERIAL, context.scope().scopeId(), List.of(), List.of(),
                new TutorTurnResponse.Explanation("질문과 관련된 학습 자료를 찾았어요.", body, limits,
                        List.of(), List.of()),
                new TutorTurnResponse.NextQuestion("Q.FREE", "다른 개념도 찾아볼까요?", List.of()),
                "선택 전에는 기준일 이전 자료와 기본 개념만 보여줘요. 검색된 자료가 질문 전체에 대한 답은 아닐 수 있어요.",
                new TutorTurnResponse.Knowledge("CITED", context.knowledge().corpusVersion(),
                        context.knowledge().retrieverVersion(), references));
    }

    public TutorTurnResponse beforeDecisionOutcome(String id, TutorContext context) {
        return new TutorTurnResponse(id, Source.TEMPLATE_ABSTAIN, context.scope().scopeId(), List.of(), List.of(),
                new TutorTurnResponse.Explanation("선택 이후의 결과는 아직 보여드리지 않아요.",
                        "지금은 당시 확인할 수 있었던 조건으로 전략을 생각해 보는 단계예요. 선택일 뒤의 실제 상승·하락이나 수익률은 전략을 실행한 뒤 결과 화면에서 확인할 수 있어요.",
                        "선택 전에는 기준일 이전 자료와 기본 개념만 안내해요.", List.of(), List.of()),
                new TutorTurnResponse.NextQuestion("Q.FREE", "선택 전에 살펴볼 위험이나 분산 개념이 궁금한가요?", List.of()),
                null, new TutorTurnResponse.Knowledge("BEFORE_DECISION", null, null, List.of()));
    }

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
