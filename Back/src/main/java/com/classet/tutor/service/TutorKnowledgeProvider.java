package com.classet.tutor.service;

import com.classet.interpretation.dto.ResultInterpretationResponse;
import com.classet.tutor.domain.TutorKnowledge;
import com.classet.tutor.domain.TutorKnowledge.Status;
import com.classet.tutor.domain.TutorStage;
import com.classet.tutor.retrieval.KnowledgeCatalogLoader;
import com.classet.tutor.retrieval.KnowledgeContext;
import com.classet.tutor.retrieval.KnowledgeRetriever;
import com.classet.tutor.retrieval.KnowledgeSearchRequest;
import java.text.Normalizer;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;

/** LAB is server-owned. Request text can influence search, never scope or the facts in the pack. */
@Component
public class TutorKnowledgeProvider {
    private static final Pattern COST = Pattern.compile("배당|수수료|거래\\s*비용|총수익|비용|세금");
    private static final Pattern INCLUDED = Pattern.compile("반영|포함|들어|뺀|적용|계산됐|계산되");
    private static final Pattern SPECIFIC = Pattern.compile("내\\s|현재|지금|이번|여기|우리|실행|서비스|결과");
    private final KnowledgeRetriever retriever = new KnowledgeRetriever(KnowledgeCatalogLoader.loadCurrent());

    public TutorKnowledge retrieve(TutorStage stage, String message, ResultInterpretationResponse pack,
                                   ResultInterpretationResponse.Scope scope) {
        if (knownGap(message)) {
            return new TutorKnowledge(Status.KNOWN_GAP, null, KnowledgeRetriever.VERSION, List.of(), pack.versions());
        }
        // Free questions search only what was asked. Other turns also use server-selected lesson concepts.
        String focus = pack.concepts().stream().filter(c -> scope.explanations().stream()
                        .anyMatch(e -> e.conceptId().equals(c.id())))
                .map(ResultInterpretationResponse.Concept::title).collect(Collectors.joining(" "));
        String query = stage == TutorStage.FREE && message != null ? message
                : (message == null ? "" : message + " ") + focus;
        if (query.isBlank()) {
            return new TutorKnowledge(Status.NO_MATCH, null, KnowledgeRetriever.VERSION, List.of(), pack.versions());
        }
        var result = retriever.search(new KnowledgeSearchRequest(query.substring(0, Math.min(query.length(), 1000)),
                KnowledgeContext.LAB, null, 3));
        return new TutorKnowledge(result.hits().isEmpty() ? Status.NO_MATCH : Status.READY,
                result.corpusVersion(), result.retrieverVersion(), result.hits(), pack.versions());
    }

    public TutorKnowledge retrieveLearning(KnowledgeContext context, java.time.LocalDate cutoff,
                                           String message, com.classet.result.dto.ResultVersionResponse versions) {
        if (knownGap(message)) {
            return new TutorKnowledge(Status.KNOWN_GAP, null, KnowledgeRetriever.VERSION, List.of(), versions);
        }
        var result = retriever.search(new KnowledgeSearchRequest(message, context, cutoff, 3));
        return new TutorKnowledge(result.hits().isEmpty() ? Status.NO_MATCH : Status.READY,
                result.corpusVersion(), result.retrieverVersion(), result.hits(), versions);
    }

    private static boolean knownGap(String message) {
        if (message == null) {
            return false;
        }
        String text = Normalizer.normalize(message, Normalizer.Form.NFKC).replaceAll("\\p{Cf}", "");
        return text.contains("계산 정책") || text.contains("계산 기준")
                || (COST.matcher(text).find()
                    && (INCLUDED.matcher(text).find() || SPECIFIC.matcher(text).find()));
    }
}
