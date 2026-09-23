package com.classet.result.service;

import com.classet.global.exception.BusinessException;
import com.classet.global.exception.CommonErrorCode;
import com.classet.rehearsal.entity.ComparisonType;
import com.classet.rehearsal.entity.Portfolio;
import com.classet.rehearsal.entity.StockAsset;
import com.classet.rehearsal.exception.PortfolioErrorCode;
import com.classet.rehearsal.repository.PortfolioRepository;
import com.classet.rehearsal.repository.StockAssetRepository;
import com.classet.rehearsal.service.PortfolioAccessService;
import com.classet.result.dto.ExecutionResultResponse;
import com.classet.result.dto.ResultComparisonResponse;
import com.classet.result.dto.ResultGraphResponse;
import com.classet.result.dto.SavePortfolioRequest;
import com.classet.result.dto.SavePortfolioResponse;
import com.classet.result.entity.Result;
import com.classet.result.entity.ResultAssetRatio;
import com.classet.result.entity.ResultDailyValue;
import com.classet.result.entity.ResultInterval;
import com.classet.result.entity.ResultHolding;
import com.classet.result.entity.ResultIntervalAsset;
import com.classet.result.entity.ResultIntervalHolding;
import com.classet.result.entity.ResultIntervalType;
import com.classet.result.exception.ResultErrorCode;
import com.classet.result.repository.ResultAssetRatioRepository;
import com.classet.result.repository.ResultDailyValueRepository;
import com.classet.result.repository.ResultHoldingRepository;
import com.classet.result.repository.ResultIntervalAssetRepository;
import com.classet.result.repository.ResultIntervalHoldingRepository;
import com.classet.result.repository.ResultIntervalRepository;
import com.classet.result.repository.ResultIntervalTypeRepository;
import com.classet.result.repository.ResultRepository;
import com.classet.engine.core.RebalanceSchedule;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Result 조회, 비교, 그래프와 기존 Portfolio 보관함 저장을 담당한다. */
@Service
@Transactional(readOnly = true)
public class ResultService {

    /** 조회 대상 시스템 비교 유형. 현행 v1.2 3종 + v1.1 이전 저장 데이터 3종 (entity enum이 정본). */
    private static final List<ComparisonType> SUPPORTED_COMPARISONS = ComparisonType.systemGeneratedOrder();

    private final PortfolioAccessService portfolioAccessService;
    private final PortfolioRepository portfolioRepository;
    private final StockAssetRepository stockAssetRepository;
    private final ResultRepository resultRepository;
    private final ResultAssetRatioRepository resultAssetRatioRepository;
    private final ResultDailyValueRepository resultDailyValueRepository;
    private final ResultIntervalRepository resultIntervalRepository;
    private final ResultIntervalTypeRepository resultIntervalTypeRepository;
    private final ResultIntervalAssetRepository resultIntervalAssetRepository;
    private final ResultHoldingRepository resultHoldingRepository;
    private final ResultIntervalHoldingRepository resultIntervalHoldingRepository;
    private final ResultResponseAssembler resultResponseAssembler;
    private final ComparisonGraphService comparisonGraphService;
    private final Clock clock;

    public ResultService(
            PortfolioAccessService portfolioAccessService,
            PortfolioRepository portfolioRepository,
            StockAssetRepository stockAssetRepository,
            ResultRepository resultRepository,
            ResultAssetRatioRepository resultAssetRatioRepository,
            ResultDailyValueRepository resultDailyValueRepository,
            ResultIntervalRepository resultIntervalRepository,
            ResultIntervalTypeRepository resultIntervalTypeRepository,
            ResultIntervalAssetRepository resultIntervalAssetRepository,
            ResultHoldingRepository resultHoldingRepository,
            ResultIntervalHoldingRepository resultIntervalHoldingRepository,
            ResultResponseAssembler resultResponseAssembler,
            ComparisonGraphService comparisonGraphService,
            Clock clock) {
        this.portfolioAccessService = portfolioAccessService;
        this.portfolioRepository = portfolioRepository;
        this.stockAssetRepository = stockAssetRepository;
        this.resultRepository = resultRepository;
        this.resultAssetRatioRepository = resultAssetRatioRepository;
        this.resultDailyValueRepository = resultDailyValueRepository;
        this.resultIntervalRepository = resultIntervalRepository;
        this.resultIntervalTypeRepository = resultIntervalTypeRepository;
        this.resultIntervalAssetRepository = resultIntervalAssetRepository;
        this.resultHoldingRepository = resultHoldingRepository;
        this.resultIntervalHoldingRepository = resultIntervalHoldingRepository;
        this.resultResponseAssembler = resultResponseAssembler;
        this.comparisonGraphService = comparisonGraphService;
        this.clock = clock;
    }

