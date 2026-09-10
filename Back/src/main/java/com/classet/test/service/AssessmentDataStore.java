package com.classet.test.service;

import com.classet.test.asset.KnowledgeResult;
import com.classet.test.asset.KnowledgeRule;
import com.classet.test.asset.QuestionData;
import com.classet.test.asset.QuestionData.Question;
import com.classet.test.asset.QuestionData.Response;
import com.classet.test.asset.QuestionType;
import com.classet.test.asset.ResultData;
import com.classet.test.asset.TendencyResult;
import com.classet.test.asset.TendencyRule;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;

@Component
public class AssessmentDataStore {

    private final List<Question> questions;
    private final Map<String, Question> questionMap;
    private final Map<String, TendencyRule> tendencyRuleMap;
    private final Map<String, KnowledgeRule> knowledgeRuleMap;
    private final List<TendencyResult> tendencyResults;
    private final List<KnowledgeResult> knowledgeResults;
    private final Map<String, Integer> questionOrder;
    private final int knowledgeQuestionCount;

    public AssessmentDataStore(
            ObjectMapper objectMapper,
            @Value("${assessment.json.question-path}") Resource questionResource,
            @Value("${assessment.json.result-path}") Resource resultResource
    ) {
        QuestionData questionData = read(objectMapper, questionResource, QuestionData.class);
        ResultData resultData = read(objectMapper, resultResource, ResultData.class);

        validateRootData(questionData, resultData);

        this.questions = normalizeQuestions(questionData.questions());
        this.questionMap = indexQuestions(this.questions);
        this.tendencyRuleMap = indexTendencyRules(resultData.tendencyRules());
        this.knowledgeRuleMap = indexKnowledgeRules(resultData.knowledgeRules());
        this.tendencyResults = List.copyOf(resultData.tendencyResults());
        this.knowledgeResults = List.copyOf(resultData.knowledgeResults());
        this.questionOrder = createQuestionOrder(this.questions);
        this.knowledgeQuestionCount = Math.toIntExact(this.questions.stream()
                .filter(question -> question.type() == QuestionType.KNOWLEDGE)
                .count());

        validateConsistency();
    }

