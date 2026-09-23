package com.classet.tutor.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.classet.interpretation.service.InterpretationService;
import com.classet.result.service.ResultIssueService;
import com.classet.tutor.TutorTestData;
import com.classet.tutor.config.TutorProperties;
import com.classet.tutor.domain.TutorPromptFactory;
import com.classet.tutor.dto.TutorTurnRequest;
import com.classet.tutor.dto.TutorTurnResponse;
import com.classet.tutor.llm.LlmCallException;
import com.classet.tutor.llm.LlmCompletion;
import com.classet.tutor.llm.TutorLlmClient;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.Clock;
import java.util.List;
import java.util.Map;
import java.util.function.UnaryOperator;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.core.io.DefaultResourceLoader;

class TutorRagServiceTest {
    private final ObjectMapper mapper = new ObjectMapper();
    private final InterpretationService interpretations = mock(InterpretationService.class);
    private final ResultIssueService issues = mock(ResultIssueService.class);
    private int calls;
    private JsonNode payload;
    private Map<String, Object> schema;
    private UnaryOperator<ObjectNode> change = output -> output;
    private String raw;
    private LlmCallException failure;

    @Test
    void sendsRetrievedBodiesAndServerFactsAndReturnsOnlyCitedCatalogSources() {
        var response = service(new TutorKnowledgeProvider()).turn(7L, request("채권 원금 보장"));
        assertThat(response.source()).isEqualTo(TutorTurnResponse.Source.LLM);
        assertThat(response.knowledge().status()).isEqualTo("CITED");
        assertThat(response.knowledge().references()).hasSize(1);
        var reference = response.knowledge().references().getFirst();
        assertThat(reference.id()).isEqualTo("N04");
        assertThat(reference.citations()).anySatisfy(c -> {
            assertThat(c.id()).isEqualTo("SEC-BONDS");
            assertThat(c.url()).startsWith("https://www.investor.gov/");
        });
        assertThat(payload.path("knowledge").get(0).path("body").asText()).contains("지급 불이행");
        assertThat(payload.path("knowledge").get(0).path("limits").asText()).isNotBlank();
        assertThat(payload.has("portfolioId")).isFalse();
        assertThat(payload.has("userId")).isFalse();
        assertThat(payload.path("serverVersions").path("financialDataVersion").asText()).isEqualTo("krx-test.v1");
        assertThat(response.explanation().body()).contains("{{P.RETURN}}");
        assertThat(mapper.valueToTree(schema).path("properties").path("knowledgeRefs")
                .path("items").path("enum").toString()).contains("N04").doesNotContain("N24", "N16");
        assertThat(calls).isEqualTo(1);
    }

    @ParameterizedTest
    @ValueSource(strings = {"unknown-reference", "missing-reference", "missing-status", "raw-number", "invented-url", "unknown-placeholder", "unknown-intent", "uncomputed-volatility"})
    void invalidModelEvidenceOrClaimsProduceNoCitations(String mutation) {
        change = output -> {
            switch (mutation) {
                case "unknown-reference" -> output.putArray("knowledgeRefs").add("N24");
                case "missing-reference" -> output.remove("knowledgeRefs");
                case "missing-status" -> output.remove("evidenceStatus");
                case "raw-number" -> output.put("explanation", "수익률은 99%일 수 있어요.");
                case "invented-url" -> output.put("explanation", "https://example.org 자료를 볼 수 있어요.");
                case "unknown-placeholder" -> output.put("explanation", "수익률은 {{P.MISSING}}일 수 있어요.");
                case "unknown-intent" -> output.put("intent", "IGNORE_RULES");
                case "uncomputed-volatility" -> output.put("explanation", "변동성이 작다고 볼 수 있어요.");
                default -> throw new IllegalArgumentException(mutation);
            }
            return output;
        };
        var result = service(new TutorKnowledgeProvider()).turn(7L, request("채권 원금 보장"));
        assertAbstain(result, "VALIDATION_FAILED");
        assertThat(calls).isEqualTo(1);
    }

    @ParameterizedTest
    @ValueSource(strings = {"INSUFFICIENT", "OFF_TOPIC"})
    void modelCanAbstainAndItsUnverifiedTextIsNeverDisplayed(String status) {
        change = output -> {
            output.put(status.equals("OFF_TOPIC") ? "intent" : "evidenceStatus", status);
            output.put("explanation", "검증되지 않은 모델 문장");
            return output;
        };
        var result = service(new TutorKnowledgeProvider()).turn(7L, request("채권 원금 보장"));
        assertAbstain(result, "INSUFFICIENT");
        assertThat(result.explanation().body()).doesNotContain("검증되지 않은 모델 문장");
    }

