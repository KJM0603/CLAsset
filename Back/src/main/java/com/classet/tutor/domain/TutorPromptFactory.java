package com.classet.tutor.domain;

import com.classet.interpretation.catalog.ConceptCatalogStore;
import com.classet.interpretation.dto.ResultInterpretationResponse;
import com.classet.issue.dto.PossibleImpactPathResponse;
import com.classet.result.dto.MatchedIssueResponse;
import com.classet.tutor.config.TutorProperties;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.core.io.Resource;
import org.springframework.core.io.ResourceLoader;
import org.springframework.stereotype.Component;

/**
 * LLM 에 보낼 developer 프롬프트, 사용자 메시지(JSON), 응답 스키마를 만든다.
 *
 * <p>사용자 메시지에는 이번 범위의 사실·개념·흔한 오해·날짜가 겹친 이슈만 담고 사용자 식별자는 담지 않는다.
 * 응답 스키마의 참조 필드에는 이번 묶음에 있는 ID만 enum 으로 넣는다.
 */
@Component
public class TutorPromptFactory {

    static final List<String> USER_CLAIM_TYPES = List.of(
            "NONE", "CAUSAL_GUESS", "MISCONCEPTION", "DONT_KNOW", "QUESTION", TutorModelOutput.ADVICE_REQUEST);
    private static final int MAX_EVENT_FACTS = 2;

    private final String developerPrompt;
    private final ObjectMapper objectMapper;

    public TutorPromptFactory(TutorProperties properties, ResourceLoader resourceLoader, ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
        this.developerPrompt = load(resourceLoader.getResource(
                "classpath:tutor/prompt/" + properties.promptVersion() + ".md"));
    }

    public String developerPrompt() {
        return developerPrompt;
    }

