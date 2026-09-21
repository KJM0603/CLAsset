package com.classet.interpretation.service;

import com.classet.global.exception.BusinessException;
import com.classet.global.exception.CommonErrorCode;
import com.classet.interpretation.catalog.ConceptCatalog;
import com.classet.interpretation.catalog.ConceptCatalogStore;
import com.classet.interpretation.domain.ConceptRuleEngine;
import com.classet.interpretation.domain.ConceptRuleEngine.ScopeExplanation;
import com.classet.interpretation.domain.FactBuilder;
import com.classet.interpretation.domain.QuestionFactory;
import com.classet.interpretation.domain.ResultSnapshot;
import com.classet.interpretation.domain.ScopeFacts;
import com.classet.interpretation.dto.ResultInterpretationResponse;
import com.classet.rehearsal.entity.Portfolio;
import com.classet.rehearsal.service.PortfolioAccessService;
import com.classet.result.dto.ResultIntervalResponse;
import com.classet.result.entity.AssetType;
import com.classet.result.entity.IntervalType;
import com.classet.result.entity.Result;
import com.classet.result.entity.ResultInterval;
import com.classet.result.entity.ResultIntervalType;
import com.classet.result.exception.ResultErrorCode;
import com.classet.result.repository.ResultAssetRatioRepository;
import com.classet.result.repository.ResultIntervalAssetRepository;
import com.classet.result.repository.ResultIntervalRepository;
import com.classet.result.repository.ResultIntervalTypeRepository;
import com.classet.result.repository.ResultRepository;
import com.classet.result.service.ResultResponseAssembler;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 저장된 실행 결과를 계산 사실과 가능한 설명·한계로 해석한다.
 *
 * <p>사건 층(경제 이슈)은 여기서 조회하지 않는다. 이슈 조회는 이슈 버전을 고정하는 쓰기 트랜잭션이라
 * 읽기 전용 해석과 섞지 않고, 화면이 기존 이슈 응답과 {@code eventConceptLinks}로 조립한다.
 * DB에는 아무것도 쓰지 않는다.
 */
@Service
@Transactional(readOnly = true)
public class InterpretationService {

    /** 엔진이 만드는 구간은 최대 3개다(IntervalMerger). 사실 ID 문법도 I1~I3만 허용한다. */
    static final int MAX_INTERVALS = 3;
    private static final String CAUSE_LIMIT =
            "기여도는 계산으로 확인한 값이에요. 왜 그렇게 움직였는지는 이 결과만으로 알 수 없어요.";
    private static final List<String> OVERVIEW_LIMITS = List.of(
            "과거 결과는 미래를 예측하거나 보장하지 않아요.", CAUSE_LIMIT);
    private static final List<String> INTERVAL_LIMITS = List.of(
            "이 구간에서 관측된 결과예요. 다음 하락에서도 같은 자산이 버틴다는 뜻은 아니에요.", CAUSE_LIMIT);

    private final PortfolioAccessService portfolioAccessService;
    private final ResultRepository resultRepository;
    private final ResultAssetRatioRepository resultAssetRatioRepository;
    private final ResultIntervalRepository resultIntervalRepository;
    private final ResultIntervalTypeRepository resultIntervalTypeRepository;
    private final ResultIntervalAssetRepository resultIntervalAssetRepository;
    private final ResultResponseAssembler resultResponseAssembler;
    private final ConceptCatalogStore conceptCatalogStore;
    private final boolean tutorAvailable;
    private final FactBuilder factBuilder = new FactBuilder();
    private final ConceptRuleEngine ruleEngine = new ConceptRuleEngine();
    private final QuestionFactory questionFactory = new QuestionFactory();

