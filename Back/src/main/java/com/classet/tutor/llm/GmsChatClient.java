package com.classet.tutor.llm;

import com.classet.tutor.config.TutorProperties;
import com.fasterxml.jackson.databind.JsonNode;
import java.net.http.HttpClient;
import java.net.http.HttpTimeoutException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

/**
 * SSAFY GMS(OpenAI 호환 Chat Completions) 호출. 요청 모양은 데이터 파이프라인의
 * {@code AI/news-pipeline/classet_news/gms_client.py}와 같다: developer·user 메시지, 엄격한 JSON 스키마 응답,
 * 추론 강도, 응답 토큰 상한. 재시도하지 않고 실패는 코드로만 알린다.
 */
@Component
public class GmsChatClient implements TutorLlmClient {

    static final String SCHEMA_NAME = "classet_tutor_turn";

    private final TutorProperties properties;
    private final RestClient restClient;

    public GmsChatClient(TutorProperties properties, RestClient.Builder restClientBuilder) {
        this.properties = properties;
        HttpClient httpClient = HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(properties.gms().connectTimeout())
                .build();
        JdkClientHttpRequestFactory requestFactory = new JdkClientHttpRequestFactory(httpClient);
        requestFactory.setReadTimeout(properties.gms().readTimeout());
        this.restClient = restClientBuilder
                .baseUrl(properties.gms().baseUrl())
                .requestFactory(requestFactory)
                .build();
    }

    @Override
    public LlmCompletion complete(String developerPrompt, String userPayload, Map<String, Object> outputSchema) {
        JsonNode response;
        try {
            response = restClient.post()
                    .uri("/chat/completions")
                    .contentType(MediaType.APPLICATION_JSON)
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + properties.gms().apiKey())
                    .body(requestBody(developerPrompt, userPayload, outputSchema))
                    .retrieve()
                    .body(JsonNode.class);
        } catch (RestClientResponseException exception) {
            throw new LlmCallException("GMS_HTTP_" + exception.getStatusCode().value(), exception);
        } catch (ResourceAccessException exception) {
            throw new LlmCallException(isTimeout(exception) ? "GMS_TRANSPORT_TIMEOUT" : "GMS_TRANSPORT_ERROR", exception);
        } catch (RestClientException exception) {
            throw new LlmCallException("GMS_TRANSPORT_ERROR", exception);
        }
        return parse(response);
    }

    private Map<String, Object> requestBody(String developerPrompt, String userPayload, Map<String, Object> schema) {
        Map<String, Object> jsonSchema = new LinkedHashMap<>();
        jsonSchema.put("name", SCHEMA_NAME);
        jsonSchema.put("strict", true);
        jsonSchema.put("schema", schema);

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", properties.model());
        body.put("messages", List.of(
                Map.of("role", "developer", "content", developerPrompt),
                Map.of("role", "user", "content", userPayload)));
        body.put("response_format", Map.of("type", "json_schema", "json_schema", jsonSchema));
        body.put("max_completion_tokens", properties.maxCompletionTokens());
        if (properties.reasoningEffort() != null && !properties.reasoningEffort().isBlank()) {
            body.put("reasoning_effort", properties.reasoningEffort());
        }
        return body;
    }

    private static LlmCompletion parse(JsonNode response) {
        if (response == null) {
            throw new LlmCallException("GMS_INVALID_JSON");
        }
        JsonNode choice = response.path("choices").path(0);
        JsonNode message = choice.path("message");
        String finishReason = choice.path("finish_reason").asText("");
        if (message.path("refusal").isTextual() && !message.path("refusal").asText().isBlank()) {
            throw new LlmCallException("GMS_REFUSAL");
        }
        if ("length".equals(finishReason)) {
            throw new LlmCallException("GMS_OUTPUT_TRUNCATED");
        }
        if ("content_filter".equals(finishReason)) {
            throw new LlmCallException("GMS_CONTENT_FILTER");
        }
        JsonNode content = message.path("content");
        if (!content.isTextual() || content.asText().isBlank()) {
            throw new LlmCallException("GMS_INVALID_JSON");
        }
        JsonNode usage = response.path("usage");
        return new LlmCompletion(content.asText(), intOrNull(usage.path("prompt_tokens")),
                intOrNull(usage.path("completion_tokens")),
                intOrNull(usage.path("completion_tokens_details").path("reasoning_tokens")));
    }

    private static Integer intOrNull(JsonNode node) {
        return node.isNumber() ? node.asInt() : null;
    }

    private static boolean isTimeout(Throwable error) {
        for (Throwable cause = error; cause != null; cause = cause.getCause()) {
            if (cause instanceof HttpTimeoutException) {
                return true;
            }
        }
        return false;
    }
}