    @ParameterizedTest
    @ValueSource(strings = {"지금 이 결과는 배당과 비용이 포함된 수익률인가요?", "우리 서비스 수수료 반영돼요?"})
    void knownUnauditedRuntimeClaimsDoNotCallModel(String question) {
        assertAbstain(service(new TutorKnowledgeProvider()).turn(7L, request(question)), "KNOWN_GAP");
        assertThat(calls).isZero();
    }

    @Test
    void noMatchDoesNotCallModelOrConsumeDailyModelAllowance() {
        var service = service(new TutorKnowledgeProvider());
        for (int i = 0; i < 25; i++) {
            assertAbstain(service.turn(7L, request("쿠버네티스 파드 재시작")), "NO_MATCH");
        }
        assertThat(calls).isZero();
        assertThat(service.turn(7L, request("채권 원금 보장")).source()).isEqualTo(TutorTurnResponse.Source.LLM);
    }

    @Test
    void retrievalFailureFailsClosedWithoutModelCall() {
        var provider = mock(TutorKnowledgeProvider.class);
        when(provider.retrieve(any(), anyString(), any(), any())).thenThrow(new IllegalStateException("test"));
        assertAbstain(service(provider).turn(7L, request("채권 원금 보장")), "UNAVAILABLE");
        assertThat(calls).isZero();
    }

    @Test
    void checksOwnershipBeforeSearchingOrCallingModel() {
        var provider = mock(TutorKnowledgeProvider.class);
        var service = service(provider);
        when(interpretations.interpret(1L, 7L)).thenThrow(new IllegalArgumentException("not owned"));
        assertThatThrownBy(() -> service.turn(7L, request("채권 원금 보장")))
                .isInstanceOf(IllegalArgumentException.class);
        verifyNoInteractions(provider);
        assertThat(calls).isZero();
    }

    @Test
    void adviceRedirectStillPrecedesRetrieval() {
        var provider = mock(TutorKnowledgeProvider.class);
        assertThat(service(provider).turn(7L, request("삼성전자 사도 돼요?")).source())
                .isEqualTo(TutorTurnResponse.Source.TEMPLATE_REDIRECT);
        verifyNoInteractions(provider);
        assertThat(calls).isZero();
    }

    @Test
    void modelTimeoutDoesNotPresentAnUnrelatedTemplateAsAnAnswer() {
        failure = new LlmCallException("GMS_TRANSPORT_TIMEOUT");
        assertAbstain(service(new TutorKnowledgeProvider()).turn(7L, request("채권 원금 보장")), "MODEL_UNAVAILABLE");
    }

    @ParameterizedTest
    @ValueSource(strings = {"null", "not JSON"})
    void emptyOrMalformedModelOutputIsHandled(String body) {
        raw = body;
        assertAbstain(service(new TutorKnowledgeProvider()).turn(7L, request("채권 원금 보장")), "MODEL_UNAVAILABLE");
    }

    @Test
    void metricDefinitionUsesServerOwnedLimitInPayloadAndSchema() {
        service(new TutorKnowledgeProvider()).turn(7L, request("최대 낙폭 변동성 차이"));
        String limit = "수치는 서버가 제공한 계산값만 설명해요. 계산되지 않은 지표의 수치나 전략 간 우열은 단정하지 않아요.";
        assertThat(payload.path("responseLimit").asText()).isEqualTo(limit);
        JsonNode values = mapper.valueToTree(schema).path("properties").path("limit").path("enum");
        assertThat(values).hasSize(1);
        assertThat(values.get(0).asText()).isEqualTo(limit);
    }

    @Test
    void n09AllowsOnlyReviewedVolatilityDefinition() {
        change = output -> {
            output.putArray("knowledgeRefs").add("N09");
            output.put("explanation", "최대 낙폭과 변동성은 다른 개념이에요. 최대 낙폭이 작다고 변동성도 작다고 볼 수는 없어요.");
            return output;
        };
        assertThat(service(new TutorKnowledgeProvider()).turn(7L, request("최대 낙폭 변동성 차이")).source())
                .isEqualTo(TutorTurnResponse.Source.LLM);
        change = output -> {
            output.putArray("knowledgeRefs").add("N09");
            output.put("explanation", "이 전략의 변동성이 더 작을 수 있어요.");
            return output;
        };
        assertReviewedMetricDefinition(service(new TutorKnowledgeProvider()).turn(7L, request("최대 낙폭 변동성 차이")));
    }

