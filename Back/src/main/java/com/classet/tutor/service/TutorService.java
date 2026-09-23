package com.classet.tutor.service;

import com.classet.global.exception.BusinessException;
import com.classet.global.exception.CommonErrorCode;
import com.classet.interpretation.dto.ResultInterpretationResponse;
import com.classet.interpretation.service.InterpretationService;
import com.classet.result.dto.MatchedIssueResponse;
import com.classet.result.dto.ResultIssuesResponse;
import com.classet.result.service.ResultIssueService;
import com.classet.tutor.config.TutorProperties;
import com.classet.tutor.domain.AdviceFilter;
import com.classet.tutor.domain.TutorContext;
import com.classet.tutor.domain.TutorFollowUp;
import com.classet.tutor.domain.TutorKnowledge;
import com.classet.tutor.domain.TutorModelOutput;
import com.classet.tutor.domain.TutorOutputValidator;
import com.classet.tutor.domain.TutorPromptFactory;
import com.classet.tutor.domain.TutorStage;
import com.classet.tutor.domain.TutorTemplates;
import com.classet.tutor.dto.TutorTurnRequest;
import com.classet.tutor.dto.TutorTurnResponse;
import com.classet.tutor.exception.TutorErrorCode;
import com.classet.tutor.llm.LlmCallException;
import com.classet.tutor.llm.LlmCompletion;
import com.classet.tutor.llm.TutorLlmClient;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.ObjectReader;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * AI 결과 해석 튜터 한 턴을 처리한다.
 *
 * <p>트랜잭션을 두지 않는다. 결과 해석 묶음과 경제 이슈는 각자의 짧은 트랜잭션에서 읽고 끝나며, GMS 호출은
 * DB 커넥션을 잡지 않은 채로 한다. 화면에는 검증을 통과한 문장만 나가고, 호출·검증이 실패하면 준비된
 * 설명으로 대신한다. 로그에는 사용자 글과 키를 남기지 않는다.
 */
@Service
public class TutorService {

    static final String CAUSAL_NOTICE = "이 결과만으로 원인이라고 확인할 수는 없어요. 가능한 설명 중 하나로 함께 살펴봐요.";
    static final String VOLATILITY_MISCONCEPTION = "M.SMALL_MDD_LOW_VOLATILITY";
    private static final Logger log = LoggerFactory.getLogger(TutorService.class);
    private static final Pattern CAUSAL_GUESS = Pattern.compile(
            "(때문|탓|원인|올라서|내려서|떨어져서|올라가서|하락해서|상승해서)");

    private final TutorProperties properties;
    private final InterpretationService interpretationService;
    private final ResultIssueService resultIssueService;
    private final TutorLlmClient llmClient;
    private final TutorPromptFactory promptFactory;
    private final TutorRateLimiter rateLimiter;
    private final ObjectReader outputReader;
    private final AdviceFilter adviceFilter = new AdviceFilter();
    private final TutorOutputValidator validator = new TutorOutputValidator();
    private final TutorTemplates templates = new TutorTemplates();
    private final TutorKnowledgeProvider knowledgeProvider;

    public TutorService(
            TutorProperties properties,
            InterpretationService interpretationService,
            ResultIssueService resultIssueService,
            TutorLlmClient llmClient,
            TutorPromptFactory promptFactory,
            TutorRateLimiter rateLimiter,
            ObjectMapper objectMapper) {
        this(properties, interpretationService, resultIssueService, llmClient, promptFactory, rateLimiter,
                objectMapper, new TutorKnowledgeProvider());
    }

    @Autowired
    public TutorService(TutorProperties properties, InterpretationService interpretationService,
                        ResultIssueService resultIssueService, TutorLlmClient llmClient,
                        TutorPromptFactory promptFactory, TutorRateLimiter rateLimiter,
                        ObjectMapper objectMapper, TutorKnowledgeProvider knowledgeProvider) {
        this.properties = properties;
        this.interpretationService = interpretationService;
        this.resultIssueService = resultIssueService;
        this.llmClient = llmClient;
        this.promptFactory = promptFactory;
        this.rateLimiter = rateLimiter;
        this.knowledgeProvider = knowledgeProvider;
        this.outputReader = objectMapper.readerFor(TutorModelOutput.class)
                .with(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES);
    }

