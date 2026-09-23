package com.classet.archive.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.classet.global.exception.BusinessException;
import com.classet.rehearsal.dto.PortfolioAssetResponse;
import com.classet.rehearsal.entity.Portfolio;
import com.classet.rehearsal.entity.StockAsset;
import com.classet.rehearsal.entity.StockAssetType;
import com.classet.rehearsal.exception.PortfolioErrorCode;
import com.classet.rehearsal.repository.PortfolioRepository;
import com.classet.rehearsal.repository.StockAssetRepository;
import com.classet.rehearsal.service.PortfolioAccessService;
import com.classet.result.dto.AssetRatioResponse;
import com.classet.result.entity.AssetType;
import com.classet.result.entity.Result;
import com.classet.result.entity.ResultAssetRatio;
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
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

@ExtendWith(MockitoExtension.class)
class ArchiveServiceTest {

    private static final Long USER_ID = 42L;
    private static final Instant NOW = Instant.parse("2026-09-11T05:00:00Z");

    @Mock
    private PortfolioAccessService portfolioAccessService;
    @Mock
    private PortfolioRepository portfolioRepository;
    @Mock
    private StockAssetRepository stockAssetRepository;
    @Mock
    private ResultRepository resultRepository;
    @Mock
    private ResultAssetRatioRepository resultAssetRatioRepository;
    @Mock
    private ResultIntervalRepository resultIntervalRepository;
    @Mock
    private ResultIntervalTypeRepository resultIntervalTypeRepository;
    @Mock
    private ResultIntervalAssetRepository resultIntervalAssetRepository;
    @Mock
    private ResultHoldingRepository resultHoldingRepository;
    @Mock
    private ResultIntervalHoldingRepository resultIntervalHoldingRepository;

    private ArchiveService archiveService;

    @BeforeEach
    void setUp() {
        archiveService = new ArchiveService(
                portfolioAccessService,
                portfolioRepository,
                stockAssetRepository,
                resultRepository,
                resultAssetRatioRepository,
                resultIntervalRepository,
                resultIntervalTypeRepository,
                resultIntervalAssetRepository,
                resultHoldingRepository,
                resultIntervalHoldingRepository,
                new ResultResponseAssembler(),
                Clock.fixed(NOW, ZoneOffset.UTC));
    }

    @Test
    void 목록이_없으면_빈_배열이고_하위_조회는_하지_않는다() {
        when(portfolioRepository.findByUserIdAndSavedTrueAndParentPortfolioIdIsNullOrderBySavedAtDesc(USER_ID))
                .thenReturn(List.of());

        var response = archiveService.list(USER_ID);

        assertThat(response.portfolios()).isEmpty();
        verify(resultRepository, never()).findByPortfolioIdInOrderByPortfolioIdAsc(List.of());
        verify(stockAssetRepository, never()).findByPortfolioIdInOrderByPortfolioIdAscIdAsc(List.of());
    }

    @Test
    void 목록은_bulk_조회하고_저장순서와_초기_자산비중을_보존한다() {
        Portfolio recent = savedPortfolio(2L, "최근 전략", Instant.parse("2026-09-11T04:00:00Z"));
        Portfolio old = savedPortfolio(1L, "이전 전략", Instant.parse("2026-09-10T04:00:00Z"));
        List<Long> portfolioIds = List.of(2L, 1L);
        when(portfolioRepository.findByUserIdAndSavedTrueAndParentPortfolioIdIsNullOrderBySavedAtDesc(USER_ID))
                .thenReturn(List.of(recent, old));
        when(resultRepository.findByPortfolioIdInOrderByPortfolioIdAsc(portfolioIds))
                .thenReturn(List.of(result(11L, 1L), result(12L, 2L)));
        when(stockAssetRepository.findByPortfolioIdInOrderByPortfolioIdAscIdAsc(portfolioIds))
                .thenReturn(List.of(
                        stockAsset(21L, 2L, StockAssetType.ETF, "KODEX 200", "069500", 2_000_000L),
                        stockAsset(22L, 2L, StockAssetType.STOCK, "삼성전자", "005930", 2_000_000L),
                        stockAsset(11L, 1L, StockAssetType.STOCK, "삼성전자", "005930", 4_000_000L)));

        var response = archiveService.list(USER_ID);

        assertThat(response.portfolios()).extracting(item -> item.portfolioId())
                .containsExactly(2L, 1L);
        assertThat(response.portfolios().getFirst().assetRatios())
                .extracting(AssetRatioResponse::type)
                .containsExactly(
                        AssetRatioResponse.Type.STOCK,
                        AssetRatioResponse.Type.BOND,
                        AssetRatioResponse.Type.GOLD,
                        AssetRatioResponse.Type.CASH);
        assertThat(response.portfolios().getFirst().assetRatios().getFirst().ratio())
                .isEqualByComparingTo("0.40000000");
        assertThat(response.portfolios().getFirst().returnRate())
                .isEqualByComparingTo("0.32000000");
        verify(resultRepository).findByPortfolioIdInOrderByPortfolioIdAsc(portfolioIds);
        verify(stockAssetRepository).findByPortfolioIdInOrderByPortfolioIdAscIdAsc(portfolioIds);
    }