    /** 저장 여부와 관계없이 본인 실행의 설정, 성과, 구간 상세를 반환한다. */
    public ExecutionResultResponse load(Long portfolioId, Long userId) {
        Portfolio portfolio = portfolioAccessService.getOwnedPortfolio(portfolioId, userId);
        Result result = findResult(portfolioId);

        List<StockAsset> stockAssets = stockAssetRepository.findByPortfolioIdOrderByIdAsc(portfolioId);
        List<ResultAssetRatio> ratios = resultAssetRatioRepository.findByIdResultId(result.getId());
        List<ResultInterval> intervals = resultIntervalRepository
                .findByResultIdOrderByStartDateAscIdAsc(result.getId());
        IntervalDetails details = findIntervalDetails(intervals);
        List<ResultHolding> holdings = resultHoldingRepository.findByIdResultIdOrderByIdStockAssetIdAsc(result.getId());

        return resultResponseAssembler.assembleExecution(
                portfolio, result, stockAssets, ratios, intervals, details.types(), details.assets(),
                holdings, findIntervalHoldings(intervals));
    }

    /** 원본 실행에 연결된 세 시스템 비교 결과를 일괄 조회해 반환한다. */
    public ResultComparisonResponse comparison(Long portfolioId, Long userId) {
        Portfolio original = portfolioAccessService.getOwnedPortfolio(portfolioId, userId);
        if (original.getParentPortfolioId() != null) {
            throw new BusinessException(CommonErrorCode.INVALID_REQUEST);
        }

        List<Portfolio> comparisons = portfolioRepository
                .findByParentPortfolioIdAndUserIdAndComparisonTypeInOrderByIdAsc(
                        portfolioId, userId, SUPPORTED_COMPARISONS);
        if (comparisons.isEmpty()) {
            return new ResultComparisonResponse(portfolioId, List.of());
        }

        List<Long> portfolioIds = comparisons.stream().map(Portfolio::getId).toList();
        List<Result> results = resultRepository.findByPortfolioIdInOrderByPortfolioIdAsc(portfolioIds);
        ensureAllComparisonResultsExist(portfolioIds, results);

        List<Long> resultIds = results.stream().map(Result::getId).toList();
        List<StockAsset> stockAssets = stockAssetRepository
                .findByPortfolioIdInOrderByPortfolioIdAscIdAsc(portfolioIds);
        List<ResultAssetRatio> ratios = resultAssetRatioRepository
                .findByIdResultIdInOrderByIdResultIdAscIdAssetTypeAsc(resultIds);
        List<ResultInterval> intervals = resultIntervalRepository
                .findByResultIdInOrderByResultIdAscStartDateAscIdAsc(resultIds);
        IntervalDetails details = findIntervalDetails(intervals);

        return resultResponseAssembler.assembleComparisons(
                portfolioId, comparisons, results, stockAssets, ratios,
                intervals, details.types(), details.assets());
    }

