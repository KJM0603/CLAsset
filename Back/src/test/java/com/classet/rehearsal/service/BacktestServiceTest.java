package com.classet.rehearsal.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.classet.calculation.BacktestEngineFactory;
import com.classet.calculation.error.CalculationErrorCode;
import com.classet.calculation.spi.MarketDataUnavailableException;
import com.classet.engine.BacktestEngine;
import com.classet.engine.api.BacktestRun;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.EngineException;
import com.classet.engine.api.ErrorCode;
import com.classet.global.exception.BusinessException;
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
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class BacktestServiceTest {

    @Mock
    private BacktestRequestValidator requestValidator;
    @Mock
    private AssetMasterRepository assetMasterRepository;
    @Mock
    private DataVersionRepository dataVersionRepository;
    @Mock
    private IssueDatasetVersionRepository issueDatasetVersionRepository;
    @Mock
    private BacktestEngineFactory engineFactory;
    @Mock
    private BacktestExecutionWriter executionWriter;
    @Mock
    private BacktestEngine engine;

    private BacktestService service;

    @BeforeEach
    void setUp() {
        service = new BacktestService(
                requestValidator, assetMasterRepository, dataVersionRepository, issueDatasetVersionRepository,
                engineFactory, executionWriter);
    }

    @Test
    void code를_symbol로_조회하고_엔진에는_assetId를_전달한다() {
        BacktestRequest request = request(
                List.of(new InvestedAssetRequest("069500", 2_000_000L)),
                List.of(new InvestedAssetRequest("005930", 2_000_000L)),
                3_000_000L, 2_000_000L, 1_000_000L);
        AssetMaster etf = asset("ETF-069500", "069500", AssetMasterType.ETF);
        AssetMaster stock = asset("STOCK-005930", "005930", AssetMasterType.STOCK);
        when(assetMasterRepository.findBySymbolIn(any())).thenReturn(List.of(stock, etf));

        DataVersion dataVersion = org.mockito.Mockito.mock(DataVersion.class);
        when(dataVersion.getFinancialDataVersion()).thenReturn("financial-v1");
        when(dataVersionRepository.findById((short) 1)).thenReturn(Optional.of(dataVersion));
        IssueDatasetVersion issueVersion = org.mockito.Mockito.mock(IssueDatasetVersion.class);
        when(issueVersion.getDatasetVersion()).thenReturn("issues-v1");
        when(issueDatasetVersionRepository.findActiveEconomicIssues()).thenReturn(Optional.of(issueVersion));
        when(engineFactory.create()).thenReturn(engine);
        BacktestRun run = new BacktestRun(null, List.of(), "calc-v1");
        when(engine.runWithComparisons(any())).thenReturn(run);
        ExecutionResultResponse expected = org.mockito.Mockito.mock(ExecutionResultResponse.class);
        when(executionWriter.persist(any(), any(), any(), any(), any(Integer.class), any(), any()))
                .thenReturn(expected);

        ExecutionResultResponse actual = service.run(7L, request);

        assertThat(actual).isSameAs(expected);
        ArgumentCaptor<BacktestSpec> specCaptor = ArgumentCaptor.forClass(BacktestSpec.class);
        verify(engine).runWithComparisons(specCaptor.capture());
        BacktestSpec spec = specCaptor.getValue();
        assertThat(spec.etfHoldings()).extracting("assetId").containsExactly("ETF-069500");
        assertThat(spec.stockHoldings()).extracting("assetId").containsExactly("STOCK-005930");
        verify(executionWriter).persist(
                org.mockito.ArgumentMatchers.eq(7L),
                org.mockito.ArgumentMatchers.eq(spec),
                org.mockito.ArgumentMatchers.argThat(map -> map.keySet()
                        .containsAll(List.of("ETF-069500", "STOCK-005930"))),
                org.mockito.ArgumentMatchers.eq(run),
                any(Integer.class),
                org.mockito.ArgumentMatchers.eq("financial-v1"),
                org.mockito.ArgumentMatchers.eq("issues-v1"));
        verify(issueDatasetVersionRepository).findActiveEconomicIssues();
    }

    @Test
    void 같은_code가_ETF와_단일종목에_중복되면_DB_조회_전에_거절한다() {
        BacktestRequest request = request(
                List.of(new InvestedAssetRequest("069500", 2_000_000L)),
                List.of(new InvestedAssetRequest("069500", 2_000_000L)),
                3_000_000L, 2_000_000L, 1_000_000L);

        assertThatThrownBy(() -> service.run(7L, request))
                .isInstanceOf(BusinessException.class);

        verifyNoInteractions(assetMasterRepository, dataVersionRepository, issueDatasetVersionRepository,
                engineFactory, executionWriter);
    }

    @Test
    void 존재하지_않거나_요청_유형이_다른_종목은_엔진_호출_전에_거절한다() {
        BacktestRequest request = request(
                List.of(new InvestedAssetRequest("069500", 4_000_000L)),
                List.of(), 3_000_000L, 2_000_000L, 1_000_000L);
        AssetMaster wrongType = org.mockito.Mockito.mock(AssetMaster.class);
        when(wrongType.getSymbol()).thenReturn("069500");
        when(wrongType.getType()).thenReturn(AssetMasterType.STOCK);
        when(assetMasterRepository.findBySymbolIn(any())).thenReturn(List.of(wrongType));

        assertThatThrownBy(() -> service.run(7L, request))
                .isInstanceOf(BusinessException.class);

        verifyNoInteractions(dataVersionRepository, engineFactory, executionWriter);
    }

    @Test
    void EngineException은_공통_매퍼의_BusinessException으로_변환한다() {
        BacktestRequest request = cashOnlyRequest();
        DataVersion dataVersion = org.mockito.Mockito.mock(DataVersion.class);
        when(dataVersionRepository.findById((short) 1)).thenReturn(Optional.of(dataVersion));
        when(engineFactory.create()).thenReturn(engine);
        when(engine.runWithComparisons(any()))
                .thenThrow(new EngineException(ErrorCode.PERIOD_TOO_SHORT, "내부 상세"));

        assertThatThrownBy(() -> service.run(7L, request))
                .isInstanceOf(BusinessException.class)
                .satisfies(error -> {
                    BusinessException business = (BusinessException) error;
                    assertThat(business.getErrorCode()).isEqualTo(CalculationErrorCode.PERIOD_TOO_SHORT);
                    assertThat(business.getCause()).isInstanceOf(EngineException.class);
                });

        verify(executionWriter, never()).persist(any(), any(), any(), any(), any(Integer.class), any(), any());
    }

    @Test
    void MarketDataUnavailableException은_잡지_않고_그대로_전파한다() {
        BacktestRequest request = cashOnlyRequest();
        DataVersion dataVersion = org.mockito.Mockito.mock(DataVersion.class);
        when(dataVersionRepository.findById((short) 1)).thenReturn(Optional.of(dataVersion));
        MarketDataUnavailableException unavailable = new MarketDataUnavailableException("콜금리 미반입");
        when(engineFactory.create()).thenThrow(unavailable);

        assertThatThrownBy(() -> service.run(7L, request)).isSameAs(unavailable);

        verify(executionWriter, never()).persist(any(), any(), any(), any(), any(Integer.class), any(), any());
    }

    @Test
    void dataVersion_행이_없으면_데이터_장애로_처리하고_엔진을_호출하지_않는다() {
        when(dataVersionRepository.findById((short) 1)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.run(7L, cashOnlyRequest()))
                .isInstanceOf(MarketDataUnavailableException.class);

        verifyNoInteractions(engineFactory, executionWriter);
    }

    @Test
    void 활성_이슈_버전이_없으면_Result_저장에_null을_전달한다() {
        DataVersion dataVersion = org.mockito.Mockito.mock(DataVersion.class);
        when(dataVersion.getFinancialDataVersion()).thenReturn("financial-v1");
        when(dataVersionRepository.findById((short) 1)).thenReturn(Optional.of(dataVersion));
        when(issueDatasetVersionRepository.findActiveEconomicIssues()).thenReturn(Optional.empty());
        when(engineFactory.create()).thenReturn(engine);
        BacktestRun run = new BacktestRun(null, List.of(), "calc-v1");
        when(engine.runWithComparisons(any())).thenReturn(run);

        service.run(7L, cashOnlyRequest());

        verify(issueDatasetVersionRepository).findActiveEconomicIssues();
        verify(executionWriter).persist(
                org.mockito.ArgumentMatchers.eq(7L),
                any(), any(), org.mockito.ArgumentMatchers.eq(run), any(Integer.class),
                org.mockito.ArgumentMatchers.eq("financial-v1"),
                org.mockito.ArgumentMatchers.isNull());
    }

    private static BacktestRequest request(
            List<InvestedAssetRequest> etf,
            List<InvestedAssetRequest> stocks,
            long bond,
            long gold,
            long cash) {
        return new BacktestRequest(
                10_000_000L,
                LocalDate.of(2020, 1, 1),
                LocalDate.of(2025, 1, 1),
                etf, stocks, bond, gold, cash);
    }

    private static BacktestRequest cashOnlyRequest() {
        return new BacktestRequest(
                1_000_000L,
                LocalDate.of(2020, 1, 1),
                LocalDate.of(2025, 1, 1),
                List.of(), List.of(), 0L, 0L, 1_000_000L);
    }

    private static AssetMaster asset(String assetId, String symbol, AssetMasterType type) {
        AssetMaster asset = org.mockito.Mockito.mock(AssetMaster.class);
        when(asset.getAssetId()).thenReturn(assetId);
        when(asset.getSymbol()).thenReturn(symbol);
        when(asset.getType()).thenReturn(type);
        return asset;
    }
}