    public TutorTurnResponse turn(Long userId, TutorTurnRequest request) {
        if (!properties.available()) {
            throw new BusinessException(TutorErrorCode.TUTOR_DISABLED);
        }
        String message = normalize(request.message());
        TutorStage stage = stage(request, message);
        ResultInterpretationResponse pack = interpretationService.interpret(request.portfolioId(), userId);
        ResultInterpretationResponse.Scope scope = scope(pack, request.scopeId());
        ResultInterpretationResponse.Choice choice = choice(scope, stage, request.choiceId());
        String serverTopic = pack.concepts().stream().filter(c -> scope.explanations().stream()
                        .anyMatch(e -> e.conceptId().equals(c.id())))
                .map(ResultInterpretationResponse.Concept::title).collect(Collectors.joining(" "));
        var followUp = TutorFollowUp.resolve(message, request.searchTopic(), request.prior(), serverTopic);
        String turnId = UUID.randomUUID().toString();
        String notice = message != null && CAUSAL_GUESS.matcher(message).find() ? CAUSAL_NOTICE : null;

        if (adviceFilter.isAdviceRequest(message) || (followUp.inherited() && adviceFilter.isAdviceRequest(followUp.query()))) {
            TutorContext context = context(stage, pack, scope, List.of(), choice, message, request);
            logTurn(turnId, TutorTurnResponse.Source.TEMPLATE_REDIRECT, 0L, null, List.of("ADVICE_FILTER"));
            return templates.redirect(turnId, context, notice).withSearchTopic(followUp.query());
        }
        TutorKnowledge evidence = knowledge(stage, followUp.query().isBlank() ? message : followUp.query(), pack, scope);
        TutorContext context = context(stage, pack, scope, List.of(), choice, message, request).withKnowledge(evidence).withFollowUp(followUp);
        if (templates.hasRecordedPolicy(context)) {
            return templates.calculationPolicy(turnId, context).withSearchTopic(followUp.query());
        }
        if (evidence.enabled() && evidence.status() != TutorKnowledge.Status.READY) {
            logTurn(turnId, TutorTurnResponse.Source.TEMPLATE_ABSTAIN, 0L, null, List.of(evidence.status().name()));
            return templates.abstain(turnId, context, evidence.status().name(), notice).withSearchTopic(followUp.query());
        }
        try (TutorRateLimiter.Permit permit = rateLimiter.acquire(userId)) {
            List<MatchedIssueResponse> events = events(userId, request.portfolioId(), scope);
            context = context(stage, pack, scope, events, choice, message, request).withKnowledge(evidence).withFollowUp(followUp);
            return answer(turnId, context, notice).withSearchTopic(followUp.query());
        }
    }

    /** Invoked only with server-built context, never deserialized HTTP context. */
    public TutorTurnResponse learningTurn(Long userId, TutorContext context, boolean beforeDecision, String searchTopic) {
        if (!properties.available() || !"tutor-v2".equals(properties.promptVersion())) {
            throw new BusinessException(TutorErrorCode.TUTOR_DISABLED);
        }
        String turnId = UUID.randomUUID().toString();
        if (beforeDecision && (laterOutcome(context.message()) || laterOutcome(searchTopic))) {
            return templates.beforeDecisionOutcome(turnId, context);
        }
        if (adviceFilter.isAdviceRequest(context.message()) || adviceFilter.isAdviceRequest(searchTopic)) {
            return templates.learningRedirect(turnId, context);
        }
        if (!beforeDecision && templates.hasRecordedPolicy(context)) {
            return templates.calculationPolicy(turnId, context);
        }
        if (context.knowledge().status() != TutorKnowledge.Status.READY) {
            return templates.abstain(turnId, context, context.knowledge().status().name(), null);
        }
        // Pretrained model history cannot be date-filtered: return only reviewed passages before a decision.
        if (beforeDecision) return templates.learningSources(turnId, context);
        try (TutorRateLimiter.Permit permit = rateLimiter.acquire(userId)) {
            return answer(turnId, context, null);
        }
    }

