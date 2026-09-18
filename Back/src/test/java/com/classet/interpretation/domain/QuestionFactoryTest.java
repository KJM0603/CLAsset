package com.classet.interpretation.domain;

import static org.assertj.core.api.Assertions.assertThat;

import com.classet.interpretation.dto.ResultInterpretationResponse.Choice;
import com.classet.interpretation.dto.ResultInterpretationResponse.Explanation;
import com.classet.interpretation.dto.ResultInterpretationResponse.Question;
import java.math.BigDecimal;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class QuestionFactoryTest {

    private final QuestionFactory factory = new QuestionFactory();

    @Test
    void offersFiveUnscoredChoicesIncludingDontKnowAndExplainFirst() {
        Question question = factory.question(scope("I1"),
                explanations("C.MDD_DEFINITION", "C.DIVERSIFICATION_OFFSET", "C.WEIGHT_AMPLIFIES"));

        assertThat(question.id()).isEqualTo("Q.EXPECTATION");
        assertThat(question.text()).contains("구간");
        assertThat(question.choices()).extracting(Choice::id).containsExactly(
                "EXPECTED", "BIGGER_THAN_EXPECTED", "UNEXPECTED", "DONT_KNOW", "EXPLAIN_FIRST");
    }

    @Test
    void dontKnowShowsOnlyTheFirstConceptInEasierWords() {
        Question question = factory.question(scope("I1"),
                explanations("C.MDD_DEFINITION", "C.DIVERSIFICATION_OFFSET"));

        Choice dontKnow = choice(question, "DONT_KNOW");
        assertThat(dontKnow.easier()).isTrue();
        assertThat(dontKnow.followUpConceptIds()).containsExactly("C.MDD_DEFINITION");
        assertThat(question.choices()).filteredOn(choice -> !choice.id().equals("DONT_KNOW"))
                .allSatisfy(choice -> assertThat(choice.easier()).isFalse());
    }

    @Test
    void choicesReorderConceptsButNeverDropThem() {
        Question question = factory.question(scope("I1"),
                explanations("C.MDD_DEFINITION", "C.DIVERSIFICATION_OFFSET", "C.WEIGHT_AMPLIFIES"));

        assertThat(choice(question, "BIGGER_THAN_EXPECTED").followUpConceptIds()).containsExactly(
                "C.WEIGHT_AMPLIFIES", "C.MDD_DEFINITION", "C.DIVERSIFICATION_OFFSET");
        assertThat(choice(question, "UNEXPECTED").followUpConceptIds()).containsExactly(
                "C.DIVERSIFICATION_OFFSET", "C.MDD_DEFINITION", "C.WEIGHT_AMPLIFIES");
        assertThat(choice(question, "EXPLAIN_FIRST").followUpConceptIds()).containsExactly(
                "C.MDD_DEFINITION", "C.DIVERSIFICATION_OFFSET", "C.WEIGHT_AMPLIFIES");
    }

    @Test
    void overviewAsksAboutTheWholeStrategy() {
        Question question = factory.question(scope("P"), explanations("C.RETURN_VS_MDD"));

        assertThat(question.text()).contains("전체");
    }

    @Test
    void wordingNeverGradesTheLearner() {
        Question question = factory.question(scope("I2"), explanations("C.CONTRIBUTION"));

        assertThat(question.text()).doesNotContainPattern("정답|오답|틀렸|맞았|점수");
        assertThat(question.choices()).allSatisfy(choice ->
                assertThat(choice.label()).doesNotContainPattern("정답|오답|틀렸|맞았|점수"));
    }

    @Test
    void emptyExplanationsGiveEmptyFollowUps() {
        Question question = factory.question(scope("I1"), List.of());

        assertThat(question.choices()).allSatisfy(choice -> assertThat(choice.followUpConceptIds()).isEmpty());
    }

    private static ScopeFacts scope(String scopeId) {
        return new ScopeFacts(scopeId, BigDecimal.ONE, null, Map.of(), null, null, List.of());
    }

    private static List<Explanation> explanations(String... conceptIds) {
        return Arrays.stream(conceptIds).map(id -> new Explanation("R", id, List.of())).toList();
    }

    private static Choice choice(Question question, String id) {
        return question.choices().stream().filter(choice -> choice.id().equals(id)).findFirst().orElseThrow();
    }
}
