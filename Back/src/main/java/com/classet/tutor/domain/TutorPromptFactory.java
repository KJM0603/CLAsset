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
        if (context.scope().scopeId().startsWith("C")) {
            payload.put("learningMode", context.scope().scopeId());
            payload.put("learningRules", "현재 학습 위치와 한계는 limits를 따른다. 퀴즈 정답이나 추천 배분을 제시하지 않는다. "
                    + "C2는 교육용 합성 반응표이며 실제 시장 수익률이나 경로 기반 최대 낙폭이 아니다. "
                    + "C1에는 실행 결과가 없다. 수치가 없는 개념 질문에는 계산 결과가 있는 것처럼 말하지 않는다.");
        }
        if (context.scope().scopeId().startsWith("C2_")) {
            payload.put("chapter2SituationRules", "C2-SITUATION으로 시작하는 knowledge는 현재 화면의 서버 소유 교육용 상황이다. "
                    + "현재 상황을 묻는 질문에는 해당 제목·조건·가능한 영향 경로를 쉽게 설명하고 인용한다. 실제 오늘의 시장 상황으로 말하지 않는다. "
                    + "학습의 한계는 서버가 제공한 chapter2Limit을 limit에 그대로 사용한다. feedback이나 explanation에서 별도의 채점·배분 안내를 반복하지 않는다.");
            payload.put("chapter2Limit", responseLimit(context));
        }
        if ("C3_RESULT".equals(context.scope().scopeId())) {
            payload.put("resultLimit", responseLimit(context));
            payload.put("resultRules", "limit은 resultLimit을 그대로 사용한다. 현재 질문이 수익률과 최대 낙폭의 차이를 묻는다면 두 개념만 설명한다. 묻지 않은 변동성 설명을 덧붙이지 않는다.");
        }
        payload.put("scope", scope(context.scope()));
        payload.put("facts", context.scope().facts().stream().map(TutorPromptFactory::fact).toList());
        payload.put("concepts", concepts(context));
        payload.put("misconceptions", context.misconceptions().stream().map(misconception -> ordered(
                "id", misconception.id(), "claim", misconception.claim(),
                "correction", misconception.correction())).toList());
        payload.put("events", context.events().stream().map(TutorPromptFactory::event).toList());
        payload.put("limits", context.scope().limits());
        if (context.knowledge().enabled()) {
            if (responseLimit(context) != null) {
                payload.put("responseLimit", responseLimit(context));
                payload.put("limitRule", "limit은 서버가 제공한 responseLimit을 그대로 사용한다. 별도의 지표 비교나 한계 문구를 추가하지 않는다.");
            }
            payload.put("knowledge", context.knowledge().hits().stream().map(hit -> ordered(
                    "id", hit.chunkId(), "kind", hit.kind(), "title", hit.title(), "body", hit.body(),
                    "limits", hit.limits(), "runtimeDependencies", hit.runtimeDependencies(),
                    "temporalPolicy", hit.temporalPolicy())).toList());
            payload.put("serverVersions", context.knowledge().versions());
            payload.put("runtimeLimits", List.of("수치는 facts만 사용한다. 버전은 배당·비용 반영의 증명이 아니다.",
                    "calculationPolicy는 서버에 기록된 엔진 처리 방식이다. UNKNOWN은 미확인이며 입력 가격·지수의 배당·비용 반영을 증명하지 않는다.",
                    "리밸런싱 주기는 이 입력에 없다. 특정 실행을 매수 후 보유로 단정하지 않는다."));
            payload.put("outputRules", ordered(
                    "referenceNamespaces", "knowledgeRefs에는 knowledge.id만, conceptRefs에는 concepts.id만 넣는다. 원본 목록이 비어 있으면 해당 참조 배열은 반드시 빈 배열이다.",
                    "focus", "현재 질문에 직접 답한다. 검색 후보에 있다는 이유로 묻지 않은 개념을 덧붙이지 않는다. 최대 낙폭을 하루나 한 번의 하락으로 설명하지 않는다.",
                    "explanation", "가능한 설명에는 수 있어요·수는 없어요·일반적으로 등으로 적용 한계를 나타낸다. 검수 자료의 정의·계산 방식을 설명할 때는 추측형을 억지로 붙이지 않고 limit에 해석·계산 범위를 명시한다.",
                    "volatility", "변동성은 N09를 실제 인용하고 질문에 필요할 때 아래 검수 문장으로 설명한다. 확인 질문에서는 뜻·의미·차이를 물을 수 있다. 계산하지 않은 변동성 수치·크기·순위를 주장하거나 비교하는 질문은 하지 않는다. feedback·칩에서는 쓰지 않는다.",
                    "reviewedDefinitionSentences", context.knowledge().hits().stream().anyMatch(hit -> hit.chunkId().equals("N09"))
                            ? TutorOutputValidator.VOLATILITY_DEFINITIONS : List.of()));
        }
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
        if (context.knowledge().enabled()) {
            properties.put("knowledgeRefs", array("string",
                    context.knowledge().hits().stream().map(hit -> hit.chunkId()).toList()));
            properties.put("evidenceStatus", enumString(List.of("SUFFICIENT", "INSUFFICIENT")));
        }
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
        String limit = responseLimit(context);
        properties.put("limit", limit == null ? Map.of("type", "string") : enumString(List.of(limit)));
        Map<String, Object> question = new LinkedHashMap<>();
        question.put("text", Map.of("type", "string"));
        question.put("chips", Map.of("type", "array", "items", Map.of("type", "string")));
        properties.put("checkQuestion", object(question));
        return object(properties);
    }

    /** Scope and available metric boundaries are server-owned. */
    private static String responseLimit(TutorContext context) {
        return switch (context.scope().scopeId()) {
            case "C2_PRE" -> "화면에 제시된 교육용 가정이며 실제 시장 결과를 보장하지 않아요. 특정 배분을 권하지 않아요.";
            case "C2_RESULT" -> "교육용 반응표로 계산한 결과이며 실제 시장 수익률이나 가격 경로의 최대 낙폭으로 해석하지 않아요. 특정 배분을 권하지 않아요.";
            case "C3_RESULT" -> "서버에서 계산한 내 전략의 수익률과 최대 낙폭만 확인할 수 있어요. 사건의 원인이나 다른 전략의 우열은 단정하지 않아요.";
            default -> context.knowledge().enabled()
                    && !context.scope().scopeId().startsWith("C")
                    && context.knowledge().hits().stream().anyMatch(hit -> hit.chunkId().equals("N09"))
                    ? "수치는 서버가 제공한 계산값만 설명해요. 계산되지 않은 지표의 수치나 전략 간 우열은 단정하지 않아요." : null;
        };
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
        // An absent catalog permits no references, not arbitrary IDs from another namespace.
        if (allowed.isEmpty()) {
            return Map.of("type", "array", "items", Map.of("type", itemType), "maxItems", 0);
        }
        Map<String, Object> items = Map.of("type", itemType, "enum", List.copyOf(allowed));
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