    private static boolean laterOutcome(String message) {
        if (message == null) return false;
        String text = java.text.Normalizer.normalize(message, java.text.Normalizer.Form.NFKC)
                .replaceAll("[\\p{Cf}\\s\\p{Z}]", "");
        return text.matches(".*(?:선택일|기준일|결정일|선택시점|기준시점|결정시점)(?:이후|뒤|후).*"
                + "|.*(?:미래|나중|앞으로|그뒤|그후).*(?:결과|수익|하락|상승|시장|주가).*"
                + "|.*(?:이후|나중).*(?:실제|결과|수익률|얼마).*");
    }

    private TutorKnowledge knowledge(TutorStage stage, String message, ResultInterpretationResponse pack,
                                     ResultInterpretationResponse.Scope scope) {
        if (!"tutor-v2".equals(properties.promptVersion())) {
            return TutorKnowledge.disabled();
        }
        try {
            return knowledgeProvider.retrieve(stage, message, pack, scope);
        } catch (RuntimeException exception) {
            log.warn("튜터 근거 검색 실패 cause={}", exception.getClass().getSimpleName());
            return new TutorKnowledge(TutorKnowledge.Status.UNAVAILABLE, null, null, List.of(), pack.versions());
        }
    }

    private TutorTurnResponse answer(String turnId, TutorContext context, String notice) {
        long started = System.nanoTime();
        LlmCompletion completion = null;
        try {
            completion = llmClient.complete(promptFactory.developerPrompt(), promptFactory.userPayload(context),
                    promptFactory.outputSchema(context));
            TutorModelOutput output = validator.withUsableChips(parse(completion.content()));
            if (output == null) {
                throw new LlmCallException("GMS_EMPTY_OUTPUT");
            }
            if (TutorModelOutput.ADVICE_REQUEST.equals(output.userClaimType())) {
                logTurn(turnId, TutorTurnResponse.Source.TEMPLATE_REDIRECT, started, completion, List.of("ADVICE_MODEL"));
                if (context.scope().scopeId().startsWith("C")) return templates.learningRedirect(turnId, context);
                return templates.redirect(turnId, context, notice);
            }
            if (context.knowledge().enabled() && ("INSUFFICIENT".equals(output.evidenceStatus())
                    || "OFF_TOPIC".equals(output.intent()))) {
                logTurn(turnId, TutorTurnResponse.Source.TEMPLATE_ABSTAIN, started, completion, List.of("INSUFFICIENT"));
                return templates.abstain(turnId, context, "INSUFFICIENT", notice);
            }
            List<String> violations = validator.validate(output, allowed(context));
            if (!violations.isEmpty()) {
                if (context.knowledge().enabled()) {
                    var reviewed = templates.reviewedMetricDefinition(turnId, context, violations);
                    if (reviewed.isPresent()) {
                        logTurn(turnId, TutorTurnResponse.Source.REVIEWED_MATERIAL, started, completion, violations);
                        return reviewed.get();
                    }
                    logTurn(turnId, TutorTurnResponse.Source.TEMPLATE_ABSTAIN, started, completion, violations);
                    return templates.abstain(turnId, context, "VALIDATION_FAILED", notice);
                }
                logTurn(turnId, TutorTurnResponse.Source.TEMPLATE_FALLBACK, started, completion, violations);
                return templates.fallback(turnId, context, notice);
            }
            logTurn(turnId, TutorTurnResponse.Source.LLM, started, completion, List.of());
            return response(turnId, context, output, notice);
        } catch (LlmCallException exception) {
            if (context.knowledge().enabled()) {
                logTurn(turnId, TutorTurnResponse.Source.TEMPLATE_ABSTAIN, started, completion, List.of(exception.code()));
                return templates.abstain(turnId, context, "MODEL_UNAVAILABLE", notice);
            }
            logTurn(turnId, TutorTurnResponse.Source.TEMPLATE_FALLBACK, started, completion, List.of(exception.code()));
            return templates.fallback(turnId, context, notice);
        }
    }

