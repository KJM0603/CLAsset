package com.classet.test.service;

import com.classet.test.asset.JourneySummaryRule;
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
import java.util.HashSet;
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

    private static final String CONTENT_VERSION = "v4";
    private static final List<String> QUESTION_IDS = List.of(
            "TQ-01", "TQ-02", "KQ-01", "TQ-03", "KQ-02", "TQ-04",
            "TQ-05", "KQ-03", "TQ-06", "TQ-07", "KQ-04", "TQ-08");
    private static final List<String> JOURNEY_QUESTION_IDS =
            List.of("TQ-01", "TQ-04", "TQ-06", "TQ-08");

    private final String contentVersion;
    private final List<Question> questions;
    private final Map<String, Question> questionMap;
    private final Map<String, TendencyRule> tendencyRuleMap;
    private final Map<String, KnowledgeRule> knowledgeRuleMap;
    private final List<TendencyResult> tendencyResults;
    private final List<JourneySummaryRule> journeySummaryRules;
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

        this.contentVersion = questionData.contentVersion();
        this.questions = normalizeQuestions(questionData.questions());
        this.questionMap = indexQuestions(this.questions);
        this.tendencyRuleMap = indexTendencyRules(resultData.tendencyRules());
        this.knowledgeRuleMap = indexKnowledgeRules(resultData.knowledgeRules());
        this.tendencyResults = List.copyOf(resultData.tendencyResults());
        this.journeySummaryRules = normalizeJourneySummaryRules(resultData.journeySummaryRules());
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
        if (questionData == null || isBlank(questionData.contentVersion())
                || questionData.questions() == null
                || resultData == null
                || isBlank(resultData.contentVersion())
                || resultData.tendencyRules() == null
                || resultData.knowledgeRules() == null
                || resultData.tendencyResults() == null
                || resultData.journeySummaryRules() == null) {
            throw new AssessmentDataException("평가 정적 데이터의 필수 목록이 누락되었습니다.");
        }
        if (!CONTENT_VERSION.equals(questionData.contentVersion())
                || !questionData.contentVersion().equals(resultData.contentVersion())) {
            throw new AssessmentDataException("평가 콘텐츠와 판별 규칙의 버전이 일치하지 않습니다.");
        }
    }

    private List<Question> normalizeQuestions(List<Question> source) {
        List<Question> normalized = new ArrayList<>();
        for (Question question : source) {
            if (question == null || isBlank(question.id()) || question.type() == null
                    || isBlank(question.scene())
                    || isBlank(question.question()) || question.responses() == null
                    || question.responses().isEmpty()) {
                throw new AssessmentDataException("문항 정의가 올바르지 않습니다.");
            }
            for (Response response : question.responses()) {
                if (response == null || isBlank(response.id()) || isBlank(response.text())
                        || response.pinnedLast() == null) {
                    throw new AssessmentDataException("선택지 정의가 올바르지 않습니다: " + question.id());
                }
            }
            ensureUnique(question.responses().stream().map(Response::id).toList(),
                    "선택지 ID가 중복되었습니다: " + question.id());
            normalized.add(new Question(question.id(), question.type(), question.scene(),
                    question.situation(), question.question(), List.copyOf(question.responses())));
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

    private List<JourneySummaryRule> normalizeJourneySummaryRules(List<JourneySummaryRule> source) {
        List<JourneySummaryRule> normalized = new ArrayList<>();
        Set<String> questionIds = new HashSet<>();
        for (JourneySummaryRule rule : source) {
            if (rule == null || isBlank(rule.questionId()) || rule.summaries() == null
                    || !questionIds.add(rule.questionId())) {
                throw new AssessmentDataException("여정 요약 규칙이 올바르지 않습니다.");
            }
            boolean invalidSummary = rule.summaries().entrySet().stream()
                    .anyMatch(entry -> isBlank(entry.getKey()) || isBlank(entry.getValue()));
            if (invalidSummary) {
                throw new AssessmentDataException(
                        "여정 요약 문구가 올바르지 않습니다: " + rule.questionId());
            }
            normalized.add(new JourneySummaryRule(rule.questionId(), Map.copyOf(rule.summaries())));
        }
        return List.copyOf(normalized);
    }

    private Map<String, Integer> createQuestionOrder(List<Question> source) {
        LinkedHashMap<String, Integer> order = new LinkedHashMap<>();
        for (int index = 0; index < source.size(); index++) {
            order.put(source.get(index).id(), index);
        }
        return Collections.unmodifiableMap(order);
    }

    private void validateConsistency() {
        validateV4QuestionShape();

        Set<String> allResponseIds = new HashSet<>();
        for (Question question : questions) {
            Set<String> responseIds = question.responses().stream()
                    .map(Response::id)
                    .collect(Collectors.toUnmodifiableSet());
            if (!allResponseIds.addAll(responseIds)) {
                throw new AssessmentDataException("응답 ID는 전체 콘텐츠에서 중복될 수 없습니다.");
            }

            switch (question.type()) {
                case TENDENCY -> validateTendencyQuestion(question, responseIds);
                case KNOWLEDGE -> validateKnowledgeQuestion(question, responseIds);
            }
        }

        ensureRulesReferenceMatchingQuestions();
        validateTendencyResults();
        validateJourneySummaryRules();
    }

    private void validateV4QuestionShape() {
        List<String> actualIds = questions.stream().map(Question::id).toList();
        if (!actualIds.equals(QUESTION_IDS)) {
            throw new AssessmentDataException("v4 문항 ID 또는 순서가 올바르지 않습니다.");
        }

        for (Question question : questions) {
            int expectedResponseCount = question.type() == QuestionType.TENDENCY ? 2 : 4;
            if (question.responses().size() != expectedResponseCount) {
                throw new AssessmentDataException(
                        "v4 문항의 응답 수가 올바르지 않습니다: " + question.id());
            }
            long pinnedLastCount = question.responses().stream()
                    .filter(response -> response.pinnedLast())
                    .count();
            long expectedPinnedCount = question.type() == QuestionType.KNOWLEDGE ? 1 : 0;
            if (pinnedLastCount != expectedPinnedCount) {
                throw new AssessmentDataException(
                        "v4 문항의 마지막 고정 응답이 올바르지 않습니다: " + question.id());
            }
        }
    }

    private void validateTendencyQuestion(Question question, Set<String> responseIds) {
        TendencyRule rule = tendencyRuleMap.get(question.id());
        if (rule == null) {
            throw new AssessmentDataException("성향 문항의 판별 규칙이 없습니다: " + question.id());
        }
        if (!rule.scores().keySet().equals(responseIds)) {
            throw new AssessmentDataException("성향 문항의 선택지 점수가 올바르지 않습니다: " + question.id());
        }
        if (!new HashSet<>(rule.scores().values()).equals(Set.of(0, 1))) {
            throw new AssessmentDataException(
                    "성향 문항은 0점과 1점 응답을 하나씩 가져야 합니다: " + question.id());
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
        if (tendencyResults.size() != 4) {
            throw new AssessmentDataException("성향 결과 구간은 네 개여야 합니다.");
        }
        for (TendencyResult result : tendencyResults) {
            if (result == null || result.minScore() > result.maxScore()
                    || result.minScore() < 0 || result.maxScore() > 8
                    || isBlank(result.type()) || isBlank(result.name())
                    || isBlank(result.description())) {
                throw new AssessmentDataException("성향 결과 구간이 올바르지 않습니다.");
            }
        }
        for (int score = 0; score <= 8; score++) {
            int currentScore = score;
            long matches = tendencyResults.stream()
                    .filter(result -> result.minScore() <= currentScore
                            && currentScore <= result.maxScore())
                    .count();
            if (matches != 1) {
                throw new AssessmentDataException("성향 결과 구간은 0~8점을 한 번씩 포함해야 합니다.");
            }
        }
    }

    private void validateJourneySummaryRules() {
        List<String> actualIds = journeySummaryRules.stream()
                .map(JourneySummaryRule::questionId)
                .toList();
        if (!actualIds.equals(JOURNEY_QUESTION_IDS)) {
            throw new AssessmentDataException("여정 요약 문항 또는 순서가 올바르지 않습니다.");
        }
        for (JourneySummaryRule rule : journeySummaryRules) {
            Question question = questionMap.get(rule.questionId());
            Set<String> responseIds = question.responses().stream()
                    .map(Response::id)
                    .collect(Collectors.toUnmodifiableSet());
            if (!rule.summaries().keySet().equals(responseIds)) {
                throw new AssessmentDataException(
                        "여정 요약이 모든 응답을 포함하지 않습니다: " + rule.questionId());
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

    String contentVersion() {
        return contentVersion;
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

    List<JourneySummaryRule> journeySummaryRules() {
        return journeySummaryRules;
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
