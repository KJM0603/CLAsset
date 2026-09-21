package com.classet.test.service;

import com.classet.global.exception.BusinessException;
import com.classet.global.exception.CommonErrorCode;
import com.classet.test.asset.JourneySummaryRule;
import com.classet.test.asset.KnowledgeRule;
import com.classet.test.asset.QuestionData.Question;
import com.classet.test.asset.TendencyResult;
import com.classet.test.asset.TendencyRule;
import com.classet.test.dto.TestContentResponse;
import com.classet.test.dto.TestResultRequest;
import com.classet.test.dto.TestResultRequest.Answer;
import com.classet.test.dto.TestResultResponse;
import com.classet.test.exception.TestErrorCode;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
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
                        .scene(question.scene())
                        .situation(question.situation())
                        .question(question.question())
                        .responses(question.responses().stream()
                                .map(response -> TestContentResponse.Choice.builder()
                                        .id(response.id())
                                        .text(response.text())
                                        .pinnedLast(response.pinnedLast())
                                        .build())
                                .toList())
                        .build())
                .toList();

        return TestContentResponse.builder()
                .contentVersion(dataStore.contentVersion())
                .questions(questions)
                .build();
    }

    public TestResultResponse calculateResult(TestResultRequest request) {
        validateContentVersion(request);
        validateAnswers(request);

        CalculationResult calculation = calculate(request.getAnswers());

        TendencyResult tendency = findTendencyResult(calculation.tendencyScore());

        return buildResultResponse(calculation, tendency);
    }

    private void validateContentVersion(TestResultRequest request) {
        if (request == null || isBlank(request.getContentVersion())) {
            throw invalidRequest();
        }
        if (!dataStore.contentVersion().equals(request.getContentVersion())) {
            throw new BusinessException(TestErrorCode.CONTENT_VERSION_MISMATCH);
        }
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
        Map<String, String> selectedResponses = new LinkedHashMap<>();

        for (Answer answer : answers) {
            Question question = dataStore.questionMap().get(answer.getQuestionId());
            selectedResponses.put(answer.getQuestionId(), answer.getResponseId());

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
        return new CalculationResult(
                tendencyScore,
                correctCount,
                List.copyOf(unfamiliarConcepts),
                Map.copyOf(selectedResponses));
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

    private TestResultResponse buildResultResponse(
            CalculationResult calculation,
            TendencyResult tendency
    ) {
        return TestResultResponse.builder()
                .contentVersion(dataStore.contentVersion())
                .tendency(TestResultResponse.Tendency.builder()
                        .type(tendency.type())
                        .name(tendency.name())
                        .description(tendency.description())
                        .build())
                .journeySummaries(dataStore.journeySummaryRules().stream()
                        .map(rule -> toJourneySummary(rule, calculation.selectedResponses()))
                        .toList())
                .knowledge(TestResultResponse.Knowledge.builder()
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

    private TestResultResponse.JourneySummary toJourneySummary(
            JourneySummaryRule rule,
            Map<String, String> selectedResponses
    ) {
        String responseId = selectedResponses.get(rule.questionId());
        String text = rule.summaries().get(responseId);
        if (text == null) {
            throw new AssessmentDataException(
                    "선택한 응답의 여정 요약을 찾을 수 없습니다: " + responseId);
        }
        return TestResultResponse.JourneySummary.builder()
                .questionId(rule.questionId())
                .text(text)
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
            List<UnfamiliarConcept> unfamiliarConcepts,
            Map<String, String> selectedResponses
    ) {
    }

    private record UnfamiliarConcept(String questionId, KnowledgeRule rule) {
    }
}