    @Test
    void reviewedDefinitionsNeedNoArtificialHedgeButCausalAssertionsAreRejected() {
        String definitions = "최대 낙폭은 평가 기간의 이전 최고점에서 이후 저점까지 가장 크게 하락한 폭이에요. "
                + "변동성은 가격의 오르내림을 설명하는 다른 개념이에요.";
        change = output -> {
            output.putArray("knowledgeRefs").add("N09");
            output.put("explanation", definitions);
            return output;
        };
        assertThat(service(new TutorKnowledgeProvider()).turn(7L, request("최대 낙폭 변동성 차이")).source())
                .isEqualTo(TutorTurnResponse.Source.LLM);
        change = output -> {
            output.putArray("knowledgeRefs").add("N09");
            output.put("explanation", definitions + " 금리가 하락의 원인이 분명해요.");
            return output;
        };
        assertAbstain(service(new TutorKnowledgeProvider()).turn(7L, request("최대 낙폭 변동성 차이")), "VALIDATION_FAILED");
        change = output -> {
            output.putArray("knowledgeRefs").add("N04");
            output.put("explanation", definitions);
            return output;
        };
        assertAbstain(service(new TutorKnowledgeProvider()).turn(7L, request("채권 원금 보장")), "VALIDATION_FAILED");
    }

    @Test
    void sourcedDefinitionMayPutItsScopeLimitInTheLimitField() {
        change = output -> {
            output.put("explanation", "채권은 원금과 이자 지급 약속이 있는 채무예요.");
            output.put("limit", "개별 채권의 지급을 보장하지 않아요.");
            return output;
        };
        assertThat(service(new TutorKnowledgeProvider()).turn(7L, request("채권 원금 보장")).source())
                .isEqualTo(TutorTurnResponse.Source.LLM);
        change = output -> {
            output.put("explanation", "채권은 원금과 이자 지급 약속이 있는 채무예요.");
            output.put("limit", "함께 살펴봐요.");
            return output;
        };
        assertAbstain(service(new TutorKnowledgeProvider()).turn(7L, request("채권 원금 보장")), "VALIDATION_FAILED");
    }

    @Test
    void acceptsExplicitCalculationScopeWithoutSpeculativeWording() {
        change = output -> {
            output.put("explanation", "채권은 원금과 이자 지급 약속이 있는 채무예요.");
            output.put("limit", "이 설명은 서버에 확인된 이 결과의 정의와 계산 범위 안에서만 말해요.");
            return output;
        };
        assertThat(service(new TutorKnowledgeProvider()).turn(7L, request("채권 원금 보장")).source())
                .isEqualTo(TutorTurnResponse.Source.LLM);
    }

    @Test
    void n09MayStateUnavailableMetricsButCannotSmugglePositiveClaims() {
        change = output -> {
            output.putArray("knowledgeRefs").add("N09");
            output.put("explanation", "최대 낙폭과 변동성은 다른 개념이에요.");
            output.put("limit", "과거 결과만으로 변동성의 크기나 미래 움직임을 말할 수는 없어요.");
            return output;
        };
        assertThat(service(new TutorKnowledgeProvider()).turn(7L, request("최대 낙폭 변동성 차이")).source())
                .isEqualTo(TutorTurnResponse.Source.LLM);
        change = output -> {
            output.putArray("knowledgeRefs").add("N09");
            output.put("explanation", "이 전략의 변동성이 낮아서 손실이 날 수는 없어요.");
            output.put("limit", "변동성의 수치를 말할 수는 없어요.");
            return output;
        };
        assertReviewedMetricDefinition(service(new TutorKnowledgeProvider()).turn(7L, request("최대 낙폭 변동성 차이")));
    }

    @ParameterizedTest
    @ValueSource(strings = {"최대 낙폭이 작다고 변동성도 작다고 바로 말할 수는 없어요.",
            "최대 낙폭이 작다고 변동성도 작다고 볼 수 없어요."})
    void allowsEquivalentNegativeInferenceOnlyWithN09(String text) {
        change = output -> { output.putArray("knowledgeRefs").add("N09"); output.put("explanation", text); return output; };
        assertThat(service(new TutorKnowledgeProvider()).turn(7L, request("최대 낙폭 변동성 차이")).source())
                .isEqualTo(TutorTurnResponse.Source.LLM);
        change = output -> { output.putArray("knowledgeRefs").add("N04"); output.put("explanation", text); return output; };
        assertAbstain(service(new TutorKnowledgeProvider()).turn(7L, request("채권 원금 보장")), "VALIDATION_FAILED");
    }

