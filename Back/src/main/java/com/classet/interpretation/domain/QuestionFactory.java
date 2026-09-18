package com.classet.interpretation.domain;

import com.classet.interpretation.dto.ResultInterpretationResponse.Choice;
import com.classet.interpretation.dto.ResultInterpretationResponse.Explanation;
import com.classet.interpretation.dto.ResultInterpretationResponse.Question;
import java.util.ArrayList;
import java.util.List;

/**
 * 범위마다 채점하지 않는 성찰 질문을 만든다.
 *
 * <p>모든 선택지는 설명으로 이어진다. 선택지는 어떤 개념을 먼저 보여줄지만 바꾸고, "잘 모르겠어요"는
 * 첫 개념의 더 쉬운 설명으로 간다. 설명을 먼저 보고 싶으면 질문을 건너뛸 수 있다.
 */
public final class QuestionFactory {

    public static final String QUESTION_ID = "Q.EXPECTATION";
    private static final List<String> BIGGER_FIRST = List.of(
            "C.WEIGHT_AMPLIFIES", "C.MDD_DEFINITION", "C.PATH_DEPENDENCE");
    private static final List<String> UNEXPECTED_FIRST = List.of(
            "C.DIVERSIFICATION_OFFSET", "C.CORRELATION_UNSTABLE", "C.RATE_BOND_PRICE", "C.GOLD_ROLE");

    public Question question(ScopeFacts facts, List<Explanation> explanations) {
        List<String> conceptIds = explanations.stream().map(Explanation::conceptId).toList();
        String text = facts.isOverview()
                ? "이 전략의 전체 결과는 예상했던 것과 비슷했나요?"
                : "이 구간의 결과는 예상했던 것과 비슷했나요?";
        List<String> first = conceptIds.isEmpty() ? List.of() : List.of(conceptIds.getFirst());
        return new Question(QUESTION_ID, text, List.of(
                new Choice("EXPECTED", "예상했던 결과예요", conceptIds, false),
                new Choice("BIGGER_THAN_EXPECTED", "예상보다 움직임이 컸어요", preferred(conceptIds, BIGGER_FIRST), false),
                new Choice("UNEXPECTED", "예상과 달랐어요", preferred(conceptIds, UNEXPECTED_FIRST), false),
                new Choice("DONT_KNOW", "잘 모르겠어요", first, true),
                new Choice("EXPLAIN_FIRST", "설명 먼저 볼게요", conceptIds, false)));
    }

    /** 고른 개념 가운데 선호 순서에 있는 것을 앞으로 옮기고 나머지는 원래 순서를 지킨다. */
    static List<String> preferred(List<String> conceptIds, List<String> preferredOrder) {
        List<String> ordered = new ArrayList<>();
        preferredOrder.stream().filter(conceptIds::contains).forEach(ordered::add);
        conceptIds.stream().filter(id -> !ordered.contains(id)).forEach(ordered::add);
        return List.copyOf(ordered);
    }
}
