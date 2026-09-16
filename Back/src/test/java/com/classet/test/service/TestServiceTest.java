package com.classet.test.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.classet.global.exception.BusinessException;
import com.classet.global.exception.CommonErrorCode;
import com.classet.test.asset.KnowledgeRule;
import com.classet.test.asset.QuestionData.Question;
import com.classet.test.asset.QuestionType;
import com.classet.test.asset.TendencyRule;
import com.classet.test.dto.TestContentResponse;
import com.classet.test.dto.TestResultRequest;
import com.classet.test.dto.TestResultRequest.Answer;
import com.classet.test.dto.TestResultResponse;
import com.classet.test.exception.TestErrorCode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.core.io.ClassPathResource;

class TestServiceTest {

    private AssessmentDataStore store;
    private TestService service;

    @BeforeEach
    void setUp() {
        store = new AssessmentDataStore(
                new ObjectMapper(),
                new ClassPathResource("data/assessment/question.json"),
                new ClassPathResource("data/assessment/result.json"));
        service = new TestService(store);
    }

    @Test
    void returnsV4ContentInFixedOrderWithoutInternalRules() {
        TestContentResponse response = service.getContent();

        assertThat(response.getContentVersion()).isEqualTo("v4");
        assertThat(response.getQuestions())
                .extracting("id")
                .containsExactly(
                        "TQ-01", "TQ-02", "KQ-01", "TQ-03", "KQ-02", "TQ-04",
                        "TQ-05", "KQ-03", "TQ-06", "TQ-07", "KQ-04", "TQ-08");
        assertThat(response.getQuestions().getFirst().getScene())
                .isEqualTo("100만 원의 두 가지 미래");
        assertThat(response.getQuestions().getFirst().getResponses())
                .allSatisfy(choice -> assertThat(choice.isPinnedLast()).isFalse());
        assertThat(response.getQuestions().get(2).getResponses())
                .filteredOn(TestContentResponse.Choice::isPinnedLast)
                .extracting("id")
                .containsExactly("KQ-01-R04");
    }

    @ParameterizedTest
    @CsvSource({
            "0, CONSERVATIVE, 안정추구형 거북이", "2, CONSERVATIVE, 안정추구형 거북이",
            "3, MODERATE, 위험중립형 햄스터", "4, MODERATE, 위험중립형 햄스터",
            "5, GROWTH, 적극투자형 유인원", "6, GROWTH, 적극투자형 유인원",
            "7, AGGRESSIVE, 공격투자형 황소", "8, AGGRESSIVE, 공격투자형 황소"
    })
    void selectsTendencyResultAtEveryRangeBoundary(
            int score,
            String expectedType,
            String expectedName
    ) {
        TestResultResponse response = service.calculateResult(requestFor(score, 4));

        assertThat(response.getTendency().getType()).isEqualTo(expectedType);
        assertThat(response.getTendency().getName()).isEqualTo(expectedName);
    }

    @ParameterizedTest
    @CsvSource({"0", "1", "2", "3", "4"})
    void returnsKnowledgeCorrectCountWithoutCreatingALevel(int correctCount) {
        TestResultResponse response = service.calculateResult(requestFor(0, correctCount));

        assertThat(response.getKnowledge().getCorrectCount()).isEqualTo(correctCount);
        assertThat(response.getKnowledge().getTotalCount()).isEqualTo(4);
    }

    @Test
    void returnsFourJourneySummariesInContractOrder() {
        TestResultResponse response = service.calculateResult(requestFor(8, 4));

        assertThat(response.getJourneySummaries())
                .extracting(TestResultResponse.JourneySummary::getQuestionId)
                .containsExactly("TQ-01", "TQ-04", "TQ-06", "TQ-08");
        assertThat(response.getJourneySummaries())
                .extracting(TestResultResponse.JourneySummary::getText)
                .containsExactly(
                        "첫 선택에서는 손실 가능성과 더 큰 성장을 함께 받아들였고",
                        "15% 하락에서는 추가 하락과 회복 가능성을 함께 받아들였고",
                        "회복 가능성을 보고 나눠서 더 넣었고",
                        "마지막에는 불확실해도 새로운 기회를 찾는 길을 골랐어요");
    }

    @Test
    void allCorrectProducesNoUnfamiliarConcepts() {
        TestResultResponse response = service.calculateResult(requestFor(0, 4));

        assertThat(response.getUnfamiliarConcepts()).isEmpty();
    }

    @Test
    void allWrongProducesEveryUnfamiliarConceptInQuestionOrder() {
        TestResultResponse response = service.calculateResult(requestFor(0, 0));

        assertThat(response.getUnfamiliarConcepts())
                .extracting(TestResultResponse.UnfamiliarConcept::getPageId)
                .containsExactly("C1-07", "C1-02", "C1-25", "C1-15");
    }

