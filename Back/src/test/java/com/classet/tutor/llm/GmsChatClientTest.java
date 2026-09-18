package com.classet.tutor.llm;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.classet.tutor.config.TutorProperties;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.web.client.RestClient;

class GmsChatClientTest {

    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final Map<String, Object> SCHEMA = Map.of("type", "object");

    private final AtomicReference<String> lastBody = new AtomicReference<>();
    private final AtomicReference<String> lastAuthorization = new AtomicReference<>();
    private HttpServer server;
    private volatile int status = 200;
    private volatile String responseBody = "{}";
    private volatile long delayMs;

    @BeforeEach
    void startStub() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/v1/chat/completions", exchange -> {
            lastBody.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            lastAuthorization.set(exchange.getRequestHeaders().getFirst("Authorization"));
            if (delayMs > 0) {
                try {
                    Thread.sleep(delayMs);
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                }
            }
            byte[] bytes = responseBody.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, bytes.length);
            try (OutputStream out = exchange.getResponseBody()) {
                out.write(bytes);
            }
        });
        server.start();
    }

    @AfterEach
    void stopStub() {
        server.stop(0);
    }

    @Test
    void sendsAStrictJsonSchemaRequestAndReadsContentAndUsage() throws Exception {
        responseBody = """
                {"id":"r1","choices":[{"finish_reason":"stop","message":{"role":"assistant","content":"{\\"a\\":1}","refusal":null}}],
                 "usage":{"prompt_tokens":10,"completion_tokens":5,"completion_tokens_details":{"reasoning_tokens":2}}}
                """;

        LlmCompletion completion = client(Duration.ofSeconds(2)).complete("규칙", "{\"task\":\"FREE_QUESTION\"}", SCHEMA);

        assertThat(completion.content()).isEqualTo("{\"a\":1}");
        assertThat(completion.promptTokens()).isEqualTo(10);
        assertThat(completion.completionTokens()).isEqualTo(5);
        assertThat(completion.reasoningTokens()).isEqualTo(2);
        assertThat(lastAuthorization.get()).isEqualTo("Bearer test-key");
        JsonNode body = MAPPER.readTree(lastBody.get());
        assertThat(body.path("model").asText()).isEqualTo("gpt-test");
        assertThat(body.path("messages").get(0).path("role").asText()).isEqualTo("developer");
        assertThat(body.path("messages").get(1).path("content").asText()).isEqualTo("{\"task\":\"FREE_QUESTION\"}");
        assertThat(body.path("response_format").path("type").asText()).isEqualTo("json_schema");
        assertThat(body.path("response_format").path("json_schema").path("name").asText())
                .isEqualTo(GmsChatClient.SCHEMA_NAME);
        assertThat(body.path("response_format").path("json_schema").path("strict").asBoolean()).isTrue();
        assertThat(body.path("max_completion_tokens").asInt()).isEqualTo(1000);
        assertThat(body.path("reasoning_effort").asText()).isEqualTo("minimal");
    }

    @ParameterizedTest
    @CsvSource({"429", "500"})
    void httpErrorsBecomeStatusCodes(int httpStatus) {
        status = httpStatus;
        responseBody = "{\"error\":\"x\"}";

        assertThatThrownBy(() -> client(Duration.ofSeconds(2)).complete("규칙", "{}", SCHEMA))
                .isInstanceOf(LlmCallException.class)
                .extracting(error -> ((LlmCallException) error).code())
                .isEqualTo("GMS_HTTP_" + httpStatus);
    }

    @ParameterizedTest(name = "{0}")
    @CsvSource(delimiter = '|', value = {
            "GMS_OUTPUT_TRUNCATED|{\"choices\":[{\"finish_reason\":\"length\",\"message\":{\"content\":\"\"}}]}",
            "GMS_REFUSAL|{\"choices\":[{\"finish_reason\":\"stop\",\"message\":{\"content\":null,\"refusal\":\"no\"}}]}",
            "GMS_CONTENT_FILTER|{\"choices\":[{\"finish_reason\":\"content_filter\",\"message\":{\"content\":\"x\"}}]}",
            "GMS_INVALID_JSON|{\"choices\":[{\"finish_reason\":\"stop\",\"message\":{\"content\":\" \"}}]}",
            "GMS_INVALID_JSON|{\"choices\":[]}"
    })
    void unusableRepliesAreFailures(String code, String reply) {
        responseBody = reply;

        assertThatThrownBy(() -> client(Duration.ofSeconds(2)).complete("규칙", "{}", SCHEMA))
                .isInstanceOf(LlmCallException.class)
                .extracting(error -> ((LlmCallException) error).code())
                .isEqualTo(code);
    }

    @Test
    void slowRepliesTimeOut() {
        delayMs = 1500;
        responseBody = "{\"choices\":[]}";

        assertThatThrownBy(() -> client(Duration.ofMillis(300)).complete("규칙", "{}", SCHEMA))
                .isInstanceOf(LlmCallException.class)
                .extracting(error -> ((LlmCallException) error).code())
                .isEqualTo("GMS_TRANSPORT_TIMEOUT");
    }

    private GmsChatClient client(Duration readTimeout) {
        TutorProperties properties = new TutorProperties(true, "gpt-test", "minimal", "tutor-v1", 1000,
                new TutorProperties.Gms("http://127.0.0.1:" + server.getAddress().getPort() + "/v1", "test-key",
                        Duration.ofSeconds(1), readTimeout),
                new TutorProperties.Limits(20, 200, 3));
        return new GmsChatClient(properties, RestClient.builder());
    }
}