    private TutorTurnResponse response(String turnId, TutorContext context, TutorModelOutput output, String notice) {
        List<String> misconceptionIds = new ArrayList<>(distinct(output.misconceptionRefs()));
        if (context.message() != null && context.message().contains("변동성")
                && context.misconceptions().stream().anyMatch(m -> VOLATILITY_MISCONCEPTION.equals(m.id()))
                && !misconceptionIds.contains(VOLATILITY_MISCONCEPTION)) {
            misconceptionIds.add(VOLATILITY_MISCONCEPTION);
        }
        String limit = output.limit() == null || output.limit().isBlank()
                ? context.scope().limits().getFirst()
                : output.limit();
        // 선택지만 누른 턴에는 짐작이라고 볼 글이 없으므로 모델의 분류를 받지 않는다
        boolean modelSawGuess = context.message() != null
                && TutorModelOutput.CAUSAL_GUESS.equals(output.userClaimType());
        String resolvedNotice = notice == null && modelSawGuess ? CAUSAL_NOTICE : notice;
        return new TutorTurnResponse(turnId, TutorTurnResponse.Source.LLM, context.scope().scopeId(),
                distinct(output.factRefs()), distinct(output.issueRefs()),
                new TutorTurnResponse.Explanation(output.feedback(), output.explanation(), limit,
                        distinct(output.conceptRefs()), List.copyOf(misconceptionIds)),
                new TutorTurnResponse.NextQuestion(context.stage().nextQuestionId(),
                        output.checkQuestion().text(), List.copyOf(output.checkQuestion().chips())),
                resolvedNotice, citedKnowledge(context, output));
    }

    private static TutorTurnResponse.Knowledge citedKnowledge(TutorContext context, TutorModelOutput output) {
        if (!context.knowledge().enabled()) {
            return null;
        }
        var references = context.knowledge().hits().stream()
                .filter(hit -> output.knowledgeRefs().contains(hit.chunkId()))
                .map(hit -> new TutorTurnResponse.Reference(hit.chunkId(), hit.title(), hit.limits(),
                        hit.sources().stream().map(s -> new TutorTurnResponse.Citation(s.id(),
                                "project_first_party".equals(s.authority()) ? "서비스 계산·학습 기준" : s.title(),
                                s.authority(), s.url())).toList())).toList();
        return new TutorTurnResponse.Knowledge("CITED", context.knowledge().corpusVersion(),
                context.knowledge().retrieverVersion(), references);
    }

    private TutorStage stage(TutorTurnRequest request, String message) {
        TutorStage stage = TutorStage.fromQuestionId(request.questionId()).orElseThrow(TutorService::invalid);
        boolean hasChoice = request.choiceId() != null && !request.choiceId().isBlank();
        if ((!hasChoice && message == null) || (hasChoice && stage != TutorStage.EXPECTATION)) {
            throw invalid();
        }
        return stage;
    }

    private static ResultInterpretationResponse.Scope scope(ResultInterpretationResponse pack, String scopeId) {
        if (pack.overview().scopeId().equals(scopeId)) {
            return pack.overview();
        }
        return pack.intervals().stream()
                .filter(interval -> interval.scopeId().equals(scopeId))
                .findFirst()
                .orElseThrow(TutorService::invalid);
    }