    public String userPayload(TutorContext context) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("task", context.stage().task());
        payload.put("scope", scope(context.scope()));
        payload.put("facts", context.scope().facts().stream().map(TutorPromptFactory::fact).toList());
        payload.put("concepts", concepts(context));
        payload.put("misconceptions", context.misconceptions().stream().map(misconception -> ordered(
                "id", misconception.id(), "claim", misconception.claim(),
                "correction", misconception.correction())).toList());
        payload.put("events", context.events().stream().map(TutorPromptFactory::event).toList());
        payload.put("limits", context.scope().limits());
        payload.put("question", ordered("id", context.stage().questionId(), "text", context.questionText()));
        payload.put("userAnswer", ordered("choiceLabel", context.choiceLabel(),
                "wantsEasierWords", context.easier(), "message", context.message()));
        payload.put("prior", context.prior() == null ? List.of() : context.prior().stream()
                .map(prior -> ordered("tutorQuestion", prior.tutorQuestion(), "userAnswer", prior.userAnswer()))
                .toList());
        try {
            return objectMapper.writeValueAsString(payload);
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("튜터 메시지를 만들 수 없습니다", exception);
        }
    }

    public Map<String, Object> outputSchema(TutorContext context) {
        Map<String, Object> properties = new LinkedHashMap<>();
        properties.put("intent", enumString(List.of("ANSWER", "OFF_TOPIC")));
        properties.put("userClaimType", enumString(USER_CLAIM_TYPES));
        properties.put("factRefs", array("string",
                context.scope().facts().stream().map(ResultInterpretationResponse.Fact::id).toList()));
        properties.put("issueRefs", array("integer",
                context.events().stream().map(MatchedIssueResponse::issueId).toList()));
        properties.put("conceptRefs", array("string",
                context.concepts().stream().map(ResultInterpretationResponse.Concept::id).toList()));
        properties.put("misconceptionRefs", array("string",
                context.misconceptions().stream().map(ResultInterpretationResponse.Misconception::id).toList()));
        properties.put("feedback", Map.of("type", "string"));
        properties.put("explanation", Map.of("type", "string"));
        properties.put("limit", Map.of("type", "string"));
        Map<String, Object> question = new LinkedHashMap<>();
        question.put("text", Map.of("type", "string"));
        question.put("chips", Map.of("type", "array", "items", Map.of("type", "string")));
        properties.put("checkQuestion", object(question));
        return object(properties);
    }

    /** 참고용 대략의 값. 모델이 크기를 가늠하게 할 뿐 응답에는 숫자를 쓸 수 없다. */
    static String approx(ResultInterpretationResponse.Fact fact) {
        BigDecimal percent = fact.value().movePointRight(2).setScale(1, RoundingMode.HALF_UP);
        String sign = percent.signum() > 0 ? "+" : "";
        return switch (fact.unit()) {
            case RATE -> sign + percent.toPlainString() + "%";
            case RATE_POINT -> sign + percent.toPlainString() + "%p";
            case WEIGHT -> percent.abs().toPlainString() + "%";
        };
    }

    private static Map<String, Object> scope(ResultInterpretationResponse.Scope scope) {
        return ordered("scopeId", scope.scopeId(),
                "kind", scope.intervalId() == null ? "OVERVIEW" : "INTERVAL",
                "types", scope.types(),
                "startDate", String.valueOf(scope.startDate()),
                "endDate", String.valueOf(scope.endDate()));
    }

    private static Map<String, Object> fact(ResultInterpretationResponse.Fact fact) {
        return ordered("id", fact.id(), "text", fact.text(), "approx", approx(fact));
    }

    /** 이번 범위에서 고른 개념과 이슈에 딸린 개념은 전문을, 나머지는 제목만 보낸다. */
    private static List<Map<String, Object>> concepts(TutorContext context) {
        Set<String> focus = new HashSet<>();
        context.scope().explanations().forEach(explanation -> focus.add(explanation.conceptId()));
        if (!context.events().isEmpty()) {
            focus.addAll(context.eventConceptLinks().getOrDefault(ConceptCatalogStore.ANY_EVENT, List.of()));
            context.events().forEach(event -> event.macroVariables().forEach(code ->
                    focus.addAll(context.eventConceptLinks().getOrDefault(code, List.of()))));
        }
        return context.concepts().stream()
                .map(concept -> focus.contains(concept.id())
                        ? ordered("id", concept.id(), "title", concept.title(), "body", concept.body(),
                                "easierBody", concept.easierBody(), "limit", concept.limit())
                        : ordered("id", concept.id(), "title", concept.title()))
                .toList();
    }

    private static Map<String, Object> event(MatchedIssueResponse issue) {
        return ordered("issueId", issue.issueId(),
                "title", issue.title(),
                "eventStartDate", String.valueOf(issue.eventStartDate()),
                "eventEndDate", String.valueOf(issue.eventEndDate()),
                "confirmedFacts", issue.confirmedFacts().stream().limit(MAX_EVENT_FACTS).toList(),
                "macroVariables", issue.macroVariables(),
                "possibleImpactPaths", issue.possibleImpactPaths().stream()
                        .map(PossibleImpactPathResponse::text).toList());
    }

    private static Map<String, Object> object(Map<String, Object> properties) {
        Map<String, Object> schema = new LinkedHashMap<>();
        schema.put("type", "object");
        schema.put("additionalProperties", false);
        schema.put("required", List.copyOf(properties.keySet()));
        schema.put("properties", properties);
        return schema;
    }

    private static Map<String, Object> enumString(List<String> values) {
        return Map.of("type", "string", "enum", values);
    }

    private static Map<String, Object> array(String itemType, Collection<?> allowed) {
        Map<String, Object> items = allowed.isEmpty()
                ? Map.of("type", itemType)
                : Map.of("type", itemType, "enum", List.copyOf(allowed));
        return Map.of("type", "array", "items", items);
    }

    /** 키 순서를 지키고 null 값을 허용하는 맵. */
    private static Map<String, Object> ordered(Object... keyValues) {
        Map<String, Object> map = new LinkedHashMap<>();
        for (int index = 0; index < keyValues.length; index += 2) {
            map.put((String) keyValues[index], keyValues[index + 1]);
        }
        return map;
    }

    private static String load(Resource resource) {
        try (InputStream in = resource.getInputStream()) {
            String text = new String(in.readAllBytes(), StandardCharsets.UTF_8);
            if (text.isBlank()) {
                throw new IllegalStateException("튜터 프롬프트가 비어 있습니다: " + resource.getDescription());
            }
            return text;
        } catch (IOException exception) {
            throw new IllegalStateException("튜터 프롬프트를 읽을 수 없습니다: " + resource.getDescription(), exception);
        }
    }
}
