package com.classet.interpretation.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.classet.global.exception.BusinessException;
import com.classet.global.exception.CommonErrorCode;
import com.classet.interpretation.catalog.ConceptCatalogStore;
import com.classet.interpretation.dto.ResultInterpretationResponse;
import com.classet.learning.content.store.LearningChapterContentStore;
import com.classet.rehearsal.entity.ComparisonType;
import com.classet.rehearsal.entity.Portfolio;
import com.classet.rehearsal.exception.PortfolioErrorCode;
import com.classet.rehearsal.service.PortfolioAccessService;
import com.classet.result.dto.ResultIntervalResponse;
import com.classet.result.entity.AssetType;
import com.classet.result.entity.IntervalType;
import com.classet.result.entity.Result;
import com.classet.result.entity.ResultAssetRatio;
import com.classet.result.entity.ResultInterval;
import com.classet.result.entity.ResultIntervalAsset;
import com.classet.result.entity.ResultIntervalType;
import com.classet.result.exception.ResultErrorCode;
import com.classet.result.repository.ResultAssetRatioRepository;
import com.classet.result.repository.ResultIntervalAssetRepository;
import com.classet.result.repository.ResultIntervalRepository;
import com.classet.result.repository.ResultIntervalTypeRepository;
import com.classet.result.repository.ResultRepository;
import com.classet.result.service.ResultResponseAssembler;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.io.ClassPathResource;
import org.springframework.test.util.ReflectionTestUtils;

@ExtendWith(MockitoExtension.class)
class InterpretationServiceTest {

    private static final Long USER = 7L;
    private static final LocalDate START = LocalDate.of(2023, 12, 1);
    private static final LocalDate END = LocalDate.of(2024, 12, 30);
    private static ConceptCatalogStore catalogStore;

    @Mock PortfolioAccessService portfolioAccessService;
    @Mock ResultRepository resultRepository;
    @Mock ResultAssetRatioRepository resultAssetRatioRepository;
    @Mock ResultIntervalRepository resultIntervalRepository;
    @Mock ResultIntervalTypeRepository resultIntervalTypeRepository;
    @Mock ResultIntervalAssetRepository resultIntervalAssetRepository;

    @BeforeAll
    static void loadCatalog() {
        catalogStore = new ConceptCatalogStore(
                new ClassPathResource("data/interpretation/concept-catalog.json"),
                new LearningChapterContentStore(new ObjectMapper(),
                        new ClassPathResource("data/learning/chapter1-content.json")));
    }

    @Test
    void rejectsMissingOrNonPositivePortfolioIdBeforeAnyLookup() {
        InterpretationService service = service(false, "");

        assertThatThrownBy(() -> service.interpret(null, USER)).satisfies(error -> assertErrorCode(error, CommonErrorCode.INVALID_REQUEST));
        assertThatThrownBy(() -> service.interpret(0L, USER)).satisfies(error -> assertErrorCode(error, CommonErrorCode.INVALID_REQUEST));
        verifyNoInteractions(portfolioAccessService, resultRepository);
    }

    @Test
    void rejectsComparisonChildPortfolio() {
        Portfolio child = Portfolio.comparison(USER, 10_000_000L, 3_000_000L, 0L, 1_000_000L,
                START, END, 1L, ComparisonType.MIN_MDD);
        when(portfolioAccessService.getOwnedPortfolio(2L, USER)).thenReturn(child);

        assertThatThrownBy(() -> service(false, "").interpret(2L, USER))
                .satisfies(error -> assertErrorCode(error, CommonErrorCode.INVALID_REQUEST));
        verifyNoInteractions(resultRepository);
    }

    @Test
    void propagatesOwnershipFailure() {
        when(portfolioAccessService.getOwnedPortfolio(1L, USER))
                .thenThrow(new BusinessException(PortfolioErrorCode.PORTFOLIO_ACCESS_DENIED));

        assertThatThrownBy(() -> service(false, "").interpret(1L, USER))
                .satisfies(error -> assertErrorCode(error, PortfolioErrorCode.PORTFOLIO_ACCESS_DENIED));
    }

