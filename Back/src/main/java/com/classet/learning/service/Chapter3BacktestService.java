package com.classet.learning.service;

import com.classet.calculation.spi.MarketDataUnavailableException;
import com.classet.engine.api.EngineException;
import com.classet.learning.dto.Chapter3BacktestRequest;
import com.classet.learning.dto.Chapter3BacktestResponse;
import com.classet.learning.scenario.model.Chapter3BacktestExecution;
import com.classet.learning.scenario.model.ResolvedChapter3Backtest;
import com.classet.marketdata.entity.DataVersion;
import com.classet.marketdata.repository.DataVersionRepository;
import org.springframework.stereotype.Service;

/** Chapter 3 요청을 검증·실행하고 결과를 저장하지 않은 채 공개 응답으로 반환한다. */
@Service
public class Chapter3BacktestService {

    private static final short CURRENT_DATA_VERSION_ID = 1;

    private final Chapter3AssetResolver assetResolver;
    private final DataVersionRepository dataVersionRepository;
    private final Chapter3BacktestExecutor backtestExecutor;
    private final Chapter3BacktestResponseMapper responseMapper;

    public Chapter3BacktestService(
            Chapter3AssetResolver assetResolver,
            DataVersionRepository dataVersionRepository,
            Chapter3BacktestExecutor backtestExecutor,
            Chapter3BacktestResponseMapper responseMapper
    ) {
        this.assetResolver = assetResolver;
        this.dataVersionRepository = dataVersionRepository;
        this.backtestExecutor = backtestExecutor;
        this.responseMapper = responseMapper;
    }

    public Chapter3BacktestResponse run(String scenarioId, Chapter3BacktestRequest request) {
        ResolvedChapter3Backtest resolved = assetResolver.resolve(scenarioId, request);
        DataVersion dataVersion = dataVersionRepository.findById(CURRENT_DATA_VERSION_ID)
                .orElseThrow(() -> new MarketDataUnavailableException(
                        "현재 금융 데이터 버전이 없습니다. data_version 반입 상태를 확인하세요."));
        String financialDataVersion = dataVersion.getFinancialDataVersion();
        if (financialDataVersion == null || financialDataVersion.isBlank()) {
            throw new MarketDataUnavailableException("현재 금융 데이터 버전 값이 올바르지 않습니다.");
        }

        Chapter3BacktestExecution execution;
        try {
            execution = backtestExecutor.execute(resolved);
        } catch (EngineException exception) {
            throw new MarketDataUnavailableException(
                    "Chapter 3 서버 시나리오를 계산할 수 없습니다: " + exception.code(),
                    exception);
        }
        return responseMapper.toResponse(resolved, execution, financialDataVersion);
    }
}