    public InterpretationService(
            PortfolioAccessService portfolioAccessService,
            ResultRepository resultRepository,
            ResultAssetRatioRepository resultAssetRatioRepository,
            ResultIntervalRepository resultIntervalRepository,
            ResultIntervalTypeRepository resultIntervalTypeRepository,
            ResultIntervalAssetRepository resultIntervalAssetRepository,
            ResultResponseAssembler resultResponseAssembler,
            ConceptCatalogStore conceptCatalogStore,
            @Value("${classet.tutor.llm-enabled:false}") boolean llmEnabled,
            @Value("${classet.tutor.gms.api-key:}") String gmsApiKey) {
        this.portfolioAccessService = portfolioAccessService;
        this.resultRepository = resultRepository;
        this.resultAssetRatioRepository = resultAssetRatioRepository;
        this.resultIntervalRepository = resultIntervalRepository;
        this.resultIntervalTypeRepository = resultIntervalTypeRepository;
        this.resultIntervalAssetRepository = resultIntervalAssetRepository;
        this.resultResponseAssembler = resultResponseAssembler;
        this.conceptCatalogStore = conceptCatalogStore;
        this.tutorAvailable = llmEnabled && gmsApiKey != null && !gmsApiKey.isBlank();
    }

    /** 본인의 원본 실행 결과를 해석한다. 비교용 자식 Portfolio는 해석하지 않는다. */
    public ResultInterpretationResponse interpret(Long portfolioId, Long userId) {
        if (portfolioId == null || portfolioId <= 0) {
            throw new BusinessException(CommonErrorCode.INVALID_REQUEST);
        }
        Portfolio portfolio = portfolioAccessService.getOwnedPortfolio(portfolioId, userId);
        if (portfolio.getParentPortfolioId() != null) {
            throw new BusinessException(CommonErrorCode.INVALID_REQUEST);
        }
        Result result = resultRepository.findByPortfolioId(portfolioId)
                .orElseThrow(() -> new BusinessException(ResultErrorCode.RESULT_NOT_FOUND));

        ResultSnapshot snapshot = snapshot(portfolio, result);
        ConceptCatalog catalog = conceptCatalogStore.catalog();
        return new ResultInterpretationResponse(
                portfolioId,
                result.getId(),
                ConceptRuleEngine.RULE_VERSION,
                catalog.catalogVersion(),
                resultResponseAssembler.assembleVersions(result),
                overviewScope(snapshot, result),
                intervalScopes(snapshot),
                concepts(catalog),
                misconceptions(catalog),
                catalog.eventConceptLinks(),
                new ResultInterpretationResponse.Capabilities(tutorAvailable));
    }

    private ResultSnapshot snapshot(Portfolio portfolio, Result result) {
        Map<AssetType, ResultSnapshot.EndAsset> endAssets = new EnumMap<>(AssetType.class);
        resultAssetRatioRepository.findByIdResultId(result.getId()).forEach(ratio -> endAssets.put(
                ratio.getAssetType(), new ResultSnapshot.EndAsset(ratio.getRatio(), ratio.getReturnRate())));
        return new ResultSnapshot(
                orZero(portfolio.getTotalAmount()),
                startAmounts(portfolio),
                result.getReturnRate(),
                result.getMaxDrawdown(),
                endAssets,
                intervals(result.getId()));
    }

    private static Map<AssetType, Long> startAmounts(Portfolio portfolio) {
        long bond = orZero(portfolio.getBond());
        long gold = orZero(portfolio.getGold());
        long cash = orZero(portfolio.getCash());
        Map<AssetType, Long> amounts = new EnumMap<>(AssetType.class);
        amounts.put(AssetType.STOCK, orZero(portfolio.getTotalAmount()) - bond - gold - cash);
        amounts.put(AssetType.BOND, bond);
        amounts.put(AssetType.GOLD, gold);
        amounts.put(AssetType.CASH, cash);
        return amounts;
    }