    @Test
    void 목록의_저장_Portfolio에_Result가_없으면_404다() {
        Portfolio portfolio = savedPortfolio(1L, "전략", NOW);
        when(portfolioRepository.findByUserIdAndSavedTrueAndParentPortfolioIdIsNullOrderBySavedAtDesc(USER_ID))
                .thenReturn(List.of(portfolio));
        when(resultRepository.findByPortfolioIdInOrderByPortfolioIdAsc(List.of(1L))).thenReturn(List.of());
        when(stockAssetRepository.findByPortfolioIdInOrderByPortfolioIdAscIdAsc(List.of(1L))).thenReturn(List.of());

        assertThatThrownBy(() -> archiveService.list(USER_ID))
                .isInstanceOf(BusinessException.class)
                .satisfies(error -> assertThat(((BusinessException) error).getErrorCode())
                        .isEqualTo(ResultErrorCode.RESULT_NOT_FOUND));
    }

    @ParameterizedTest
    @MethodSource("accessErrors")
    void load는_공통_404와_403을_그대로_전달한다(PortfolioErrorCode errorCode) {
        when(portfolioAccessService.getOwnedPortfolio(1L, USER_ID))
                .thenThrow(new BusinessException(errorCode));

        assertThatThrownBy(() -> archiveService.load(1L, USER_ID))
                .isInstanceOf(BusinessException.class)
                .satisfies(error -> assertThat(((BusinessException) error).getErrorCode()).isEqualTo(errorCode));

        verify(stockAssetRepository, never()).findByPortfolioIdOrderByIdAsc(1L);
    }

    static Stream<Arguments> accessErrors() {
        return Stream.of(
                Arguments.of(PortfolioErrorCode.PORTFOLIO_NOT_FOUND),
                Arguments.of(PortfolioErrorCode.PORTFOLIO_ACCESS_DENIED));
    }

    @Test
    void 미저장_Portfolio는_load할_수_없다() {
        Portfolio portfolio = portfolio(1L);
        when(portfolioAccessService.getOwnedPortfolio(1L, USER_ID)).thenReturn(portfolio);

        assertThatThrownBy(() -> archiveService.load(1L, USER_ID))
                .isInstanceOf(BusinessException.class)
                .satisfies(error -> assertThat(((BusinessException) error).getErrorCode())
                        .isEqualTo(PortfolioErrorCode.PORTFOLIO_NOT_SAVED));
    }

    @Test
    void load는_실행당시_ETF와_종목_표시정보를_포함한다() {
        Portfolio portfolio = savedPortfolio(1L, "안정형", NOW);
        StockAsset etf = stockAsset(1L, 1L, StockAssetType.ETF,
                "KODEX 200", "069500", 4_000_000L);
        when(portfolioAccessService.getOwnedPortfolio(1L, USER_ID)).thenReturn(portfolio);
        when(stockAssetRepository.findByPortfolioIdOrderByIdAsc(1L)).thenReturn(List.of(etf));

        var response = archiveService.load(1L, USER_ID);

        assertThat(response.title()).isEqualTo("안정형");
        assertThat(response.assets()).extracting(PortfolioAssetResponse::type)
                .containsExactly(
                        PortfolioAssetResponse.Type.ETF,
                        PortfolioAssetResponse.Type.BOND,
                        PortfolioAssetResponse.Type.GOLD,
                        PortfolioAssetResponse.Type.CASH);
        assertThat(response.assets().getFirst().code()).isEqualTo("069500");
        assertThat(response.assets().getFirst().name()).isEqualTo("KODEX 200");
    }

