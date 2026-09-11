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
    void returnsContentInJsonOrderWithoutInternalRules() {
        TestContentResponse response = service.getContent();

        assertThat(response.getQuestions())
                .extracting("id")
                .containsExactlyElementsOf(store.questions().stream().map(Question::id).toList());
        assertThat(response.getQuestions().get(0).getResponses())
                .extracting("id")
                .containsExactlyElementsOf(store.questions().get(0).responses().stream()
                        .map(choice -> choice.id()).toList());
    }

    @ParameterizedTest
    @CsvSource({
            "4, 거북이", "6, 거북이",
            "7, 햄스터", "9, 햄스터",
            "10, 유인원", "12, 유인원",
            "13, 황소", "16, 황소"
    })
    void selectsTendencyResultAtEveryRangeBoundary(int score, String expectedName) {
        TestResultResponse response = service.calculateResult(requestFor(score, 4));

        assertThat(response.getTendency().getName()).isEqualTo(expectedName);
    }

    @ParameterizedTest
    @CsvSource({"0, LOW", "1, LOW", "2, MIDDLE", "3, HIGH", "4, HIGH"})
    void selectsKnowledgeResultForEveryCorrectCount(int correctCount, String expectedLevel) {
        TestResultResponse response = service.calculateResult(requestFor(4, correctCount));

        assertThat(response.getKnowledge().getLevel()).isEqualTo(expectedLevel);
        assertThat(response.getKnowledge().getCorrectCount()).isEqualTo(correctCount);
        assertThat(response.getKnowledge().getTotalCount()).isEqualTo(store.knowledgeQuestionCount());
    }

    @Test
    void allCorrectProducesNoUnfamiliarConcepts() {
        TestResultResponse response = service.calculateResult(
                requestFor(4, store.knowledgeQuestionCount()));

        assertThat(response.getUnfamiliarConcepts()).isEmpty();
    }

    @Test
    void allWrongProducesEveryUnfamiliarConcept() {
        TestResultResponse response = service.calculateResult(requestFor(4, 0));

        assertThat(response.getUnfamiliarConcepts())
                .hasSize(store.knowledgeQuestionCount())
                .allSatisfy(concept -> {
                    assertThat(concept.getConceptTag()).isNotBlank();
                    assertThat(concept.getChapter()).isPositive();
                    assertThat(concept.getBundle()).isPositive();
                    assertThat(concept.getPageId()).isNotBlank();
                });
    }

    @Test
    void requestOrderDoesNotChangeAnyResultField() {
        TestResultRequest original = requestFor(9, 2);
        List<Answer> reversedAnswers = new ArrayList<>(original.getAnswers());
        Collections.reverse(reversedAnswers);

        TestResultResponse originalResult = service.calculateResult(original);
        TestResultResponse reversedResult = service.calculateResult(new TestResultRequest(reversedAnswers));

        assertThat(reversedResult).usingRecursiveComparison().isEqualTo(originalResult);
    }

    @Test
    void validatesAnswerCountFromCurrentJson() {
        TestResultRequest valid = requestFor(4, 4);
        assertThat(valid.getAnswers()).hasSize(store.questionMap().size());

        List<Answer> missing = new ArrayList<>(valid.getAnswers());
        missing.remove(missing.size() - 1);
        assertInvalid(new TestResultRequest(missing));
    }

    @Test
    void rejectsDuplicateQuestionId() {
        List<Answer> answers = new ArrayList<>(requestFor(4, 4).getAnswers());
        Answer first = answers.get(0);
        answers.set(answers.size() - 1,
                new Answer(first.getQuestionId(), first.getResponseId()));

        assertInvalid(new TestResultRequest(answers));
    }

    @Test
    void rejectsUnknownQuestionId() {
        List<Answer> answers = new ArrayList<>(requestFor(4, 4).getAnswers());
        answers.set(0, new Answer("UNKNOWN", "UNKNOWN-R01"));

        assertInvalid(new TestResultRequest(answers));
    }

    @Test
    void rejectsResponseBelongingToAnotherQuestion() {
        List<Answer> answers = new ArrayList<>(requestFor(4, 4).getAnswers());
        answers.set(0, new Answer(
                answers.get(0).getQuestionId(), answers.get(1).getResponseId()));

        assertInvalid(new TestResultRequest(answers));
    }

    @Test
    void rejectsUnknownResponseId() {
        List<Answer> answers = new ArrayList<>(requestFor(4, 4).getAnswers());
        answers.set(0, new Answer(answers.get(0).getQuestionId(), "UNKNOWN"));

        assertInvalid(new TestResultRequest(answers));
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
        return new TestResultRequest(answers);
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