    private List<ResultSnapshot.Interval> intervals(Long resultId) {
        List<ResultInterval> intervals = resultIntervalRepository.findByResultIdOrderByStartDateAscIdAsc(resultId)
                .stream()
                .limit(MAX_INTERVALS)
                .toList();
        if (intervals.isEmpty()) {
            return List.of();
        }
        List<Long> intervalIds = intervals.stream().map(ResultInterval::getId).toList();
        Map<Long, List<IntervalType>> types = resultIntervalTypeRepository
                .findByIdIntervalIdInOrderByIdIntervalIdAscIdTypeAsc(intervalIds).stream()
                .collect(Collectors.groupingBy(type -> type.getId().getIntervalId(),
                        Collectors.mapping(ResultIntervalType::getType, Collectors.toList())));
        Map<Long, Map<AssetType, ResultSnapshot.IntervalAsset>> assets = new HashMap<>();
        resultIntervalAssetRepository.findByIdIntervalIdInOrderByIdIntervalIdAscIdAssetTypeAsc(intervalIds)
                .forEach(asset -> assets
                        .computeIfAbsent(asset.getId().getIntervalId(), id -> new EnumMap<>(AssetType.class))
                        .put(asset.getAssetType(), new ResultSnapshot.IntervalAsset(
                                asset.getStartRatio(), asset.getReturnRate(), asset.getContribution())));

        return intervals.stream()
                .map(interval -> new ResultSnapshot.Interval(
                        interval.getId(),
                        types.getOrDefault(interval.getId(), List.of()).stream()
                                .sorted(Comparator.comparingInt(Enum::ordinal))
                                .toList(),
                        interval.getStartDate(),
                        interval.getEndDate(),
                        interval.getReturnRate(),
                        assets.getOrDefault(interval.getId(), Map.of())))
                .toList();
    }

    private ResultInterpretationResponse.Scope overviewScope(ResultSnapshot snapshot, Result result) {
        ScopeFacts facts = factBuilder.overview(snapshot);
        return scope(facts, null, List.of(), result.getActualStartDate(), result.getActualEndDate(),
                ruleEngine.overview(facts), OVERVIEW_LIMITS);
    }

    private List<ResultInterpretationResponse.Scope> intervalScopes(ResultSnapshot snapshot) {
        List<ResultInterpretationResponse.Scope> scopes = new ArrayList<>();
        for (int index = 0; index < snapshot.intervals().size(); index++) {
            ResultSnapshot.Interval interval = snapshot.intervals().get(index);
            ScopeFacts facts = factBuilder.interval(FactBuilder.intervalScopeId(index), interval);
            scopes.add(scope(facts, interval.intervalId(), interval.types(), interval.startDate(),
                    interval.endDate(), ruleEngine.interval(facts, interval.types()), INTERVAL_LIMITS));
        }
        return List.copyOf(scopes);
    }

    private ResultInterpretationResponse.Scope scope(
            ScopeFacts facts, Long intervalId, List<IntervalType> types, LocalDate startDate, LocalDate endDate,
            ScopeExplanation explanation, List<String> limits) {
        return new ResultInterpretationResponse.Scope(
                facts.scopeId(),
                intervalId,
                types.stream().map(type -> ResultIntervalResponse.Type.valueOf(type.name())).toList(),
                startDate,
                endDate,
                facts.factId("RETURN"),
                facts.facts(),
                explanation.explanations(),
                explanation.misconceptionIds(),
                questionFactory.question(facts, explanation.explanations()),
                limits);
    }

    private static List<ResultInterpretationResponse.Concept> concepts(ConceptCatalog catalog) {
        return catalog.concepts().stream()
                .map(concept -> new ResultInterpretationResponse.Concept(
                        concept.id(), concept.title(), concept.body(), concept.easierBody(), concept.limit(),
                        learningRef(concept.learningRef()), concept.misconceptionIds()))
                .toList();
    }

    private static List<ResultInterpretationResponse.Misconception> misconceptions(ConceptCatalog catalog) {
        return catalog.misconceptions().stream()
                .map(misconception -> new ResultInterpretationResponse.Misconception(
                        misconception.id(), misconception.claim(), misconception.correction(),
                        learningRef(misconception.learningRef())))
                .toList();
    }

    private static ResultInterpretationResponse.LearningRef learningRef(ConceptCatalog.LearningRef ref) {
        return ref == null ? null : new ResultInterpretationResponse.LearningRef(
                ref.chapterId(), ref.bundleId(), ref.pageId(), ref.label());
    }

    private static long orZero(Long value) {
        return value == null ? 0L : value;
    }
}