    @Test
    void detail은_저장설정_Result버전과_종료비중을_함께_반환한다() {
        Portfolio portfolio = savedPortfolio(1L, "안정형", NOW);
        Result result = result(11L, 1L);
        ResultAssetRatio ratio = new ResultAssetRatio(
                11L, AssetType.STOCK, new BigDecimal("0.46000000"),
                new BigDecimal("0.32000000"), 6_072_000L);
        when(portfolioAccessService.getOwnedPortfolio(1L, USER_ID)).thenReturn(portfolio);
        when(resultRepository.findByPortfolioId(1L)).thenReturn(Optional.of(result));
        when(stockAssetRepository.findByPortfolioIdOrderByIdAsc(1L)).thenReturn(List.of());
        when(resultAssetRatioRepository.findByIdResultId(11L)).thenReturn(List.of(ratio));
        when(resultIntervalRepository.findByResultIdOrderByStartDateAscIdAsc(11L)).thenReturn(List.of());

        var response = archiveService.detail(1L, USER_ID);

        assertThat(response.portfolio().portfolioId()).isEqualTo(1L);
        assertThat(response.result().resultId()).isEqualTo(11L);
        assertThat(response.result().versions().issueDataVersion()).isEqualTo("issue-v1");
        assertThat(response.result().endAssetRatios().getFirst().ratio())
                .isEqualByComparingTo("0.46000000");
        assertThat(response.intervals()).isEmpty();
        verify(resultIntervalTypeRepository, never())
                .findByIdIntervalIdInOrderByIdIntervalIdAscIdTypeAsc(List.of());
    }

    @Test
    void detail의_Result가_없으면_404다() {
        Portfolio portfolio = savedPortfolio(1L, "안정형", NOW);
        when(portfolioAccessService.getOwnedPortfolio(1L, USER_ID)).thenReturn(portfolio);
        when(resultRepository.findByPortfolioId(1L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> archiveService.detail(1L, USER_ID))
                .isInstanceOf(BusinessException.class)
                .satisfies(error -> assertThat(((BusinessException) error).getErrorCode())
                        .isEqualTo(ResultErrorCode.RESULT_NOT_FOUND));
    }

    @Test
    void delete는_조건부_갱신으로_노출만_해제한다() {
        Portfolio portfolio = savedPortfolio(1L, "안정형", NOW.minusSeconds(60));
        when(portfolioAccessService.getOwnedPortfolio(1L, USER_ID)).thenReturn(portfolio);
        when(portfolioRepository.removeFromArchiveIfSaved(1L, USER_ID, NOW)).thenReturn(1);

        var response = archiveService.delete(1L, USER_ID);

        assertThat(response.portfolioId()).isEqualTo(1L);
        assertThat(response.isSaved()).isFalse();
        verify(portfolioRepository).removeFromArchiveIfSaved(1L, USER_ID, NOW);
        verify(portfolioRepository, never()).delete(portfolio);
    }

    @Test
    void 이미_제외됐거나_동시요청에서_뒤진_delete는_409다() {
        Portfolio unsaved = portfolio(1L);
        when(portfolioAccessService.getOwnedPortfolio(1L, USER_ID)).thenReturn(unsaved);

        assertThatThrownBy(() -> archiveService.delete(1L, USER_ID))
                .isInstanceOf(BusinessException.class)
                .satisfies(error -> assertThat(((BusinessException) error).getErrorCode())
                        .isEqualTo(PortfolioErrorCode.PORTFOLIO_ALREADY_REMOVED));

        Portfolio saved = savedPortfolio(2L, "전략", NOW.minusSeconds(60));
        when(portfolioAccessService.getOwnedPortfolio(2L, USER_ID)).thenReturn(saved);
        when(portfolioRepository.removeFromArchiveIfSaved(2L, USER_ID, NOW)).thenReturn(0);

        assertThatThrownBy(() -> archiveService.delete(2L, USER_ID))
                .isInstanceOf(BusinessException.class)
                .satisfies(error -> assertThat(((BusinessException) error).getErrorCode())
                        .isEqualTo(PortfolioErrorCode.PORTFOLIO_ALREADY_REMOVED));
    }

    private static Portfolio portfolio(Long id) {
        Portfolio portfolio = new Portfolio(
                USER_ID, 10_000_000L, 3_000_000L, 2_000_000L, 1_000_000L,
                LocalDate.of(2020, 1, 1), LocalDate.of(2025, 1, 1));
        ReflectionTestUtils.setField(portfolio, "id", id);
        return portfolio;
    }

    private static Portfolio savedPortfolio(Long id, String title, Instant savedAt) {
        Portfolio portfolio = portfolio(id);
        portfolio.saveToArchive(title, savedAt);
        return portfolio;
    }

    private static StockAsset stockAsset(
            Long id, Long portfolioId, StockAssetType type, String name, String symbol, Long cost) {
        StockAsset asset = new StockAsset(portfolioId, type, name, symbol, cost);
        ReflectionTestUtils.setField(asset, "id", id);
        return asset;
    }

    private static Result result(Long id, Long portfolioId) {
        Result result = new Result(
                portfolioId,
                LocalDate.of(2020, 1, 2), LocalDate.of(2024, 12, 30),
                13_200_000L, new BigDecimal("0.32000000"), new BigDecimal("-0.18600000"),
                10, "financial-v1", "policy-v1", "issue-v1");
        ReflectionTestUtils.setField(result, "id", id);
        return result;
    }
}
