package com.classet.tutor.learning;

import com.classet.global.exception.BusinessException;
import com.classet.global.exception.CommonErrorCode;
import com.classet.interpretation.dto.ResultInterpretationResponse.*;
import com.classet.learning.chapter2.service.Chapter2PracticeService;
import com.classet.learning.content.store.LearningChapterContentStore;
import com.classet.learning.exception.LearningErrorCode;
import com.classet.learning.service.LearningChapterCompletionService;
import com.classet.learning.service.Chapter3ScenarioService;
import com.classet.result.dto.ResultVersionResponse;
import com.classet.tutor.config.TutorProperties;
import com.classet.tutor.domain.*;
import com.classet.tutor.dto.TutorTurnResponse;
import com.classet.tutor.exception.TutorErrorCode;
import com.classet.tutor.retrieval.KnowledgeContext;
import com.classet.tutor.retrieval.KnowledgeCatalog.Citation;
import com.classet.tutor.retrieval.KnowledgeCatalog.Kind;
import com.classet.tutor.retrieval.KnowledgeSearchResult.Hit;
import com.classet.tutor.service.TutorKnowledgeProvider;
import com.classet.tutor.service.TutorService;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class LearningTutorService {
    private final LearningChapterCompletionService completionService;
    private final LearningChapterContentStore contentStore;
    private final Chapter2PracticeService practiceService;
    private final Chapter3ScenarioService scenarioService;
    private final LearningTutorResultStore resultStore;
    private final TutorKnowledgeProvider knowledgeProvider;
    private final TutorService tutorService;
    private final TutorProperties properties;

    public boolean available() { return properties.available() && "tutor-v2".equals(properties.promptVersion()); }

    public void requireUnlocked(Long userId, int chapter) {
        if (userId == null) throw invalid();
        boolean unlocked = completionService.getStatus(userId).chapters().stream()
                .anyMatch(s -> s.chapterId() == chapter && s.unlocked());
        if (!unlocked) throw new BusinessException(LearningErrorCode.PREVIOUS_CHAPTER_NOT_COMPLETED);
    }

    public Reply turn(Long userId, LearningTutorRequest request) {
        if (!available()) throw new BusinessException(TutorErrorCode.TUTOR_DISABLED);
        Built built = build(userId, request);
        var followUp = TutorFollowUp.resolve(request.message(), request.searchTopic(), request.prior(), built.topic());
        TutorKnowledge knowledge;
        try {
            knowledge = knowledgeProvider.retrieveLearning(built.context(), built.cutoff(),
                    followUp.query(), built.versions());
        } catch (RuntimeException exception) {
            knowledge = new TutorKnowledge(TutorKnowledge.Status.UNAVAILABLE, null, null, List.of(), built.versions());
        }
        // The current lesson is first-party evidence even when a generic question has no lexical hit.
        // Keep calculation-policy gaps intact; lesson content cannot certify execution costs or returns.
        if (built.lesson() != null && knowledge.status() != TutorKnowledge.Status.KNOWN_GAP) {
            List<Hit> hits = new ArrayList<>();
            hits.add(built.lesson());
            hits.addAll(knowledge.hits());
            knowledge = new TutorKnowledge(TutorKnowledge.Status.READY, knowledge.corpusVersion(),
                    knowledge.retrieverVersion(), hits, built.versions());
        }
        TutorContext context = new TutorContext(TutorStage.FREE, built.scope(), List.of(), List.of(), Map.of(),
                List.of(), "지금 학습하는 내용에서 궁금한 점은 무엇인가요?", null, false,
                request.message().strip(), request.prior() == null ? List.of() : request.prior(), knowledge).withFollowUp(followUp);
        TutorTurnResponse response = tutorService.learningTurn(userId, context,
                request.mode() == LearningTutorRequest.Mode.C3_PRE, followUp.query());
        if (request.mode() == LearningTutorRequest.Mode.C2_RESULT) {
            String notice = "교육용 반응표로 계산한 결과예요. 실제 시장 수익률이 아니며, 낙폭은 자산별 개념 낙폭을 비중대로 더한 값이에요.";
            response = new TutorTurnResponse(response.turnId(), response.source(), response.scopeId(),
                    response.factIds(), response.issueIds(), response.explanation(), response.next(),
                    response.notice() == null ? notice : notice + " " + response.notice(), response.knowledge());
        }
        return new Reply(built.scope(), response.withSearchTopic(followUp.query()));
    }

    Built build(Long userId, LearningTutorRequest request) {
        var mode = request.mode();
        int chapter = mode == LearningTutorRequest.Mode.C1 ? 1 : mode.name().startsWith("C2") ? 2 : 3;
        requireUnlocked(userId, chapter);
        List<Fact> facts = new ArrayList<>();
        List<String> limits = new ArrayList<>();
        LocalDate start = null;
        LocalDate end = null;
        LocalDate cutoff = null;
        ResultVersionResponse versions = null;
        Hit lesson = null;
        KnowledgeContext retrieval;
        String topic;
        switch (mode) {
            case C1 -> {
                reject(request.practice() != null || request.situation() != null || request.scenarioId() != null
                        || request.resultToken() != null);
                var page = contentStore.findChapter(1).bundles().stream().flatMap(b -> b.pages().stream())
                        .filter(p -> p.pageId().equals(request.pageId())).findFirst().orElseThrow(LearningTutorService::invalid);
                // Do not serialize elements: they include quiz answers and matching keys.
                limits.add("기초 개념 학습이며 계산 결과나 퀴즈 채점 근거는 제공하지 않는다.");
                limits.add("현재 학습 페이지: " + page.title());
                retrieval = KnowledgeContext.C1;
                topic = page.title();
            }
            case C2_PRE -> {
                reject(request.pageId() != null || request.practice() != null || request.scenarioId() != null
                        || request.resultToken() != null);
                var situation = practiceService.situations().stream().filter(s -> s.code().equals(request.situation()))
                        .findFirst().orElseThrow(LearningTutorService::invalid);
                limits.add("아직 배분 결과를 계산하지 않았다. 특정 비중이나 정답을 제시하지 않는다.");
                limits.add("교육용 상황: " + situation.title());
                limits.addAll(situation.conditions());
                retrieval = KnowledgeContext.C2;
                topic = situation.title();
                lesson = lesson(situation.code(), situation.title(), situation.conditions(), situation.influencePaths());
            }
            case C2_RESULT -> {
                reject(request.practice() == null || request.pageId() != null || request.situation() != null
                        || request.scenarioId() != null || request.resultToken() != null);
                var result = practiceService.calculate(request.practice());
                limits.add("교육용 합성 반응표 계산이다. 수익률은 실제 시장 결과가 아니며 낙폭은 자산별 개념 낙폭의 가중합이다. 경로 기반 최대 낙폭으로 해석하지 않는다.");
                limits.add("교육용 상황: " + result.situation().title());
                limits.addAll(result.situation().conditions());
                lesson = lesson(result.situation().code(), result.situation().title(),
                        result.situation().conditions(), result.situation().influencePaths());
                for (var plan : result.plans()) {
                    String prefix = "C2." + plan.comparisonType().name();
                    facts.add(fact(prefix + "_RETURN", FactKind.PORTFOLIO_RETURN, plan.returnRate(),
                            plan.name() + "의 교육용 수익률"));
                    facts.add(fact(prefix + "_DRAWDOWN", FactKind.MAX_DRAWDOWN, plan.maxDrawdown(),
                            plan.name() + "의 교육용 가중 낙폭"));
                }
                versions = new ResultVersionResponse(null, result.modelVersion(), null, result.calculationPolicy());
                retrieval = KnowledgeContext.C2;
                topic = result.situation().title() + " 교육용 수익률 낙폭";
            }
            case C3_PRE -> {
                reject(request.pageId() != null || request.situation() != null || request.practice() != null
                        || request.resultToken() != null);
                var scenario = scenarioService.getScenario(request.scenarioId());
                cutoff = scenario.decisionDate();
                // Intentionally omit scenario introduction, issue summaries, evaluation dates and outcomes.
                limits.add("전략 선택 전이다. 기준일 이전에 발행된 검수 자료와 일반 개념만 제공한다.");
                retrieval = KnowledgeContext.C3_PRE;
                topic = "분산 투자 위험";
            }
            case C3_RESULT -> {
                reject(request.pageId() != null || request.situation() != null || request.practice() != null);
                var result = resultStore.get(userId, request.scenarioId(), request.resultToken()).result();
                facts.add(fact("C3.RETURN", FactKind.PORTFOLIO_RETURN, result.returnRate(), "내 전략의 누적 수익률"));
                facts.add(fact("C3.DRAWDOWN", FactKind.MAX_DRAWDOWN, result.maxDrawdown(), "내 전략의 최대 낙폭"));
                start = result.actualStartDate();
                end = result.actualEndDate();
                versions = new ResultVersionResponse(result.versions().financialDataVersion(),
                        result.versions().calculationPolicyVersion(), null, result.versions().calculationPolicy());
                limits.add("서버에서 실행한 내 전략의 수익률과 최대 낙폭만 확인했다. 사건의 인과관계나 비교 전략의 우열을 단정하지 않는다.");
                retrieval = KnowledgeContext.C3_RESULT;
                topic = "수익률 최대 낙폭";
            }
            default -> throw invalid();
        }
        Scope scope = new Scope(mode.name(), null, List.of(), start, end,
                facts.isEmpty() ? null : facts.getFirst().id(), List.copyOf(facts), List.of(), List.of(),
                new Question("Q.FREE", "어떤 개념이 궁금한가요?", List.of()), List.copyOf(limits));
        return new Built(scope, retrieval, cutoff, versions, topic, lesson);
    }

    private static Hit lesson(String code, String title, List<String> conditions,
                              List<com.classet.learning.chapter2.dto.Chapter2PracticeResponse.InfluencePath> paths) {
        String body = "현재 화면의 교육용 학습 상황: " + title + ".\n조건: " + String.join("; ", conditions)
                + "\n가능한 영향 경로:\n" + paths.stream()
                .map(path -> path.condition() + " → " + path.path()).collect(java.util.stream.Collectors.joining("\n"));
        String limit = "화면에 제시된 가정으로, 실제 현재 시장 진단이나 특정 배분 권유가 아니다. "
                + "영향 경로는 가능성이며 결과를 보장하지 않는다. 계산 전에는 수익률이나 배분 결과가 없다.";
        return new Hit("C2-SITUATION-" + code, Kind.PROJECT_DEFINITION, "학습 상황 · " + title,
                body, limit, "educational_hypothesis", List.of(), List.of(new Citation(
                "LOCAL-C2-SITUATION", "현재 학습 상황", "project_first_party", null,
                "data/learning/chapter2-concept.json", code, null, "not_historical")), 0);
    }

    private static Fact fact(String id, FactKind kind, BigDecimal value, String label) {
        return new Fact(id, kind, null, value, FactUnit.RATE, label + "은 {{" + id + "}}예요.");
    }
    private static void reject(boolean invalid) { if (invalid) throw invalid(); }
    private static BusinessException invalid() { return new BusinessException(CommonErrorCode.INVALID_REQUEST); }
    record Built(Scope scope, KnowledgeContext context, LocalDate cutoff, ResultVersionResponse versions, String topic, Hit lesson) {}
    public record Reply(Scope scope, TutorTurnResponse response) {}
}
