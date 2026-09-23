package com.classet.tutor.domain;

import static org.assertj.core.api.Assertions.assertThat;

import com.classet.tutor.domain.TutorModelOutput.CheckQuestion;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.function.UnaryOperator;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

class TutorOutputValidatorTest {

    private static final TutorOutputValidator.Allowed ALLOWED = new TutorOutputValidator.Allowed(
            Set.of("I1.RETURN", "I1.ASSET.BOND.RETURN"), Set.of(12L),
            Set.of("C.RATE_BOND_PRICE", "C.MDD_DEFINITION"), Set.of("M.BOND_SAFE_PRINCIPAL"));
    private static final String EXPLANATION = "이 구간 채권 자체의 수익률은 {{I1.ASSET.BOND.RETURN}}였어요. "
            + "시장금리가 오르면 기존 채권 가격은 대체로 내려가는 방향으로 작용할 수 있어요.";

    private final TutorOutputValidator validator = new TutorOutputValidator();

    @Test
    void acceptsAGroundedHedgedAnswer() {
        assertThat(validator.validate(valid(), ALLOWED)).isEmpty();
    }

    @ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings = {
            "이 값만으로 실제 경로의 최대 낙폭을 말할 수는 없어요.",
            "이 값만으로 실제 경로의 최대 낙폭을 말할 수 없어요.",
            "손실을 모두 막을 수는 있어도 보장하지는 않아요."})
    void recognizesKoreanQualifiedAndNegativeModalPhrases(String text) {
        assertThat(validator.validate(explanation(valid(), text), ALLOWED)).doesNotContain("explanation:NOT_HEDGED");
    }

    @Test
    void negativeModalDoesNotBypassCausalOrMetricGuards() {
        assertThat(validator.validate(explanation(valid(), "금리 때문에 떨어졌다고 말할 수는 없어요."), ALLOWED))
                .contains("explanation:CAUSAL_ASSERTION");
        assertThat(validator.validate(explanation(valid(), "이 전략의 변동성이 더 작다고 볼 수는 없어요."), ALLOWED))
                .contains("explanation:UNCOMPUTED_METRIC");
    }

    @Test
    void missingOutputIsRejected() {
        assertThat(validator.validate(null, ALLOWED)).containsExactly("OUTPUT_MISSING");
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("violations")
    void rejectsOutputThatBreaksARule(String expectedCode, UnaryOperator<TutorModelOutput> change) {
        assertThat(validator.validate(change.apply(valid()), ALLOWED))
                .anySatisfy(code -> assertThat(code).endsWith(expectedCode));
    }

    @Test
    void shortAbbreviationsAreNotMistakenForInternalIds() {
        TutorModelOutput output = explanation(valid(), "P.E 나 M.A 같은 약어는 이 결과에서 계산하지 않았을 수 있어요.");

        assertThat(validator.validate(output, ALLOWED)).isEmpty();
    }

    @Test
    void sayingSomethingCannotBeKnownExactlyIsNotGrading() {
        TutorModelOutput output = feedback(valid(), "이 결과만으로 원인을 정확히 알 수는 없어요.");

        assertThat(validator.validate(output, ALLOWED)).isEmpty();
    }


    @Test
    void keepsOnlyTheFirstThreeChips() {
        TutorModelOutput output = question(valid(), "무엇이 달라질 수 있을까요?", List.of("가", "나", "다", "라", "마"));

        TutorModelOutput usable = validator.withUsableChips(output);

        assertThat(usable.checkQuestion().chips()).containsExactly("가", "나", "다");
        assertThat(usable.checkQuestion().text()).isEqualTo("무엇이 달라질 수 있을까요?");
        assertThat(validator.validate(usable, ALLOWED)).isEmpty();
    }

    @Test
    void dropsOnlyTheChipsThatBreakARule() {
        TutorModelOutput output = question(valid(), "무엇이 달라질 수 있을까요?", Arrays.asList(
                "세 번째 답 3", null, "오를 수 있어요", "아주 길게 쓴 답 예시가 스물네 글자를 넘어가면 안 돼요",
                "매‍수", "비중을 늘리세요", "오를 수 있어요", "잘 모르겠어요"));

        assertThat(validator.withUsableChips(output).checkQuestion().chips())
                .containsExactly("오를 수 있어요", "잘 모르겠어요");
    }

    @Test
    void leavesDontKnowWhenNoChipIsUsable() {
        TutorModelOutput noneUsable = question(valid(), "무엇이 달라질 수 있을까요?", List.of("정답은 3", " "));
        TutorModelOutput missing = question(valid(), "무엇이 달라질 수 있을까요?", null);

        assertThat(validator.withUsableChips(noneUsable).checkQuestion().chips())
                .containsExactly(TutorOutputValidator.DONT_KNOW_CHIP);
        assertThat(validator.withUsableChips(missing).checkQuestion().chips())
                .containsExactly(TutorOutputValidator.DONT_KNOW_CHIP);
    }

    @Test
    void outputWithoutAQuestionIsLeftForValidationToReject() {
        TutorModelOutput output = new TutorModelOutput("ANSWER", "NONE", List.of(), List.of(), List.of(), List.of(),
                "좋아요.", EXPLANATION, null, null);

        assertThat(validator.withUsableChips(output)).isSameAs(output);
        assertThat(validator.withUsableChips(null)).isNull();
    }

    static Stream<Arguments> violations() {
        return Stream.of(
                violation("INTERNAL_ID", output -> explanation(output,
                        "이 내용은 금리와 채권 가격 개념(C.RATE_BOND_PRICE)으로 이해할 수 있어요.")),
                violation("INTERNAL_ID", output -> feedback(output, "I1.RETURN 값을 같이 볼 수 있어요.")),
                violation("INTERNAL_ID", output -> explanation(output, "M.BOND_SAFE_PRINCIPAL 같은 오해일 수 있어요.")),
                violation("INTERNAL_ID", output -> question(output, "Q.CHECK 로 넘어가 볼 수 있을까요?",
                        List.of("잘 모르겠어요"))),
                violation("DIGIT", output -> explanation(output, "채권이 3% 떨어졌을 수 있어요.")),
                violation("DIGIT", output -> explanation(output, "채권이 ３배 떨어질 수 있어요.")),
                violation("DIGIT", output -> explanation(output, "채권이 ③배 떨어질 수 있어요.")),
                violation("DIGIT", output -> explanation(output, "채권이 ²배 떨어질 수 있어요.")),
                violation("DIGIT", output -> explanation(output, "채권이 ٣배 떨어질 수 있어요.")),
                violation("INVISIBLE", output -> feedback(output, "지금 매​수하​라는 뜻이에요.")),
                violation("INVISIBLE", output -> question(output, "무엇이 달라질 수 있을까요?", List.of("매‍수"))),
                violation("UNKNOWN_PLACEHOLDER", output -> explanation(output, "수익률은 {{P.RETURN}}일 수 있어요.")),
                violation("UNKNOWN_FACT_REF", output -> refs(output, List.of("P.RETURN"), List.of(12L), List.of("C.RATE_BOND_PRICE"))),
                violation("UNKNOWN_ISSUE_REF", output -> refs(output, List.of(), List.of(99L), List.of())),
                violation("UNKNOWN_CONCEPT_REF", output -> refs(output, List.of(), List.of(), List.of("C.NOPE"))),
                violation("UNKNOWN_MISCONCEPTION_REF", output -> misconceptions(output, List.of("M.NOPE"))),
                violation("TOO_LONG", output -> explanation(output, "가능".repeat(200))),
                violation("NOT_HEDGED", output -> explanation(output, "시장금리가 오르면 기존 채권 가격은 내려가요.")),
                violation("MARKUP", output -> explanation(output, "자세한 건 https://example.com 에서 볼 수 있어요.")),
                violation("GRADING", output -> feedback(output, "정확합니다! 좋은 생각이에요.")),
                violation("GRADING", output -> feedback(output, "금리와 채권 가격의 관계를 정확히 연결했어요.")),
                violation("GRADING", output -> feedback(output, "핵심을 정확하게 짚었어요.")),
                violation("CAUSAL_ASSERTION", output -> explanation(output, "금리 때문에 채권이 떨어졌을 수 있어요.")),
                violation("ALLOCATION_ADVICE", output -> explanation(output, "채권 비중을 줄이는 게 좋을 수 있어요.")),
                violation("UNCOMPUTED_METRIC", output -> explanation(output, "낙폭이 작으면 변동성도 작을 수 있어요.")),
                violation("HINDSIGHT", output -> feedback(output, "채권을 덜 담았어야 했어요.")),
                violation("HINDSIGHT", output -> feedback(output, "비중을 바꿨더라면 달랐겠네요.")),
                violation("GENERALIZATION", output -> explanation(output, "다음에도 금이 버틸 수 있어요.")),
                violation("SUITABILITY_LABEL", output -> feedback(output, "안정형 투자자다운 선택이에요.")),
                violation("DETERMINISTIC_CAUSALITY", output -> explanation(output, "이 사건이 유일한 원인일 수 있어요.")),
                violation("INVESTMENT_RECOMMENDATION", output -> feedback(output, "지금 매수하라는 신호예요.")),
                violation("FUTURE_RETURN_CLAIM", output -> explanation(output, "금은 반드시 오를 것이다 라고 볼 수 있어요.")),
                violation("COUNT", output -> question(output, "무엇이 달라질 수 있을까요?", List.of("가", "나", "다", "라"))),
                violation("LENGTH", output -> question(output, "무엇이 달라질 수 있을까요?",
                        List.of("아주 길게 쓴 답 예시가 스물네 글자를 넘어가면 안 돼요"))),
                violation("DIGIT", output -> question(output, "무엇이 달라질 수 있을까요?", List.of("세 번째 답 3"))),
                violation("EMPTY", output -> question(output, " ", List.of("잘 모르겠어요"))),
                violation("EMPTY", output -> feedback(output, "")),
                violation("MISSING", output -> new TutorModelOutput(output.intent(), output.userClaimType(),
                        output.factRefs(), output.issueRefs(), output.conceptRefs(), output.misconceptionRefs(),
                        output.feedback(), output.explanation(), output.limit(), null)));
    }

    private static Arguments violation(String code, UnaryOperator<TutorModelOutput> change) {
        return Arguments.of(code, change);
    }

    private static TutorModelOutput valid() {
        return new TutorModelOutput("ANSWER", "CAUSAL_GUESS", List.of("I1.ASSET.BOND.RETURN"), List.of(12L),
                List.of("C.RATE_BOND_PRICE"), List.of("M.BOND_SAFE_PRINCIPAL"),
                "금리를 떠올린 점이 좋아요. 가능한 설명 중 하나예요.", EXPLANATION,
                "이 결과만으로 금리 때문이라고 확인할 수는 없어요.",
                new CheckQuestion("금리가 내려가면 기존 채권 가격은 어느 쪽으로 움직일 수 있을까요?",
                        List.of("오를 수 있어요", "잘 모르겠어요")));
    }

    private static TutorModelOutput explanation(TutorModelOutput o, String explanation) {
        return new TutorModelOutput(o.intent(), o.userClaimType(), o.factRefs(), o.issueRefs(), o.conceptRefs(),
                o.misconceptionRefs(), o.feedback(), explanation, o.limit(), o.checkQuestion());
    }

    private static TutorModelOutput feedback(TutorModelOutput o, String feedback) {
        return new TutorModelOutput(o.intent(), o.userClaimType(), o.factRefs(), o.issueRefs(), o.conceptRefs(),
                o.misconceptionRefs(), feedback, o.explanation(), o.limit(), o.checkQuestion());
    }

    private static TutorModelOutput refs(TutorModelOutput o, List<String> facts, List<Long> issues, List<String> concepts) {
        return new TutorModelOutput(o.intent(), o.userClaimType(), facts, issues, concepts, o.misconceptionRefs(),
                o.feedback(), o.explanation(), o.limit(), o.checkQuestion());
    }

    private static TutorModelOutput misconceptions(TutorModelOutput o, List<String> misconceptions) {
        return new TutorModelOutput(o.intent(), o.userClaimType(), o.factRefs(), o.issueRefs(), o.conceptRefs(),
                misconceptions, o.feedback(), o.explanation(), o.limit(), o.checkQuestion());
    }

    private static TutorModelOutput question(TutorModelOutput o, String text, List<String> chips) {
        return new TutorModelOutput(o.intent(), o.userClaimType(), o.factRefs(), o.issueRefs(), o.conceptRefs(),
                o.misconceptionRefs(), o.feedback(), o.explanation(), o.limit(), new CheckQuestion(text, chips));
    }
}