    /** 전체 일별 평가금액을 정렬하고 Result 핵심 값과의 무결성을 확인해 반환한다. */
    public ResultGraphResponse graph(Long portfolioId, Long userId) {
        Portfolio portfolio = portfolioAccessService.getOwnedPortfolio(portfolioId, userId);
        Result result = findResult(portfolioId);
        List<ResultDailyValue> dailyValues = resultDailyValueRepository
                .findByIdResultIdOrderByIdValuationDateAsc(result.getId()).stream()
                .sorted(Comparator.comparing(ResultDailyValue::getValuationDate))
                .toList();

        if (dailyValues.isEmpty() && portfolio.getParentPortfolioId() != null) {
            return comparisonGraphService.recalculate(portfolio, result, userId);
        }
        if (!isValidGraph(result, dailyValues)) {
            throw new BusinessException(ResultErrorCode.RESULT_GRAPH_DATA_UNAVAILABLE);
        }

        // 리밸런싱 실행일은 순수 달력 규칙(계산 정책 v1.3 §4-2)이라 저장된 날짜 축과 Portfolio 정책으로 재계산한다
        List<LocalDate> axis = dailyValues.stream().map(ResultDailyValue::getValuationDate).toList();
        List<LocalDate> rebalanceDates = RebalanceSchedule.dates(axis, portfolio.getRebalancing().toEngine());

        return new ResultGraphResponse(
                portfolioId,
                result.getId(),
                "KRW",
                result.getActualStartDate(),
                result.getActualEndDate(),
                dailyValues.stream()
                        .map(value -> new ResultGraphResponse.Point(
                                value.getValuationDate(), value.getTotalValue()))
                        .toList(),
                rebalanceDates);
    }

    /** 새 실행을 만들지 않고 기존 일반 Portfolio를 보관함에 노출한다. */
    @Transactional
    public SavePortfolioResponse save(SavePortfolioRequest request, Long userId) {
        Portfolio portfolio = portfolioAccessService.getOwnedPortfolio(request.portfolioId(), userId);
        if (portfolio.getParentPortfolioId() != null) {
            throw new BusinessException(PortfolioErrorCode.COMPARISON_PORTFOLIO_NOT_SAVABLE);
        }
        Instant savedAt = clock.instant();
        int updatedRows = portfolioRepository.saveToArchiveIfUnsaved(
                portfolio.getId(), userId, request.title(), savedAt);
        if (updatedRows == 0) {
            throw new BusinessException(PortfolioErrorCode.PORTFOLIO_ALREADY_SAVED);
        }

        return new SavePortfolioResponse(
                portfolio.getId(),
                request.title(),
                true,
                savedAt.atOffset(ZoneOffset.UTC));
    }

    private Result findResult(Long portfolioId) {
        return resultRepository.findByPortfolioId(portfolioId)
                .orElseThrow(() -> new BusinessException(ResultErrorCode.RESULT_NOT_FOUND));
    }

    private List<ResultIntervalHolding> findIntervalHoldings(Collection<ResultInterval> intervals) {
        List<Long> intervalIds = intervals.stream().map(ResultInterval::getId).toList();
        if (intervalIds.isEmpty()) {
            return List.of();
        }
        return resultIntervalHoldingRepository
                .findByIdIntervalIdInOrderByIdIntervalIdAscIdStockAssetIdAsc(intervalIds);
    }

    private IntervalDetails findIntervalDetails(Collection<ResultInterval> intervals) {
        List<Long> intervalIds = intervals.stream().map(ResultInterval::getId).toList();
        if (intervalIds.isEmpty()) {
            return new IntervalDetails(List.of(), List.of());
        }
        return new IntervalDetails(
                resultIntervalTypeRepository
                        .findByIdIntervalIdInOrderByIdIntervalIdAscIdTypeAsc(intervalIds),
                resultIntervalAssetRepository
                        .findByIdIntervalIdInOrderByIdIntervalIdAscIdAssetTypeAsc(intervalIds));
    }

    private void ensureAllComparisonResultsExist(List<Long> portfolioIds, List<Result> results) {
        Set<Long> resultPortfolioIds = results.stream().map(Result::getPortfolioId).collect(Collectors.toSet());
        if (!resultPortfolioIds.containsAll(portfolioIds)) {
            throw new BusinessException(ResultErrorCode.RESULT_NOT_FOUND);
        }
    }

    private boolean isValidGraph(Result result, List<ResultDailyValue> dailyValues) {
        if (dailyValues.isEmpty()) {
            return false;
        }
        ResultDailyValue first = dailyValues.getFirst();
        ResultDailyValue last = dailyValues.getLast();
        return first.getValuationDate().equals(result.getActualStartDate())
                && last.getValuationDate().equals(result.getActualEndDate())
                && last.getTotalValue().equals(result.getFinalValue());
    }

    private record IntervalDetails(
            List<ResultIntervalType> types,
            List<ResultIntervalAsset> assets
    ) {
    }
}
