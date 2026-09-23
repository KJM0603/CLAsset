package com.classet.result.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.classet.global.exception.BusinessException;
import com.classet.rehearsal.entity.ComparisonType;
import com.classet.rehearsal.entity.Portfolio;
import com.classet.rehearsal.exception.PortfolioErrorCode;
import com.classet.rehearsal.repository.PortfolioRepository;
import com.classet.rehearsal.repository.StockAssetRepository;
import com.classet.rehearsal.service.PortfolioAccessService;
import com.classet.result.dto.ResultComparisonResponse;
import com.classet.result.dto.ResultGraphResponse;
import com.classet.result.dto.SavePortfolioRequest;
import com.classet.result.entity.Result;
import com.classet.result.entity.ResultDailyValue;
import com.classet.result.exception.ResultErrorCode;
import com.classet.result.repository.ResultAssetRatioRepository;
import com.classet.result.repository.ResultDailyValueRepository;
import com.classet.result.repository.ResultHoldingRepository;
import com.classet.result.repository.ResultIntervalAssetRepository;
import com.classet.result.repository.ResultIntervalHoldingRepository;
import com.classet.result.repository.ResultIntervalRepository;
import com.classet.result.repository.ResultIntervalTypeRepository;
import com.classet.result.repository.ResultRepository;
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
class ResultServiceTest {

    private static final Long USER_ID = 42L;
    private static final Instant SAVED_AT = Instant.parse("2026-09-10T03:04:05Z");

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
    private ResultDailyValueRepository resultDailyValueRepository;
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
    @Mock
    private ComparisonGraphService comparisonGraphService;

    private ResultService resultService;

    @BeforeEach
    void setUp() {
        resultService = new ResultService(
                portfolioAccessService,
                portfolioRepository,
                stockAssetRepository,
                resultRepository,
                resultAssetRatioRepository,
                resultDailyValueRepository,
                resultIntervalRepository,
                resultIntervalTypeRepository,
                resultIntervalAssetRepository,
                resultHoldingRepository,
                resultIntervalHoldingRepository,
                new ResultResponseAssembler(),
                comparisonGraphService,
                Clock.fixed(SAVED_AT, ZoneOffset.UTC));
    }

    @ParameterizedTest
    @MethodSource("accessErrors")
    void 접근_서비스의_404와_403을_그대로_전달한다(PortfolioErrorCode errorCode) {
        when(portfolioAccessService.getOwnedPortfolio(1L, USER_ID))
                .thenThrow(new BusinessException(errorCode));

        assertThatThrownBy(() -> resultService.load(1L, USER_ID))
                .isInstanceOf(BusinessException.class)
                .satisfies(error -> assertThat(((BusinessException) error).getErrorCode()).isEqualTo(errorCode));

        verify(resultRepository, never()).findByPortfolioId(1L);
    }

    static Stream<Arguments> accessErrors() {
        return Stream.of(
                Arguments.of(PortfolioErrorCode.PORTFOLIO_NOT_FOUND),
                Arguments.of(PortfolioErrorCode.PORTFOLIO_ACCESS_DENIED));
    }

