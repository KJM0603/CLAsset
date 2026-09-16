package com.classet.test.service;

import com.classet.global.exception.BusinessException;
import com.classet.global.exception.CommonErrorCode;
import com.classet.test.asset.KnowledgeResult;
import com.classet.test.asset.KnowledgeRule;
import com.classet.test.asset.QuestionData.Question;
import com.classet.test.asset.TendencyResult;
import com.classet.test.asset.TendencyRule;
import com.classet.test.dto.TestContentResponse;
import com.classet.test.dto.TestResultRequest;
import com.classet.test.dto.TestResultRequest.Answer;
import com.classet.test.dto.TestResultResponse;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class TestService {

    private final AssessmentDataStore dataStore;

    public TestContentResponse getContent() {
        List<TestContentResponse.Question> questions = dataStore.questions().stream()
                .map(question -> TestContentResponse.Question.builder()
                        .id(question.id())
                        .type(question.type())
                        .situation(question.situation())
                        .question(question.question())
                        .responses(question.responses().stream()
                                .map(response -> TestContentResponse.Choice.builder()
                                        .id(response.id())
                                        .text(response.text())
                                        .build())
                                .toList())
                        .build())
                .toList();

        return TestContentResponse.builder()
                .questions(questions)
                .build();
    }

    public TestResultResponse calculateResult(TestResultRequest request) {
        validateAnswers(request);

        CalculationResult calculation = calculate(request.getAnswers());

        TendencyResult tendency = findTendencyResult(calculation.tendencyScore());
        KnowledgeResult knowledge = findKnowledgeResult(calculation.correctCount());

        return buildResultResponse(calculation, tendency, knowledge);
    }

    private void validateAnswers(TestResultRequest request) {
        if (request == null || request.getAnswers() == null
                || request.getAnswers().size() != dataStore.questionMap().size()) {
            throw invalidRequest();
        }

        Set<String> submittedQuestionIds = new HashSet<>();
        for (Answer answer : request.getAnswers()) {
            if (answer == null || isBlank(answer.getQuestionId()) || isBlank(answer.getResponseId())) {
                throw invalidRequest();
            }
            if (!submittedQuestionIds.add(answer.getQuestionId())) {
                throw invalidRequest();
            }

            Question question = dataStore.questionMap().get(answer.getQuestionId());
            if (question == null) {
                throw invalidRequest();
            }

            boolean responseBelongsToQuestion = question.responses().stream()
                    .anyMatch(response -> response.id().equals(answer.getResponseId()));
            if (!responseBelongsToQuestion) {
                throw invalidRequest();
            }
        }

        if (!submittedQuestionIds.equals(dataStore.questionMap().keySet())) {
            throw invalidRequest();
        }
    }

    private CalculationResult calculate(List<Answer> answers) {
        int tendencyScore = 0;
        int correctCount = 0;
        List<UnfamiliarConcept> unfamiliarConcepts = new ArrayList<>();

        for (Answer answer : answers) {
            Question question = dataStore.questionMap().get(answer.getQuestionId());

            switch (question.type()) {
                case TENDENCY -> {
                    TendencyRule rule = dataStore.tendencyRuleMap().get(question.id());
                    Integer score = rule.scores().get(answer.getResponseId());
                    try {
                        tendencyScore = Math.addExact(tendencyScore, score);
                    } catch (ArithmeticException exception) {
                        throw new AssessmentDataException("성향 점수 합계가 허용 범위를 벗어났습니다.", exception);
                    }
                }
                case KNOWLEDGE -> {
                    KnowledgeRule rule = dataStore.knowledgeRuleMap().get(question.id());
                    if (rule.correctResponseId().equals(answer.getResponseId())) {
                        correctCount++;
                    } else {
                        unfamiliarConcepts.add(new UnfamiliarConcept(question.id(), rule));
                    }
                }
            }
        }

        unfamiliarConcepts.sort(Comparator.comparingInt(
                concept -> dataStore.questionOrder(concept.questionId())));
        return new CalculationResult(tendencyScore, correctCount, List.copyOf(unfamiliarConcepts));
    }

    private TendencyResult findTendencyResult(int score) {
        List<TendencyResult> matches = dataStore.tendencyResults().stream()
                .filter(result -> result.minScore() <= score && score <= result.maxScore())
                .toList();
        if (matches.size() != 1) {
            throw new AssessmentDataException("성향 점수에 대응하는 결과 구간이 없습니다: " + score);
        }
        return matches.getFirst();
    }

    private KnowledgeResult findKnowledgeResult(int correctCount) {
        List<KnowledgeResult> matches = dataStore.knowledgeResults().stream()
                .filter(result -> result.minCorrect() <= correctCount
                        && correctCount <= result.maxCorrect())
                .toList();
        if (matches.size() != 1) {
            throw new AssessmentDataException(
                    "지식 정답 수에 대응하는 결과 구간이 없습니다: " + correctCount);
        }
        return matches.getFirst();
    }

    private TestResultResponse buildResultResponse(
            CalculationResult calculation,
            TendencyResult tendency,
            KnowledgeResult knowledge
    ) {
        return TestResultResponse.builder()
                .tendency(TestResultResponse.Tendency.builder()
                        .type(tendency.type())
                        .name(tendency.name())
                        .subtitle(tendency.subtitle())
                        .description(tendency.description())
                        .build())
                .knowledge(TestResultResponse.Knowledge.builder()
                        .level(knowledge.level())
                        .text(knowledge.text())
                        .description(knowledge.description())
                        .correctCount(calculation.correctCount())
                        .totalCount(dataStore.knowledgeQuestionCount())
                        .build())
                .unfamiliarConcepts(calculation.unfamiliarConcepts().stream()
                        .map(concept -> TestResultResponse.UnfamiliarConcept.builder()
                                .conceptTag(concept.rule().conceptTag())
                                .chapter(concept.rule().chapter())
                                .bundle(concept.rule().bundle())
                                .pageId(concept.rule().pageId())
                                .build())
                        .toList())
                .build();
    }

    private BusinessException invalidRequest() {
        return new BusinessException(CommonErrorCode.INVALID_REQUEST);
    }

    private boolean isBlank(String value) {
        return value == null || value.isBlank();
    }

    private record CalculationResult(
            int tendencyScore,
            int correctCount,
            List<UnfamiliarConcept> unfamiliarConcepts
    ) {
    }

    private record UnfamiliarConcept(String questionId, KnowledgeRule rule) {
    }
}
