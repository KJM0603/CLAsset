package com.classet.archive.service;

import com.classet.archive.dto.ArchiveDeleteResponse;
import com.classet.archive.dto.ArchiveDetailResponse;
import com.classet.archive.dto.ArchiveListResponse;
import com.classet.archive.dto.ArchiveLoadResponse;
import com.classet.global.exception.BusinessException;
import com.classet.rehearsal.dto.PortfolioResponse;
import com.classet.rehearsal.entity.Portfolio;
import com.classet.rehearsal.entity.StockAsset;
import com.classet.rehearsal.exception.PortfolioErrorCode;
import com.classet.rehearsal.repository.PortfolioRepository;
import com.classet.rehearsal.repository.StockAssetRepository;
import com.classet.rehearsal.service.PortfolioAccessService;
import com.classet.result.dto.AssetRatioResponse;
import com.classet.result.entity.Result;
import com.classet.result.entity.ResultAssetRatio;
import com.classet.result.entity.ResultInterval;
import com.classet.result.entity.ResultHolding;
import com.classet.result.entity.ResultIntervalAsset;
import com.classet.result.entity.ResultIntervalHolding;
import com.classet.result.entity.ResultIntervalType;
import com.classet.result.exception.ResultErrorCode;
import com.classet.result.repository.ResultAssetRatioRepository;
import com.classet.result.repository.ResultHoldingRepository;
import com.classet.result.repository.ResultIntervalAssetRepository;
import com.classet.result.repository.ResultIntervalHoldingRepository;
import com.classet.result.repository.ResultIntervalRepository;
import com.classet.result.repository.ResultIntervalTypeRepository;
import com.classet.result.repository.ResultRepository;
import com.classet.result.service.ResultResponseAssembler;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 저장된 Portfolio와 연결된 실행 스냅샷을 보관함 응답으로 조회하고 노출 상태를 변경한다. */
@Service
@Transactional(readOnly = true)
public class ArchiveService {

    private static final int RATIO_SCALE = 8;

    private final PortfolioAccessService portfolioAccessService;
    private final PortfolioRepository portfolioRepository;
    private final StockAssetRepository stockAssetRepository;
    private final ResultRepository resultRepository;
    private final ResultAssetRatioRepository resultAssetRatioRepository;
    private final ResultIntervalRepository resultIntervalRepository;
    private final ResultIntervalTypeRepository resultIntervalTypeRepository;
    private final ResultIntervalAssetRepository resultIntervalAssetRepository;
    private final ResultHoldingRepository resultHoldingRepository;
    private final ResultIntervalHoldingRepository resultIntervalHoldingRepository;
    private final ResultResponseAssembler resultResponseAssembler;
    private final Clock clock;

    public ArchiveService(
            PortfolioAccessService portfolioAccessService,
            PortfolioRepository portfolioRepository,
            StockAssetRepository stockAssetRepository,
            ResultRepository resultRepository,
            ResultAssetRatioRepository resultAssetRatioRepository,
            ResultIntervalRepository resultIntervalRepository,
            ResultIntervalTypeRepository resultIntervalTypeRepository,
            ResultIntervalAssetRepository resultIntervalAssetRepository,
            ResultHoldingRepository resultHoldingRepository,
            ResultIntervalHoldingRepository resultIntervalHoldingRepository,
            ResultResponseAssembler resultResponseAssembler,
            Clock clock) {
        this.portfolioAccessService = portfolioAccessService;
        this.portfolioRepository = portfolioRepository;
        this.stockAssetRepository = stockAssetRepository;
        this.resultRepository = resultRepository;
        this.resultAssetRatioRepository = resultAssetRatioRepository;
        this.resultIntervalRepository = resultIntervalRepository;
        this.resultIntervalTypeRepository = resultIntervalTypeRepository;
        this.resultIntervalAssetRepository = resultIntervalAssetRepository;
        this.resultHoldingRepository = resultHoldingRepository;
        this.resultIntervalHoldingRepository = resultIntervalHoldingRepository;
        this.resultResponseAssembler = resultResponseAssembler;
        this.clock = clock;
    }