    @Test
    void 연결된_Result가_없으면_404다() {
        Portfolio portfolio = portfolio(1L);
        when(portfolioAccessService.getOwnedPortfolio(1L, USER_ID)).thenReturn(portfolio);
        when(resultRepository.findByPortfolioId(1L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> resultService.load(1L, USER_ID))
                .isInstanceOf(BusinessException.class)
                .satisfies(error -> assertThat(((BusinessException) error).getErrorCode())
                        .isEqualTo(ResultErrorCode.RESULT_NOT_FOUND));
    }

    @Test
    void 미저장_Portfolio도_버전과_구간을_포함해_조회한다() {
        Portfolio portfolio = portfolio(1L);
        Result result = result(11L, 1L, 13_200_000L);
        when(portfolioAccessService.getOwnedPortfolio(1L, USER_ID)).thenReturn(portfolio);
        when(resultRepository.findByPortfolioId(1L)).thenReturn(Optional.of(result));
        when(stockAssetRepository.findByPortfolioIdOrderByIdAsc(1L)).thenReturn(List.of());
        when(resultAssetRatioRepository.findByIdResultId(11L)).thenReturn(List.of());
        when(resultIntervalRepository.findByResultIdOrderByStartDateAscIdAsc(11L)).thenReturn(List.of());

        var response = resultService.load(1L, USER_ID);

        assertThat(portfolio.isSaved()).isFalse();
        assertThat(response.portfolioId()).isEqualTo(1L);
        assertThat(response.resultId()).isEqualTo(11L);
        assertThat(response.result().versions().financialDataVersion()).isEqualTo("financial-v1");
        assertThat(response.result().versions().calculationPolicyVersion()).isEqualTo("policy-v1");
        assertThat(response.result().versions().issueDataVersion()).isEqualTo("issue-v1");
        assertThat(response.intervals()).isEmpty();
        verify(resultIntervalTypeRepository, never())
                .findByIdIntervalIdInOrderByIdIntervalIdAscIdTypeAsc(List.of());
    }

    @Test
    void 비교_자식이_없으면_빈_배열이며_상세_조회도_하지_않는다() {
        Portfolio original = portfolio(1L);
        when(portfolioAccessService.getOwnedPortfolio(1L, USER_ID)).thenReturn(original);
        when(portfolioRepository.findByParentPortfolioIdAndUserIdAndComparisonTypeInOrderByIdAsc(
                1L, USER_ID, ComparisonType.systemGeneratedOrder()))
                .thenReturn(List.of());

        ResultComparisonResponse response = resultService.comparison(1L, USER_ID);

        assertThat(response.portfolioId()).isEqualTo(1L);
        assertThat(response.comparisons()).isEmpty();
        verify(resultRepository, never()).findByPortfolioIdInOrderByPortfolioIdAsc(List.of());
    }

    @ParameterizedTest
    @MethodSource("comparisonCounts")
    void 비교_결과를_2개와_3개_모두_bulk로_조회하고_고정_순서로_반환한다(int count) {
        Portfolio original = portfolio(1L);
        List<Portfolio> children = List.of(
                comparisonPortfolio(2L, 1L, ComparisonType.MDD_DEFENSE),
                comparisonPortfolio(3L, 1L, ComparisonType.MAX_RETURN),
                comparisonPortfolio(4L, 1L, ComparisonType.MIN_MDD)).subList(0, count);
        List<Result> results = children.stream()
                .map(child -> result(child.getId() + 10, child.getId(), 11_000_000L + child.getId()))
                .toList();
        List<Long> portfolioIds = children.stream().map(Portfolio::getId).toList();
        List<Long> resultIds = results.stream().map(Result::getId).toList();

        when(portfolioAccessService.getOwnedPortfolio(1L, USER_ID)).thenReturn(original);
        when(portfolioRepository.findByParentPortfolioIdAndUserIdAndComparisonTypeInOrderByIdAsc(
                1L, USER_ID, ComparisonType.systemGeneratedOrder()))
                .thenReturn(children);
        when(resultRepository.findByPortfolioIdInOrderByPortfolioIdAsc(portfolioIds)).thenReturn(results);
        when(stockAssetRepository.findByPortfolioIdInOrderByPortfolioIdAscIdAsc(portfolioIds))
                .thenReturn(List.of());
        when(resultAssetRatioRepository.findByIdResultIdInOrderByIdResultIdAscIdAssetTypeAsc(resultIds))
                .thenReturn(List.of());
        when(resultIntervalRepository.findByResultIdInOrderByResultIdAscStartDateAscIdAsc(resultIds))
                .thenReturn(List.of());

        ResultComparisonResponse response = resultService.comparison(1L, USER_ID);

        assertThat(response.comparisons()).hasSize(count);
        assertThat(response.comparisons())
                .extracting(ResultComparisonResponse.Comparison::comparisonType)
                .containsExactlyElementsOf(children.stream()
                        .map(Portfolio::getComparisonType)
                        .sorted((left, right) -> Integer.compare(comparisonOrder(left), comparisonOrder(right)))
                        .map(type -> ResultComparisonResponse.Type.valueOf(type.name()))
                        .toList());
        verify(resultRepository).findByPortfolioIdInOrderByPortfolioIdAsc(portfolioIds);
        verify(stockAssetRepository).findByPortfolioIdInOrderByPortfolioIdAscIdAsc(portfolioIds);
    }

    static Stream<Arguments> comparisonCounts() {
        return Stream.of(Arguments.of(2), Arguments.of(3));
    }

    @Test
    void 비교_자식_중_Result가_하나라도_없으면_404다() {
        Portfolio original = portfolio(1L);
        Portfolio first = comparisonPortfolio(2L, 1L, ComparisonType.MAX_RETURN);
        Portfolio second = comparisonPortfolio(3L, 1L, ComparisonType.MIN_MDD);
        when(portfolioAccessService.getOwnedPortfolio(1L, USER_ID)).thenReturn(original);
        when(portfolioRepository.findByParentPortfolioIdAndUserIdAndComparisonTypeInOrderByIdAsc(
                1L, USER_ID, ComparisonType.systemGeneratedOrder()))
                .thenReturn(List.of(first, second));
        when(resultRepository.findByPortfolioIdInOrderByPortfolioIdAsc(List.of(2L, 3L)))
                .thenReturn(List.of(result(12L, 2L, 11_000_000L)));

        assertThatThrownBy(() -> resultService.comparison(1L, USER_ID))
                .isInstanceOf(BusinessException.class)
                .satisfies(error -> assertThat(((BusinessException) error).getErrorCode())
                        .isEqualTo(ResultErrorCode.RESULT_NOT_FOUND));

        verify(stockAssetRepository, never()).findByPortfolioIdInOrderByPortfolioIdAscIdAsc(List.of(2L, 3L));
    }

    @Test
    void 그래프는_날짜_오름차순으로_정렬해_반환한다() {
        Portfolio portfolio = portfolio(1L);
        Result result = result(11L, 1L, 13_200_000L);
        when(portfolioAccessService.getOwnedPortfolio(1L, USER_ID)).thenReturn(portfolio);
        when(resultRepository.findByPortfolioId(1L)).thenReturn(Optional.of(result));
        when(resultDailyValueRepository.findByIdResultIdOrderByIdValuationDateAsc(11L))
                .thenReturn(List.of(
                        new ResultDailyValue(11L, LocalDate.of(2024, 12, 30), 13_200_000L),
                        new ResultDailyValue(11L, LocalDate.of(2020, 1, 2), 10_000_000L)));

        var response = resultService.graph(1L, USER_ID);

        assertThat(response.currency()).isEqualTo("KRW");
        assertThat(response.points()).extracting(ResultGraphResponse.Point::date)
                .containsExactly(LocalDate.of(2020, 1, 2), LocalDate.of(2024, 12, 30));
        verify(comparisonGraphService, never()).recalculate(portfolio, result, USER_ID);
    }

    @Test
    void 일별_값이_없는_비교_Portfolio는_그래프를_재계산한다() {
        Portfolio comparison = comparisonPortfolio(2L, 1L, ComparisonType.MAX_RETURN);
        Result result = result(12L, 2L, 14_000_000L);
        ResultGraphResponse recalculated = new ResultGraphResponse(
                2L,
                12L,
                "KRW",
                LocalDate.of(2020, 1, 2),
                LocalDate.of(2024, 12, 30),
                List.of(
                        new ResultGraphResponse.Point(LocalDate.of(2020, 1, 2), 10_000_000L),
                        new ResultGraphResponse.Point(LocalDate.of(2024, 12, 30), 14_000_000L)));
        when(portfolioAccessService.getOwnedPortfolio(2L, USER_ID)).thenReturn(comparison);
        when(resultRepository.findByPortfolioId(2L)).thenReturn(Optional.of(result));
        when(resultDailyValueRepository.findByIdResultIdOrderByIdValuationDateAsc(12L))
                .thenReturn(List.of());
        when(comparisonGraphService.recalculate(comparison, result, USER_ID)).thenReturn(recalculated);

        ResultGraphResponse response = resultService.graph(2L, USER_ID);

        assertThat(response).isSameAs(recalculated);
        verify(comparisonGraphService).recalculate(comparison, result, USER_ID);
    }

    @ParameterizedTest
    @MethodSource("invalidGraphs")
    void 그래프가_비거나_경계_날짜와_최종금액이_다르면_500이다(List<ResultDailyValue> values) {
        Portfolio portfolio = portfolio(1L);
        Result result = result(11L, 1L, 13_200_000L);
        when(portfolioAccessService.getOwnedPortfolio(1L, USER_ID)).thenReturn(portfolio);
        when(resultRepository.findByPortfolioId(1L)).thenReturn(Optional.of(result));
        when(resultDailyValueRepository.findByIdResultIdOrderByIdValuationDateAsc(11L)).thenReturn(values);

        assertThatThrownBy(() -> resultService.graph(1L, USER_ID))
                .isInstanceOf(BusinessException.class)
                .satisfies(error -> assertThat(((BusinessException) error).getErrorCode())
                        .isEqualTo(ResultErrorCode.RESULT_GRAPH_DATA_UNAVAILABLE));
    }

    static Stream<Arguments> invalidGraphs() {
        return Stream.of(
                Arguments.of(List.of()),
                Arguments.of(List.of(
                        new ResultDailyValue(11L, LocalDate.of(2020, 1, 3), 10_000_000L),
                        new ResultDailyValue(11L, LocalDate.of(2024, 12, 30), 13_200_000L))),
                Arguments.of(List.of(
                        new ResultDailyValue(11L, LocalDate.of(2020, 1, 2), 10_000_000L),
                        new ResultDailyValue(11L, LocalDate.of(2024, 12, 27), 13_200_000L))),
                Arguments.of(List.of(
                        new ResultDailyValue(11L, LocalDate.of(2020, 1, 2), 10_000_000L),
                        new ResultDailyValue(11L, LocalDate.of(2024, 12, 30), 13_199_999L))));
    }

    @Test
    void 일부_일별_값만_있는_비교_Portfolio는_재계산하지_않고_500이다() {
        Portfolio comparison = comparisonPortfolio(2L, 1L, ComparisonType.MAX_RETURN);
        Result result = result(12L, 2L, 14_000_000L);
        when(portfolioAccessService.getOwnedPortfolio(2L, USER_ID)).thenReturn(comparison);
        when(resultRepository.findByPortfolioId(2L)).thenReturn(Optional.of(result));
        when(resultDailyValueRepository.findByIdResultIdOrderByIdValuationDateAsc(12L))
                .thenReturn(List.of(
                        new ResultDailyValue(12L, LocalDate.of(2020, 1, 2), 10_000_000L)));

        assertThatThrownBy(() -> resultService.graph(2L, USER_ID))
                .isInstanceOf(BusinessException.class)
                .satisfies(error -> assertThat(((BusinessException) error).getErrorCode())
                        .isEqualTo(ResultErrorCode.RESULT_GRAPH_DATA_UNAVAILABLE));

        verify(comparisonGraphService, never()).recalculate(comparison, result, USER_ID);
    }

    @Test
    void 저장은_제목을_trim하지_않고_기존_Portfolio와_고정_시각을_갱신한다() {
        Portfolio portfolio = portfolio(1L);
        when(portfolioAccessService.getOwnedPortfolio(1L, USER_ID)).thenReturn(portfolio);
        SavePortfolioRequest request = new SavePortfolioRequest(1L, "  안정형 전략  ");
        when(portfolioRepository.saveToArchiveIfUnsaved(
                1L, USER_ID, request.title(), SAVED_AT)).thenReturn(1);

        var response = resultService.save(request, USER_ID);

        assertThat(response.portfolioId()).isEqualTo(1L);
        assertThat(response.title()).isEqualTo("  안정형 전략  ");
        assertThat(response.isSaved()).isTrue();
        assertThat(response.savedAt()).isEqualTo(SAVED_AT.atOffset(ZoneOffset.UTC));
        verify(portfolioRepository).saveToArchiveIfUnsaved(
                1L, USER_ID, request.title(), SAVED_AT);
    }

    @Test
    void 이미_저장된_Portfolio는_409다() {
        Portfolio portfolio = portfolio(1L);
        portfolio.saveToArchive("기존", Instant.parse("2026-09-09T00:00:00Z"));
        when(portfolioAccessService.getOwnedPortfolio(1L, USER_ID)).thenReturn(portfolio);
        when(portfolioRepository.saveToArchiveIfUnsaved(
                1L, USER_ID, "새 제목", SAVED_AT)).thenReturn(0);

        assertThatThrownBy(() -> resultService.save(new SavePortfolioRequest(1L, "새 제목"), USER_ID))
                .isInstanceOf(BusinessException.class)
                .satisfies(error -> assertThat(((BusinessException) error).getErrorCode())
                        .isEqualTo(PortfolioErrorCode.PORTFOLIO_ALREADY_SAVED));
        verify(portfolioRepository).saveToArchiveIfUnsaved(
                1L, USER_ID, "새 제목", SAVED_AT);
    }

    @Test
    void 비교용_자식_Portfolio는_저장하지_않는다() {
        Portfolio child = comparisonPortfolio(2L, 1L, ComparisonType.MAX_RETURN);
        when(portfolioAccessService.getOwnedPortfolio(2L, USER_ID)).thenReturn(child);

        assertThatThrownBy(() -> resultService.save(new SavePortfolioRequest(2L, "비교"), USER_ID))
                .isInstanceOf(BusinessException.class)
                .satisfies(error -> assertThat(((BusinessException) error).getErrorCode())
                        .isEqualTo(PortfolioErrorCode.COMPARISON_PORTFOLIO_NOT_SAVABLE));
    }

    private static Portfolio portfolio(Long id) {
        Portfolio portfolio = new Portfolio(
                USER_ID, 10_000_000L, 3_000_000L, 2_000_000L, 1_000_000L,
                LocalDate.of(2020, 1, 1), LocalDate.of(2025, 1, 1));
        ReflectionTestUtils.setField(portfolio, "id", id);
        return portfolio;
    }

    private static Portfolio comparisonPortfolio(Long id, Long parentId, ComparisonType type) {
        Portfolio portfolio = Portfolio.comparison(
                USER_ID, 10_000_000L, 3_000_000L, 2_000_000L, 1_000_000L,
                LocalDate.of(2020, 1, 1), LocalDate.of(2025, 1, 1), parentId, type);
        ReflectionTestUtils.setField(portfolio, "id", id);
        return portfolio;
    }

    private static Result result(Long id, Long portfolioId, Long finalValue) {
        Result result = new Result(
                portfolioId,
                LocalDate.of(2020, 1, 2),
                LocalDate.of(2024, 12, 30),
                finalValue,
                new BigDecimal("0.32000000"),
                new BigDecimal("-0.18610000"),
                10,
                "financial-v1",
                "policy-v1",
                "issue-v1");
        ReflectionTestUtils.setField(result, "id", id);
        return result;
    }

    private static int comparisonOrder(ComparisonType type) {
        return switch (type) {
            case SAME_RISK_MAX_RETURN -> 0;
            case SAME_RETURN_MIN_RISK -> 1;
            case NEAREST_BETTER -> 2;
            case REBALANCING_TOGGLE -> 3;
            case MAX_RETURN -> 4;
            case MIN_MDD -> 5;
            case MDD_DEFENSE -> 6;
            case SAVED -> 7;
        };
    }
}