    private static ResultInterpretationResponse.Choice choice(
            ResultInterpretationResponse.Scope scope, TutorStage stage, String choiceId) {
        if (stage != TutorStage.EXPECTATION || choiceId == null || choiceId.isBlank()) {
            return null;
        }
        return scope.question().choices().stream()
                .filter(candidate -> candidate.id().equals(choiceId))
                .findFirst()
                .orElseThrow(TutorService::invalid);
    }

    /** 구간 범위만 날짜가 겹친 이슈를 붙인다. 이슈를 못 읽어도 사건 층 없이 계속한다. */
    private List<MatchedIssueResponse> events(Long userId, Long portfolioId, ResultInterpretationResponse.Scope scope) {
        if (scope.intervalId() == null) {
            return List.of();
        }
        try {
            ResultIssuesResponse issues = resultIssueService.get(userId, portfolioId);
            return issues.intervals().stream()
                    .filter(interval -> scope.intervalId().equals(interval.intervalId()))
                    .findFirst()
                    .map(ResultIssuesResponse.IntervalIssuesResponse::issues)
                    .orElse(List.of());
        } catch (RuntimeException exception) {
            log.warn("튜터: 경제 이슈를 불러오지 못해 사건 층 없이 진행한다 cause={}", exception.getClass().getSimpleName());
            return List.of();
        }
    }

    private TutorContext context(TutorStage stage, ResultInterpretationResponse pack,
                                 ResultInterpretationResponse.Scope scope, List<MatchedIssueResponse> events,
                                 ResultInterpretationResponse.Choice choice, String message, TutorTurnRequest request) {
        String questionText = stage == TutorStage.EXPECTATION
                ? scope.question().text()
                : normalize(request.questionText());
        var concepts = "tutor-v2".equals(properties.promptVersion()) ? pack.concepts().stream()
                .filter(c -> !"C.BUY_AND_HOLD_DRIFT".equals(c.id())).toList() : pack.concepts();
        return new TutorContext(stage, scope, concepts, pack.misconceptions(), pack.eventConceptLinks(),
                events, questionText, choice == null ? null : choice.label(), choice != null && choice.easier(),
                message, request.prior() == null ? List.of() : request.prior());
    }

    private static TutorOutputValidator.Allowed allowed(TutorContext context) {
        return new TutorOutputValidator.Allowed(
                context.scope().facts().stream().map(ResultInterpretationResponse.Fact::id).collect(Collectors.toSet()),
                context.events().stream().map(MatchedIssueResponse::issueId).collect(Collectors.toSet()),
                context.concepts().stream().map(ResultInterpretationResponse.Concept::id).collect(Collectors.toSet()),
                context.misconceptions().stream().map(ResultInterpretationResponse.Misconception::id)
                        .collect(Collectors.toSet()),
                context.knowledge().hits().stream().map(hit -> hit.chunkId()).collect(Collectors.toSet()),
                context.knowledge().enabled());
    }

    private TutorModelOutput parse(String content) {
        try {
            return outputReader.readValue(content);
        } catch (JsonProcessingException exception) {
            throw new LlmCallException("GMS_INVALID_JSON", exception);
        }
    }

    private void logTurn(String turnId, TutorTurnResponse.Source source, long started, LlmCompletion completion,
                         List<String> codes) {
        long latencyMs = started == 0L ? 0L : (System.nanoTime() - started) / 1_000_000L;
        log.info("tutor turn={} source={} model={} latencyMs={} promptTokens={} completionTokens={} "
                        + "reasoningTokens={} codes={}", turnId, source, properties.model(), latencyMs,
                completion == null ? null : completion.promptTokens(),
                completion == null ? null : completion.completionTokens(),
                completion == null ? null : completion.reasoningTokens(), codes);
    }

    private static <T> List<T> distinct(List<T> values) {
        return values == null ? List.of() : List.copyOf(new ArrayList<>(new java.util.LinkedHashSet<>(values)));
    }

    private static String normalize(String message) {
        return message == null || message.isBlank() ? null : message.strip();
    }

    private static BusinessException invalid() {
        return new BusinessException(CommonErrorCode.INVALID_REQUEST);
    }
}