    /** 로그인 사용자의 저장된 일반 실행을 저장 시각 역순으로 반환한다. */
    public ArchiveListResponse list(Long userId) {
        List<Portfolio> portfolios = portfolioRepository
                .findByUserIdAndSavedTrueAndParentPortfolioIdIsNullOrderBySavedAtDesc(userId);
        if (portfolios.isEmpty()) {
            return new ArchiveListResponse(List.of());
        }

        List<Long> portfolioIds = portfolios.stream().map(Portfolio::getId).toList();
        Map<Long, Result> resultByPortfolioId = resultRepository
                .findByPortfolioIdInOrderByPortfolioIdAsc(portfolioIds).stream()
                .collect(Collectors.toMap(Result::getPortfolioId, Function.identity()));
        Map<Long, Long> stockAmountByPortfolioId = stockAssetRepository
                .findByPortfolioIdInOrderByPortfolioIdAscIdAsc(portfolioIds).stream()
                .collect(Collectors.groupingBy(
                        StockAsset::getPortfolioId,
                        Collectors.summingLong(StockAsset::getCost)));

        List<ArchiveListResponse.Portfolio> responses = portfolios.stream()
                .map(portfolio -> toListItem(
                        portfolio,
                        requireResult(resultByPortfolioId, portfolio.getId()),
                        stockAmountByPortfolioId.getOrDefault(portfolio.getId(), 0L)))
                .toList();
        return new ArchiveListResponse(responses);
    }

    /** 저장 전략의 리허설 재입력에 필요한 설정만 반환한다. */
    public ArchiveLoadResponse load(Long portfolioId, Long userId) {
        Portfolio portfolio = getOwnedSavedPortfolio(portfolioId, userId);
        List<StockAsset> stockAssets = stockAssetRepository.findByPortfolioIdOrderByIdAsc(portfolioId);
        return toLoadResponse(portfolio, stockAssets);
    }

    /** 저장 전략의 설정, 결과 요약과 주요 변동 구간을 반환한다. */
    public ArchiveDetailResponse detail(Long portfolioId, Long userId) {
        Portfolio portfolio = getOwnedSavedPortfolio(portfolioId, userId);
        Result result = findResult(portfolioId);
        List<StockAsset> stockAssets = stockAssetRepository.findByPortfolioIdOrderByIdAsc(portfolioId);
        List<ResultAssetRatio> ratios = resultAssetRatioRepository.findByIdResultId(result.getId());
        List<ResultInterval> intervals = resultIntervalRepository
                .findByResultIdOrderByStartDateAscIdAsc(result.getId());
        IntervalDetails intervalDetails = findIntervalDetails(intervals);
        List<ResultHolding> holdings = resultHoldingRepository.findByIdResultIdOrderByIdStockAssetIdAsc(result.getId());

        return new ArchiveDetailResponse(
                toLoadResponse(portfolio, stockAssets),
                resultResponseAssembler.assembleDetail(result, ratios),
                resultResponseAssembler.assembleIntervals(
                        result.getId(), intervals, intervalDetails.types(), intervalDetails.assets(),
                        intervalDetails.holdings(), stockAssets),
                resultResponseAssembler.assembleHoldings(result.getId(), holdings, stockAssets));
    }

    /** 저장 데이터는 유지하고 보관함 노출 상태만 원자적으로 해제한다. */
    @Transactional
    public ArchiveDeleteResponse delete(Long portfolioId, Long userId) {
        Portfolio portfolio = portfolioAccessService.getOwnedPortfolio(portfolioId, userId);
        if (!portfolio.isSaved()) {
            throw new BusinessException(PortfolioErrorCode.PORTFOLIO_ALREADY_REMOVED);
        }

        Instant updatedAt = clock.instant();
        int updatedRows = portfolioRepository.removeFromArchiveIfSaved(portfolioId, userId, updatedAt);
        if (updatedRows == 0) {
            throw new BusinessException(PortfolioErrorCode.PORTFOLIO_ALREADY_REMOVED);
        }
        return new ArchiveDeleteResponse(portfolioId, false);
    }