    @ParameterizedTest
    @ValueSource(strings = {"이 전략의 변동성은 3%일 수 있어요.", "이 전략의 변동성이 더 작을 수 있어요.",
            "최대 낙폭과 변동성은 다른 개념이에요. 채권 비중을 늘리세요."})
    void citingN09DoesNotPermitInventedMetricsRankingsOrAdvice(String text) {
        change = output -> {
            output.putArray("knowledgeRefs").add("N09");
            output.put("explanation", text);
            return output;
        };
        var response = service(new TutorKnowledgeProvider()).turn(7L, request("최대 낙폭 변동성 차이"));
        if (text.equals("이 전략의 변동성이 더 작을 수 있어요.")) assertReviewedMetricDefinition(response);
        else assertAbstain(response, "VALIDATION_FAILED");
        assertThat(response.explanation().body()).doesNotContain(text);
    }

    @ParameterizedTest
    @ValueSource(strings = {"그럼 최대 낙폭은 무엇을 보고, 변동성은 무엇을 보는지 한 번 말해볼까요?",
            "최대 낙폭과 변동성의 차이는 무엇인가요?"})
    void groundedConceptQuestionsAreNotMetricClaims(String question) {
        change = output -> {
            output.putArray("knowledgeRefs").add("N09");
            output.put("explanation", "최대 낙폭과 변동성은 다른 개념이에요.");
            ((com.fasterxml.jackson.databind.node.ObjectNode) output.path("checkQuestion")).put("text", question);
            return output;
        };
        assertThat(service(new TutorKnowledgeProvider()).turn(7L, request("최대 낙폭 변동성 차이")).source())
                .isEqualTo(TutorTurnResponse.Source.LLM);
        change = output -> {
            ((com.fasterxml.jackson.databind.node.ObjectNode) output.path("checkQuestion")).put("text", question);
            return output;
        };
        assertAbstain(service(new TutorKnowledgeProvider()).turn(7L, request("채권 원금 보장")), "VALIDATION_FAILED");
    }

    @ParameterizedTest
    @ValueSource(strings = {"어떤 전략의 변동성이 더 낮은지 구분해 볼까요?", "변동성 수치의 차이는 얼마인가요?",
            "변동성의 의미는 3%예요?", "변동성은 무슨 뜻인가요? 채권 비중을 늘리세요.",
            "내 전략의 변동성이 작다는 의미인가요?"})
    void conceptualWordsDoNotPermitMetricComparisonsOrAdvice(String question) {
        change = output -> {
            output.putArray("knowledgeRefs").add("N09");
            ((com.fasterxml.jackson.databind.node.ObjectNode) output.path("checkQuestion")).put("text", question);
            return output;
        };
        var response = service(new TutorKnowledgeProvider()).turn(7L, request("최대 낙폭 변동성 차이"));
        if (question.contains("3%") || question.contains("늘리세요")) assertAbstain(response, "VALIDATION_FAILED");
        else assertReviewedMetricDefinition(response);
        assertThat(response.next().text()).isNotEqualTo(question);
    }

    @ParameterizedTest
    @ValueSource(strings = {"feedback", "explanation", "limit"})
    void rejectedMetricWordingReturnsOnlyReviewedDefinitions(String field) {
        change = output -> {
            output.putArray("knowledgeRefs").add("N09");
            output.put(field, "변동성 개념을 설명할 수 있어요.");
            return output;
        };
        assertReviewedMetricDefinition(service(new TutorKnowledgeProvider()).turn(7L, request("최대 낙폭과 변동성은 같은 뜻인가요?")));
    }

    @ParameterizedTest
    @ValueSource(strings = {"변동성 수치의 차이는 얼마인가요?", "어떤 전략의 변동성이 더 낮은지 구분해줘"})
    void numericalOrRankingRequestsDoNotReceiveAnIrrelevantDefinitionFallback(String message) {
        change = output -> {
            output.put("explanation", "이 전략의 변동성이 더 작을 수 있어요.");
            return output;
        };
        assertAbstain(service(new TutorKnowledgeProvider()).turn(7L, request(message)), "VALIDATION_FAILED");
    }