    @Test
    void missingResultIsNotFound() {
        when(portfolioAccessService.getOwnedPortfolio(1L, USER)).thenReturn(original());
        when(resultRepository.findByPortfolioId(1L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service(false, "").interpret(1L, USER))
                .satisfies(error -> assertErrorCode(error, ResultErrorCode.RESULT_NOT_FOUND));
    }

    @Test
    void interpretsOverviewAndIntervalsFromStoredRows() {
        stubStoredResult();

        ResultInterpretationResponse response = service(false, "").interpret(1L, USER);

        assertThat(response.portfolioId()).isEqualTo(1L);
        assertThat(response.resultId()).isEqualTo(11L);
        assertThat(response.ruleVersion()).isEqualTo("interp-rules.v1");
        assertThat(response.catalogVersion()).isEqualTo("concept-catalog.v1");
        assertThat(response.versions().financialDataVersion()).isEqualTo("krx-test.v1");
        assertThat(response.versions().issueDataVersion()).isNull();

        ResultInterpretationResponse.Scope overview = response.overview();
        assertThat(overview.scopeId()).isEqualTo("P");
        assertThat(overview.intervalId()).isNull();
        assertThat(overview.types()).isEmpty();
        assertThat(overview.startDate()).isEqualTo(START);
        assertThat(overview.keyFactId()).isEqualTo("P.RETURN");
        assertThat(overview.facts()).extracting(ResultInterpretationResponse.Fact::id)
                .contains("P.RETURN", "P.MDD", "P.ASSET.STOCK.CONTRIB", "P.TOP_NEG");
        assertThat(overview.limits()).hasSize(2);

        assertThat(response.intervals()).singleElement().satisfies(interval -> {
            assertThat(interval.scopeId()).isEqualTo("I1");
            assertThat(interval.intervalId()).isEqualTo(21L);
            assertThat(interval.types()).containsExactly(ResultIntervalResponse.Type.MDD);
            assertThat(interval.explanations().getFirst().conceptId()).isEqualTo("C.MDD_DEFINITION");
            assertThat(interval.facts()).extracting(ResultInterpretationResponse.Fact::id)
                    .contains("I1.RETURN", "I1.TOP_NEG", "I1.ASSET.BOND.RETURN")
                    .noneMatch(id -> id.contains("GOLD"));
            assertThat(interval.question().id()).isEqualTo("Q.EXPECTATION");
        });
        assertThat(response.concepts()).hasSize(14);
        assertThat(response.misconceptions()).hasSize(8);
        assertThat(response.eventConceptLinks()).containsKey("*");
        assertThat(response.capabilities().tutorAvailable()).isFalse();
    }

    @Test
    void tutorIsAvailableOnlyWhenEnabledAndKeyed() {
        stubStoredResult();

        assertThat(service(true, "gms-key").interpret(1L, USER).capabilities().tutorAvailable()).isTrue();
        assertThat(service(true, " ").interpret(1L, USER).capabilities().tutorAvailable()).isFalse();
        assertThat(service(false, "gms-key").interpret(1L, USER).capabilities().tutorAvailable()).isFalse();
    }

    private InterpretationService service(boolean llmEnabled, String gmsApiKey) {
        return new InterpretationService(portfolioAccessService, resultRepository, resultAssetRatioRepository,
                resultIntervalRepository, resultIntervalTypeRepository, resultIntervalAssetRepository,
                new ResultResponseAssembler(), catalogStore, llmEnabled, gmsApiKey);
    }

    /** 원금 1천만 원: 주식 6백만, 채권 3백만, 현금 1백만. 누적 +10.8%, 최대 낙폭 -15%. 구간 1개(MDD, -10%). */
    private void stubStoredResult() {
        when(portfolioAccessService.getOwnedPortfolio(1L, USER)).thenReturn(original());
        Result result = new Result(1L, START, END, 11_080_000L, new BigDecimal("0.10800000"),
                new BigDecimal("-0.15000000"), 40, "krx-test.v1", "calc-policy-v1.1", null);
        ReflectionTestUtils.setField(result, "id", 11L);
        when(resultRepository.findByPortfolioId(1L)).thenReturn(Optional.of(result));
        when(resultAssetRatioRepository.findByIdResultId(11L)).thenReturn(List.of(
                new ResultAssetRatio(11L, AssetType.STOCK, new BigDecimal("0.64981949"), new BigDecimal("0.20000000"), 7_200_000L),
                new ResultAssetRatio(11L, AssetType.BOND, new BigDecimal("0.25722022"), new BigDecimal("-0.05000000"), 2_850_000L),
                new ResultAssetRatio(11L, AssetType.GOLD, BigDecimal.ZERO, null, 0L),
                new ResultAssetRatio(11L, AssetType.CASH, new BigDecimal("0.09296029"), new BigDecimal("0.03000000"), 1_030_000L)));

        ResultInterval interval = new ResultInterval(11L, LocalDate.of(2024, 3, 4), LocalDate.of(2024, 4, 19),
                new BigDecimal("-0.10000000"));
        ReflectionTestUtils.setField(interval, "id", 21L);
        when(resultIntervalRepository.findByResultIdOrderByStartDateAscIdAsc(11L)).thenReturn(List.of(interval));
        when(resultIntervalTypeRepository.findByIdIntervalIdInOrderByIdIntervalIdAscIdTypeAsc(List.of(21L)))
                .thenReturn(List.of(new ResultIntervalType(21L, IntervalType.MDD)));
        when(resultIntervalAssetRepository.findByIdIntervalIdInOrderByIdIntervalIdAscIdAssetTypeAsc(List.of(21L)))
                .thenReturn(List.of(
                        new ResultIntervalAsset(21L, AssetType.STOCK, new BigDecimal("0.60"), new BigDecimal("-0.15"), new BigDecimal("-0.090")),
                        new ResultIntervalAsset(21L, AssetType.BOND, new BigDecimal("0.30"), new BigDecimal("-0.04"), new BigDecimal("-0.012")),
                        new ResultIntervalAsset(21L, AssetType.GOLD, BigDecimal.ZERO, null, BigDecimal.ZERO),
                        new ResultIntervalAsset(21L, AssetType.CASH, new BigDecimal("0.10"), new BigDecimal("0.02"), new BigDecimal("0.002"))));
    }

    private static Portfolio original() {
        return new Portfolio(USER, 10_000_000L, 3_000_000L, 0L, 1_000_000L, START, END);
    }

    private static void assertErrorCode(Throwable error, Object expected) {
        assertThat(error).isInstanceOf(BusinessException.class);
        assertThat(((BusinessException) error).getErrorCode()).isEqualTo(expected);
    }
}