    private Portfolio getOwnedSavedPortfolio(Long portfolioId, Long userId) {
        Portfolio portfolio = portfolioAccessService.getOwnedPortfolio(portfolioId, userId);
        if (!portfolio.isSaved()) {
            throw new BusinessException(PortfolioErrorCode.PORTFOLIO_NOT_SAVED);
        }
        return portfolio;
    }

    private Result findResult(Long portfolioId) {
        return resultRepository.findByPortfolioId(portfolioId)
                .orElseThrow(() -> new BusinessException(ResultErrorCode.RESULT_NOT_FOUND));
    }

    private Result requireResult(Map<Long, Result> resultByPortfolioId, Long portfolioId) {
        Result result = resultByPortfolioId.get(portfolioId);
        if (result == null) {
            throw new BusinessException(ResultErrorCode.RESULT_NOT_FOUND);
        }
        return result;
    }

    private ArchiveListResponse.Portfolio toListItem(
            Portfolio portfolio, Result result, long stockAmount) {
        return new ArchiveListResponse.Portfolio(
                portfolio.getId(),
                portfolio.getTitle(),
                portfolio.getRequestedStartDate(),
                portfolio.getRequestedEndDate(),
                portfolio.getTotalAmount(),
                initialRatios(portfolio, stockAmount),
                result.getReturnRate(),
                result.getMaxDrawdown());
    }

    private List<AssetRatioResponse> initialRatios(Portfolio portfolio, long stockAmount) {
        long totalAmount = portfolio.getTotalAmount();
        return List.of(
                ratio(AssetRatioResponse.Type.STOCK, stockAmount, totalAmount),
                ratio(AssetRatioResponse.Type.BOND, portfolio.getBond(), totalAmount),
                ratio(AssetRatioResponse.Type.GOLD, portfolio.getGold(), totalAmount),
                ratio(AssetRatioResponse.Type.CASH, portfolio.getCash(), totalAmount));
    }

    private AssetRatioResponse ratio(AssetRatioResponse.Type type, long amount, long totalAmount) {
        BigDecimal value = BigDecimal.valueOf(amount)
                .divide(BigDecimal.valueOf(totalAmount), RATIO_SCALE, RoundingMode.HALF_UP);
        return new AssetRatioResponse(type, value);
    }

    private ArchiveLoadResponse toLoadResponse(Portfolio portfolio, Collection<StockAsset> stockAssets) {
        PortfolioResponse assembled = resultResponseAssembler.assemblePortfolio(portfolio, stockAssets);
        return new ArchiveLoadResponse(
                portfolio.getId(),
                portfolio.getTitle(),
                portfolio.getTotalAmount(),
                portfolio.getRequestedStartDate(),
                portfolio.getRequestedEndDate(),
                assembled.assets(),
                assembled.rebalancing());
    }

    private IntervalDetails findIntervalDetails(Collection<ResultInterval> intervals) {
        List<Long> intervalIds = intervals.stream().map(ResultInterval::getId).toList();
        if (intervalIds.isEmpty()) {
            return new IntervalDetails(List.of(), List.of(), List.of());
        }
        return new IntervalDetails(
                resultIntervalTypeRepository
                        .findByIdIntervalIdInOrderByIdIntervalIdAscIdTypeAsc(intervalIds),
                resultIntervalAssetRepository
                        .findByIdIntervalIdInOrderByIdIntervalIdAscIdAssetTypeAsc(intervalIds),
                resultIntervalHoldingRepository
                        .findByIdIntervalIdInOrderByIdIntervalIdAscIdStockAssetIdAsc(intervalIds));
    }

    private record IntervalDetails(
            List<ResultIntervalType> types,
            List<ResultIntervalAsset> assets,
            List<ResultIntervalHolding> holdings
    ) {
    }
}