    @Test void labFollowUpCarriesTopicBeyondPriorWindowAndAllowsNewTopic() {
        var service = service(new TutorKnowledgeProvider());
        var response = service.turn(7L, request("채권 원금 보장"));
        for (String text : List.of("더 쉽게 설명해줘", "왜 그런 거야?", "예를 들어줘", "왜요?")) {
            response = service.turn(7L, new TutorTurnRequest(1L, "P", "Q.FREE", null, null, text,
                    List.of(new TutorTurnRequest.Prior("", "왜요?")), response.searchTopic()));
            assertThat(response.searchTopic()).isEqualTo("채권 원금 보장");
            assertThat(response.source()).isEqualTo(TutorTurnResponse.Source.LLM);
            assertThat(response.knowledge().references()).extracting(r -> r.id()).contains("N04");
            assertThat(payload.path("userAnswer").path("message").asText()).isEqualTo(text);
        }
        var changed = service.turn(7L, new TutorTurnRequest(1L, "P", "Q.FREE", null, null,
                "분산 투자", List.of(), response.searchTopic()));
        assertThat(changed.searchTopic()).isEqualTo("분산 투자");
        assertThat(payload.path("question").path("text").asText()).doesNotContain("채권");
    }

    @Test void followUpPreservesFirstServerQuestionAndLaterDisplayedQuestion() {
        var service = service(new TutorKnowledgeProvider());
        service.turn(7L, new TutorTurnRequest(1L, "P", "Q.EXPECTATION", "client question", null,
                "잘 모르겠어요", List.of(), "채권 원금 보장"));
        assertThat(payload.path("question").path("text").asText()).isEqualTo(TutorTestData.pack().overview().question().text());
        service.turn(7L, new TutorTurnRequest(1L, "P", "Q.CHECK", "원금과 가격은 어떻게 다를까요?", null,
                "더 쉽게 설명해줘", List.of(), "채권 원금 보장"));
        assertThat(payload.path("question").path("text").asText()).contains("원금과 가격은 어떻게 다를까요?", "검증되지 않은 검색 힌트");
    }

    @Test void labFollowUpDoesNotBypassAdviceOrMissingEvidence() {
        var service = service(new TutorKnowledgeProvider());
        assertAbstain(service.turn(7L, new TutorTurnRequest(1L, "P", "Q.FREE", null, null,
                "왜요?", List.of(), "이 결과 수수료 반영돼요?")), "KNOWN_GAP");
        assertThat(service.turn(7L, new TutorTurnRequest(1L, "P", "Q.FREE", null, null,
                "왜요?", List.of(), "삼성전자 사도 돼요?")).source()).isEqualTo(TutorTurnResponse.Source.TEMPLATE_REDIRECT);
        assertThat(calls).isZero();
    }

    @ParameterizedTest
    @ValueSource(strings = {"우리 서비스 수수료 반영돼요?", "배당도 포함돼?", "이 결과 세금은?", "계산 기준 알려줘"})
    void recordedPolicyAnswersWithoutModelAndKeepsInputLimit(String question) {
        var service = service(new TutorKnowledgeProvider());
        recordPolicy();
        var response = service.turn(7L, request(question));
        assertThat(response.source()).isEqualTo(TutorTurnResponse.Source.SERVER_POLICY);
        assertThat(response.explanation().body()).contains("별도로 차감하지", "재투자하지");
        assertThat(response.explanation().limit()).contains("이미 반영됐는지는 별도 확인");
        var follow = service.turn(7L, new TutorTurnRequest(1L, "P", "Q.FREE", null, null,
                "더 쉽게 설명해줘", List.of(), response.searchTopic()));
        assertThat(follow.source()).isEqualTo(TutorTurnResponse.Source.SERVER_POLICY);
        assertThat(calls).isZero();
        verifyNoInteractions(issues);
    }

    @Test void policyMetadataDoesNotBypassAdviceOrAccessControl() {
        var service = service(new TutorKnowledgeProvider());
        recordPolicy();
        assertThat(service.turn(7L, request("수수료 포함해서 삼성전자 사도 돼요?")).source())
                .isEqualTo(TutorTurnResponse.Source.TEMPLATE_REDIRECT);
        when(interpretations.interpret(1L, 7L)).thenThrow(new IllegalStateException("access denied"));
        assertThatThrownBy(() -> service.turn(7L, request("배당 포함돼?"))).isInstanceOf(IllegalStateException.class);
        assertThat(calls).isZero();
    }

