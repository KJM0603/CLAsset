package com.classet.rehearsal.service;

import com.classet.calculation.BacktestEngineFactory;
import com.classet.calculation.error.EngineErrorMapper;
import com.classet.calculation.spi.MarketDataUnavailableException;
import com.classet.engine.api.BacktestRun;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.EngineException;
import com.classet.engine.api.Holding;
import com.classet.global.exception.BusinessException;
import com.classet.global.exception.CommonErrorCode;
import com.classet.issue.entity.IssueDatasetVersion;
import com.classet.issue.repository.IssueDatasetVersionRepository;
import com.classet.marketdata.entity.AssetMaster;
import com.classet.marketdata.entity.AssetMasterType;
import com.classet.marketdata.entity.DataVersion;
import com.classet.marketdata.repository.AssetMasterRepository;
import com.classet.marketdata.repository.DataVersionRepository;
import com.classet.rehearsal.dto.BacktestRequest;
import com.classet.rehearsal.dto.InvestedAssetRequest;
import com.classet.result.dto.ExecutionResultResponse;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 리허설 요청 검증, 엔진 실행과 원자적 결과 저장을 연결한다. */
@Service
public class BacktestService {

    private static final short CURRENT_DATA_VERSION_ID = 1;

    private final BacktestRequestValidator requestValidator;
    private final AssetMasterRepository assetMasterRepository;
    private final DataVersionRepository dataVersionRepository;
    private final IssueDatasetVersionRepository issueDatasetVersionRepository;
    private final BacktestEngineFactory engineFactory;
    private final BacktestExecutionWriter executionWriter;

    public BacktestService(
            BacktestRequestValidator requestValidator,
            AssetMasterRepository assetMasterRepository,
            DataVersionRepository dataVersionRepository,
            IssueDatasetVersionRepository issueDatasetVersionRepository,
            BacktestEngineFactory engineFactory,
            BacktestExecutionWriter executionWriter) {
        this.requestValidator = requestValidator;
        this.assetMasterRepository = assetMasterRepository;
        this.dataVersionRepository = dataVersionRepository;
        this.issueDatasetVersionRepository = issueDatasetVersionRepository;
        this.engineFactory = engineFactory;
        this.executionWriter = executionWriter;
    }

    /** 요청을 실행하고 부모·비교 결과를 모두 저장한 뒤 최초 결과 화면 응답을 반환한다. */
    @Transactional
    public ExecutionResultResponse run(Long userId, BacktestRequest request) {
        requestValidator.validate(request);
        ResolvedSpec resolved = resolveSpec(request);
        DataVersion dataVersion = dataVersionRepository.findById(CURRENT_DATA_VERSION_ID)
                .orElseThrow(() -> new MarketDataUnavailableException(
                        "현재 금융 데이터 버전이 없습니다. data_version 반입 상태를 확인하세요."));
        // 한 실행의 원본·비교 Result가 서로 다른 이슈 버전을 갖지 않도록 엔진 실행 전에 한 번만 읽는다.
        String issueDataVersion = issueDatasetVersionRepository.findActiveEconomicIssues()
                .map(IssueDatasetVersion::getDatasetVersion)
                .orElse(null);

        long startedAt = System.nanoTime();
        BacktestRun run;
        try {
            run = engineFactory.create().runWithComparisons(resolved.spec());
        } catch (EngineException exception) {
            throw EngineErrorMapper.toBusinessException(exception);
        }
        int calculationMs = elapsedMillis(startedAt);

        return executionWriter.persist(
                userId,
                resolved.spec(),
                resolved.assetsById(),
                run,
                calculationMs,
                dataVersion.getFinancialDataVersion(),
                issueDataVersion);
    }

    private ResolvedSpec resolveSpec(BacktestRequest request) {
        List<RequestedAsset> requestedAssets = new ArrayList<>(request.etf().size() + request.stocks().size());
        request.etf().forEach(asset -> requestedAssets.add(new RequestedAsset(asset, AssetMasterType.ETF)));
        request.stocks().forEach(asset -> requestedAssets.add(new RequestedAsset(asset, AssetMasterType.STOCK)));

        Set<String> codes = new LinkedHashSet<>();
        for (RequestedAsset requested : requestedAssets) {
            if (!codes.add(requested.asset().code())) {
                throw new BusinessException(CommonErrorCode.INVALID_REQUEST);
            }
        }

        Map<String, AssetMaster> assetsBySymbol = new LinkedHashMap<>();
        if (!codes.isEmpty()) {
            for (AssetMaster master : assetMasterRepository.findBySymbolIn(codes)) {
                assetsBySymbol.put(master.getSymbol(), master);
            }
        }

        Map<String, AssetMaster> assetsById = new LinkedHashMap<>();
        for (RequestedAsset requested : requestedAssets) {
            AssetMaster master = assetsBySymbol.get(requested.asset().code());
            if (master == null || master.getType() != requested.expectedType()) {
                throw new BusinessException(CommonErrorCode.INVALID_REQUEST);
            }
            assetsById.put(master.getAssetId(), master);
        }

        BacktestSpec spec = new BacktestSpec(
                request.totalAmount(),
                request.startDate(),
                request.endDate(),
                holdings(request.etf(), assetsBySymbol),
                holdings(request.stocks(), assetsBySymbol),
                request.bondAmount(),
                request.goldAmount(),
                request.cashAmount(),
                request.rebalancing().toEngine());
        return new ResolvedSpec(spec, Map.copyOf(assetsById));
    }

    private static List<Holding> holdings(
            List<InvestedAssetRequest> requested, Map<String, AssetMaster> assetsBySymbol) {
        return requested.stream()
                .map(asset -> new Holding(assetsBySymbol.get(asset.code()).getAssetId(), asset.amount()))
                .toList();
    }

    private static int elapsedMillis(long startedAt) {
        long elapsed = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedAt);
        return (int) Math.min(elapsed, Integer.MAX_VALUE);
    }

    private record RequestedAsset(InvestedAssetRequest asset, AssetMasterType expectedType) {
    }

    private record ResolvedSpec(BacktestSpec spec, Map<String, AssetMaster> assetsById) {
    }
}