    private <T> T read(ObjectMapper objectMapper, Resource resource, Class<T> type) {
        try (InputStream inputStream = resource.getInputStream()) {
            return objectMapper.readerFor(type)
                    .with(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
                    .readValue(inputStream);
        } catch (IOException exception) {
            throw new AssessmentDataException(
                    "평가 정적 데이터를 읽을 수 없습니다: " + resource.getDescription(), exception);
        }
    }

    private void validateRootData(QuestionData questionData, ResultData resultData) {
        if (questionData == null || questionData.questions() == null
                || resultData == null
                || resultData.tendencyRules() == null
                || resultData.knowledgeRules() == null
                || resultData.tendencyResults() == null
                || resultData.knowledgeResults() == null) {
            throw new AssessmentDataException("평가 정적 데이터의 필수 목록이 누락되었습니다.");
        }
    }

    private List<Question> normalizeQuestions(List<Question> source) {
        List<Question> normalized = new ArrayList<>();
        for (Question question : source) {
            if (question == null || isBlank(question.id()) || question.type() == null
                    || isBlank(question.question()) || question.responses() == null
                    || question.responses().isEmpty()) {
                throw new AssessmentDataException("문항 정의가 올바르지 않습니다.");
            }
            for (Response response : question.responses()) {
                if (response == null || isBlank(response.id()) || isBlank(response.text())) {
                    throw new AssessmentDataException("선택지 정의가 올바르지 않습니다: " + question.id());
                }
            }
            ensureUnique(question.responses().stream().map(Response::id).toList(),
                    "선택지 ID가 중복되었습니다: " + question.id());
            normalized.add(new Question(question.id(), question.type(), question.situation(),
                    question.question(), List.copyOf(question.responses())));
        }
        return List.copyOf(normalized);
    }

    private Map<String, Question> indexQuestions(List<Question> source) {
        LinkedHashMap<String, Question> indexed = new LinkedHashMap<>();
        for (Question question : source) {
            if (indexed.putIfAbsent(question.id(), question) != null) {
                throw new AssessmentDataException("문항 ID가 중복되었습니다: " + question.id());
            }
        }
        return Collections.unmodifiableMap(indexed);
    }

    private Map<String, TendencyRule> indexTendencyRules(List<TendencyRule> source) {
        LinkedHashMap<String, TendencyRule> indexed = new LinkedHashMap<>();
        for (TendencyRule rule : source) {
            if (rule == null || isBlank(rule.questionId()) || rule.scores() == null) {
                throw new AssessmentDataException("성향 판별 규칙이 올바르지 않습니다.");
            }
            boolean invalidScore = rule.scores().entrySet().stream()
                    .anyMatch(entry -> isBlank(entry.getKey()) || entry.getValue() == null);
            if (invalidScore) {
                throw new AssessmentDataException(
                        "성향 선택지 점수가 올바르지 않습니다: " + rule.questionId());
            }
            TendencyRule normalized = new TendencyRule(rule.questionId(), Map.copyOf(rule.scores()));
            if (indexed.putIfAbsent(rule.questionId(), normalized) != null) {
                throw new AssessmentDataException("성향 판별 규칙이 중복되었습니다: " + rule.questionId());
            }
        }
        return Collections.unmodifiableMap(indexed);
    }

    private Map<String, KnowledgeRule> indexKnowledgeRules(List<KnowledgeRule> source) {
        LinkedHashMap<String, KnowledgeRule> indexed = new LinkedHashMap<>();
        for (KnowledgeRule rule : source) {
            if (rule == null || isBlank(rule.questionId()) || isBlank(rule.correctResponseId())
                    || isBlank(rule.conceptTag()) || rule.chapter() < 1 || rule.bundle() < 1) {
                throw new AssessmentDataException("지식 판별 규칙이 올바르지 않습니다.");
            }
            if (indexed.putIfAbsent(rule.questionId(), rule) != null) {
                throw new AssessmentDataException("지식 판별 규칙이 중복되었습니다: " + rule.questionId());
            }
        }
        return Collections.unmodifiableMap(indexed);
    }

    private Map<String, Integer> createQuestionOrder(List<Question> source) {
        LinkedHashMap<String, Integer> order = new LinkedHashMap<>();
        for (int index = 0; index < source.size(); index++) {
            order.put(source.get(index).id(), index);
        }
        return Collections.unmodifiableMap(order);
    }

    private void validateConsistency() {
        if (questions.isEmpty()) {
            throw new AssessmentDataException("평가 문항이 비어 있습니다.");
        }

        for (Question question : questions) {
            Set<String> responseIds = question.responses().stream()
                    .map(Response::id)
                    .collect(Collectors.toUnmodifiableSet());

            switch (question.type()) {
                case TENDENCY -> validateTendencyQuestion(question, responseIds);
                case KNOWLEDGE -> validateKnowledgeQuestion(question, responseIds);
            }
        }

        ensureRulesReferenceMatchingQuestions();
        validateTendencyResults();
        validateKnowledgeResults();
    }

    private void validateTendencyQuestion(Question question, Set<String> responseIds) {
        TendencyRule rule = tendencyRuleMap.get(question.id());
        if (rule == null) {
            throw new AssessmentDataException("성향 문항의 판별 규칙이 없습니다: " + question.id());
        }
        if (!rule.scores().keySet().equals(responseIds)) {
            throw new AssessmentDataException("성향 문항의 선택지 점수가 올바르지 않습니다: " + question.id());
        }
    }

    private void validateKnowledgeQuestion(Question question, Set<String> responseIds) {
        KnowledgeRule rule = knowledgeRuleMap.get(question.id());
        if (rule == null) {
            throw new AssessmentDataException("지식 문항의 판별 규칙이 없습니다: " + question.id());
        }
        if (!responseIds.contains(rule.correctResponseId())) {
            throw new AssessmentDataException("지식 문항의 정답 선택지가 존재하지 않습니다: " + question.id());
        }
    }

    private void ensureRulesReferenceMatchingQuestions() {
        for (String questionId : tendencyRuleMap.keySet()) {
            Question question = questionMap.get(questionId);
            if (question == null || question.type() != QuestionType.TENDENCY) {
                throw new AssessmentDataException("성향 규칙이 잘못된 문항을 참조합니다: " + questionId);
            }
        }
        for (String questionId : knowledgeRuleMap.keySet()) {
            Question question = questionMap.get(questionId);
            if (question == null || question.type() != QuestionType.KNOWLEDGE) {
                throw new AssessmentDataException("지식 규칙이 잘못된 문항을 참조합니다: " + questionId);
            }
        }
    }

    private void validateTendencyResults() {
        if (tendencyResults.isEmpty()) {
            throw new AssessmentDataException("성향 결과 구간이 비어 있습니다.");
        }
        for (TendencyResult result : tendencyResults) {
            if (result == null || result.minScore() > result.maxScore()
                    || isBlank(result.type()) || isBlank(result.name())
                    || isBlank(result.subtitle()) || isBlank(result.description())) {
                throw new AssessmentDataException("성향 결과 구간이 올바르지 않습니다.");
            }
        }
    }

    private void validateKnowledgeResults() {
        if (knowledgeResults.isEmpty()) {
            throw new AssessmentDataException("지식 결과 구간이 비어 있습니다.");
        }
        for (KnowledgeResult result : knowledgeResults) {
            if (result == null || result.minCorrect() > result.maxCorrect()
                    || isBlank(result.level()) || isBlank(result.text())) {
                throw new AssessmentDataException("지식 결과 구간이 올바르지 않습니다.");
            }
        }
    }

    private void ensureUnique(List<String> values, String message) {
        if (Set.copyOf(values).size() != values.size()) {
            throw new AssessmentDataException(message);
        }
    }

    private boolean isBlank(String value) {
        return value == null || value.isBlank();
    }

    List<Question> questions() {
        return questions;
    }

    Map<String, Question> questionMap() {
        return questionMap;
    }

    Map<String, TendencyRule> tendencyRuleMap() {
        return tendencyRuleMap;
    }

    Map<String, KnowledgeRule> knowledgeRuleMap() {
        return knowledgeRuleMap;
    }

    List<TendencyResult> tendencyResults() {
        return tendencyResults;
    }

    List<KnowledgeResult> knowledgeResults() {
        return knowledgeResults;
    }

    int questionOrder(String questionId) {
        Integer order = questionOrder.get(questionId);
        if (order == null) {
            throw new AssessmentDataException("문항 순서를 찾을 수 없습니다: " + questionId);
        }
        return order;
    }

    int knowledgeQuestionCount() {
        return knowledgeQuestionCount;
    }
}