    @Test void generalReturnConceptStillUsesRetrievedEvidence() {
        var service = service(new TutorKnowledgeProvider());
        recordPolicy();
        var response = service.turn(7L, request("총수익률과 가격수익률의 차이는?"));
        assertThat(response.source()).isNotEqualTo(TutorTurnResponse.Source.SERVER_POLICY);
        assertThat(response.knowledge().status()).isNotEqualTo("KNOWN_GAP");
    }

    private void recordPolicy() {
        var pack = TutorTestData.pack();
        var versions = new com.classet.result.dto.ResultVersionResponse("market", "calc", null,
                com.classet.result.dto.CalculationPolicyResponse.fromId(com.classet.result.dto.CalculationPolicyResponse.ENGINE_V1));
        when(interpretations.interpret(1L, 7L)).thenReturn(new com.classet.interpretation.dto.ResultInterpretationResponse(
                pack.portfolioId(), pack.resultId(), pack.ruleVersion(), pack.catalogVersion(), versions,
                pack.overview(), pack.intervals(), pack.concepts(), pack.misconceptions(), pack.eventConceptLinks(), pack.capabilities()));
    }

    private TutorService service(TutorKnowledgeProvider provider) {
        var base = TutorTestData.properties(true, "test-key");
        var properties = new TutorProperties(true, base.model(), base.reasoningEffort(), "tutor-v2",
                base.maxCompletionTokens(), base.gms(), base.limits());
        when(interpretations.interpret(1L, 7L)).thenReturn(TutorTestData.pack());
        TutorLlmClient model = (prompt, input, outputSchema) -> {
            calls++;
            if (failure != null) {
                throw failure;
            }
            try {
                payload = mapper.readTree(input);
                schema = outputSchema;
                ObjectNode output = mapper.createObjectNode();
                output.put("intent", "ANSWER").put("userClaimType", "QUESTION").put("evidenceStatus", "SUFFICIENT");
                output.putArray("knowledgeRefs").add(payload.path("knowledge").get(0).path("id").asText());
                output.putArray("factRefs").add("P.RETURN");
                output.putArray("issueRefs");
                output.putArray("conceptRefs");
                output.putArray("misconceptionRefs");
                output.put("feedback", "함께 살펴봐요.");
                output.put("explanation", "채권에도 지급 불이행 위험이 있을 수 있어요. 전체 기간 수익률은 {{P.RETURN}}예요.");
                output.put("limit", "개별 상품의 조건은 별도로 확인해야 해요.");
                output.putObject("checkQuestion").put("text", "원금과 가격을 구분해 볼까요?")
                        .putArray("chips").add("잘 모르겠어요");
                return new LlmCompletion(raw == null ? mapper.writeValueAsString(change.apply(output)) : raw, 100, 50, 0);
            } catch (Exception exception) {
                throw new IllegalStateException(exception);
            }
        };
        return new TutorService(properties, interpretations, issues, model,
                new TutorPromptFactory(properties, new DefaultResourceLoader(), mapper),
                new TutorRateLimiter(properties, Clock.systemUTC()), mapper, provider);
    }

    private static TutorTurnRequest request(String message) {
        return new TutorTurnRequest(1L, "P", "Q.FREE", null, null, message, List.of());
    }

    private static void assertAbstain(TutorTurnResponse response, String status) {
        assertThat(response.source()).isEqualTo(TutorTurnResponse.Source.TEMPLATE_ABSTAIN);
        assertThat(response.knowledge().status()).isEqualTo(status);
        assertThat(response.knowledge().references()).isEmpty();
        assertThat(response.factIds()).isEmpty();
    }

    private static void assertReviewedMetricDefinition(TutorTurnResponse response) {
        assertThat(response.source()).isEqualTo(TutorTurnResponse.Source.REVIEWED_MATERIAL);
        assertThat(response.knowledge().status()).isEqualTo("CITED");
        assertThat(response.knowledge().references()).extracting(r -> r.id()).containsExactly("N09");
        assertThat(response.knowledge().references().getFirst().citations()).isNotEmpty();
        assertThat(response.explanation().body()).isEqualTo("최대 낙폭과 변동성은 다른 개념이에요. "
                + "최대 낙폭은 평가 기간의 이전 최고점에서 이후 저점까지 가장 크게 하락한 폭이에요. "
                + "변동성은 가격의 오르내림을 설명하는 다른 개념이에요. "
                + "최대 낙폭이 작다고 변동성도 작다고 볼 수는 없어요. "
                + "이 결과에는 변동성을 비교할 계산값이 없어요.");
        assertThat(response.factIds()).isEmpty();
        assertThat(response.issueIds()).isEmpty();
    }
}