    @Test
    void requestOrderDoesNotChangeAnyResultField() {
        TestResultRequest original = requestFor(4, 2);
        List<Answer> reversedAnswers = new ArrayList<>(original.getAnswers());
        Collections.reverse(reversedAnswers);

        TestResultResponse originalResult = service.calculateResult(original);
        TestResultResponse reversedResult = service.calculateResult(
                new TestResultRequest("v4", reversedAnswers));

        assertThat(reversedResult).usingRecursiveComparison().isEqualTo(originalResult);
    }

    @Test
    void rejectsDifferentContentVersionAsConflict() {
        TestResultRequest request = requestFor(0, 4);

        assertThatThrownBy(() -> service.calculateResult(
                new TestResultRequest("v3", request.getAnswers())))
                .isInstanceOf(BusinessException.class)
                .satisfies(exception -> assertThat(((BusinessException) exception).getErrorCode())
                        .isEqualTo(TestErrorCode.CONTENT_VERSION_MISMATCH));
    }

    @Test
    void rejectsBlankContentVersionAsInvalidRequest() {
        TestResultRequest request = requestFor(0, 4);

        assertInvalid(new TestResultRequest(" ", request.getAnswers()));
    }

    @Test
    void validatesAnswerCountFromCurrentJson() {
        TestResultRequest valid = requestFor(0, 4);
        assertThat(valid.getAnswers()).hasSize(12);

        List<Answer> missing = new ArrayList<>(valid.getAnswers());
        missing.removeLast();
        assertInvalid(new TestResultRequest("v4", missing));
    }

    @Test
    void rejectsDuplicateQuestionId() {
        List<Answer> answers = new ArrayList<>(requestFor(0, 4).getAnswers());
        Answer first = answers.getFirst();
        answers.set(answers.size() - 1,
                new Answer(first.getQuestionId(), first.getResponseId()));

        assertInvalid(new TestResultRequest("v4", answers));
    }

    @Test
    void rejectsUnknownQuestionId() {
        List<Answer> answers = new ArrayList<>(requestFor(0, 4).getAnswers());
        answers.set(0, new Answer("UNKNOWN", "UNKNOWN-R01"));

        assertInvalid(new TestResultRequest("v4", answers));
    }

    @Test
    void rejectsResponseBelongingToAnotherQuestion() {
        List<Answer> answers = new ArrayList<>(requestFor(0, 4).getAnswers());
        answers.set(0, new Answer(
                answers.get(0).getQuestionId(), answers.get(1).getResponseId()));

        assertInvalid(new TestResultRequest("v4", answers));
    }

    @Test
    void rejectsUnknownResponseId() {
        List<Answer> answers = new ArrayList<>(requestFor(0, 4).getAnswers());
        answers.set(0, new Answer(answers.get(0).getQuestionId(), "UNKNOWN"));

        assertInvalid(new TestResultRequest("v4", answers));
    }

    private TestResultRequest requestFor(int tendencyScore, int correctKnowledgeCount) {
        Map<String, String> tendencyResponses = tendencyResponsesForScore(tendencyScore);
        int remainingCorrect = correctKnowledgeCount;
        List<Answer> answers = new ArrayList<>();

        for (Question question : store.questions()) {
            if (question.type() == QuestionType.TENDENCY) {
                answers.add(new Answer(question.id(), tendencyResponses.get(question.id())));
                continue;
            }

            KnowledgeRule rule = store.knowledgeRuleMap().get(question.id());
            String responseId;
            if (remainingCorrect > 0) {
                responseId = rule.correctResponseId();
                remainingCorrect--;
            } else {
                responseId = question.responses().stream()
                        .map(choice -> choice.id())
                        .filter(id -> !id.equals(rule.correctResponseId()))
                        .findFirst()
                        .orElseThrow();
            }
            answers.add(new Answer(question.id(), responseId));
        }
        return new TestResultRequest("v4", answers);
    }

    private Map<String, String> tendencyResponsesForScore(int targetScore) {
        List<Question> questions = store.questions().stream()
                .filter(question -> question.type() == QuestionType.TENDENCY)
                .toList();
        Map<String, String> selected = new LinkedHashMap<>();
        if (!selectResponses(questions, 0, targetScore, selected)) {
            throw new IllegalArgumentException("테스트 데이터로 만들 수 없는 성향 점수: " + targetScore);
        }
        return selected;
    }

    private boolean selectResponses(
            List<Question> questions,
            int index,
            int remainingScore,
            Map<String, String> selected
    ) {
        if (index == questions.size()) {
            return remainingScore == 0;
        }

        Question question = questions.get(index);
        TendencyRule rule = store.tendencyRuleMap().get(question.id());
        for (var response : question.responses()) {
            int score = rule.scores().get(response.id());
            selected.put(question.id(), response.id());
            if (selectResponses(questions, index + 1, remainingScore - score, selected)) {
                return true;
            }
        }
        selected.remove(question.id());
        return false;
    }

    private void assertInvalid(TestResultRequest request) {
        assertThatThrownBy(() -> service.calculateResult(request))
                .isInstanceOf(BusinessException.class)
                .satisfies(exception -> assertThat(((BusinessException) exception).getErrorCode())
                        .isEqualTo(CommonErrorCode.INVALID_REQUEST));
    }
}
