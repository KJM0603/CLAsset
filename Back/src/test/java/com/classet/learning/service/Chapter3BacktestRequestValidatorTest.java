package com.classet.learning.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.classet.global.exception.BusinessException;
import com.classet.learning.dto.Chapter3BacktestRequest;
import com.classet.learning.dto.Chapter3InvestedAssetRequest;
import com.classet.learning.exception.Chapter3BacktestErrorCode;
import com.classet.learning.scenario.model.Chapter3Scenario.AllocationRules;
import jakarta.validation.Validation;
import jakarta.validation.ValidatorFactory;
import java.util.List;
import java.util.stream.IntStream;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

class Chapter3BacktestRequestValidatorTest {

    private static final AllocationRules RULES =
            new AllocationRules(10_000L, 10_000L, null, false, false, 10_000_000L);
    private static ValidatorFactory factory;
    private static Chapter3BacktestRequestValidator validator;

    @BeforeAll
    static void setUp() {
        factory = Validation.buildDefaultValidatorFactory();
        validator = new Chapter3BacktestRequestValidator(factory.getValidator());
    }

    @AfterAll
    static void tearDown() {
        factory.close();
    }

    @Test
    void exactRequiredTotalPasses() {
        assertThatCode(() -> validate(request(
                List.of(asset("069500", 2_000_000L)),
                List.of(asset("001200", 1_000_000L)),
                4_000_000L, 1_000_000L, 2_000_000L)))
                .doesNotThrowAnyException();
    }

    @Test
    void nullRequestIsInvalidRequest() {
        assertThatThrownBy(() -> validator.validateStructure(null))
                .isInstanceOfSatisfying(BusinessException.class,
                        error -> assertThat(error.getErrorCode())
                                .isEqualTo(Chapter3BacktestErrorCode.INVALID_REQUEST));
    }

    @Test
    void errorCodesMatchV11Contract() {
        assertThat(Chapter3BacktestErrorCode.values())
                .extracting(Chapter3BacktestErrorCode::code)
                .containsExactly(
                        "INVALID_REQUEST",
                        "AMOUNT_SUM_MISMATCH",
                        "AMOUNT_UNIT_VIOLATION",
                        "DUPLICATE_ASSET_CODE",
                        "INVALID_ASSET_TYPE",
                        "ASSET_NOT_AVAILABLE_AT_START_DATE",
                        "ASSET_DATA_NOT_AVAILABLE");
    }

    @Test
    void insufficientAndExcessTotalsAreAmountSumMismatch() {
        assertError(request(List.of(), List.of(), 0L, 0L, 9_990_000L),
                Chapter3BacktestErrorCode.AMOUNT_SUM_MISMATCH);
        assertError(request(List.of(), List.of(), 0L, 0L, 10_010_000L),
                Chapter3BacktestErrorCode.AMOUNT_SUM_MISMATCH);
    }

    @Test
    void totalOverflowIsInvalidRequest() {
        long largestUnitMultiple = Long.MAX_VALUE - Math.floorMod(Long.MAX_VALUE, 10_000L);
        Chapter3BacktestRequest request = request(
                List.of(
                        asset("000001", largestUnitMultiple),
                        asset("000002", largestUnitMultiple)),
                List.of(), 0L, 0L, 0L);

        assertError(request, Chapter3BacktestErrorCode.INVALID_REQUEST);
    }

    @Test
    void zeroBelowMinimumAndNonUnitSecurityAmountsAreRejected() {
        assertError(request(List.of(asset("069500", -5_000L)), List.of(), 10_005_000L, 0L, 0L),
                Chapter3BacktestErrorCode.AMOUNT_UNIT_VIOLATION);
        assertError(request(List.of(asset("069500", -10_000L)), List.of(), 10_010_000L, 0L, 0L),
                Chapter3BacktestErrorCode.AMOUNT_UNIT_VIOLATION);
        assertError(request(List.of(asset("069500", 0L)), List.of(), 10_000_000L, 0L, 0L),
                Chapter3BacktestErrorCode.AMOUNT_UNIT_VIOLATION);
        assertError(request(List.of(asset("069500", 9_999L)), List.of(), 9_990_001L, 0L, 0L),
                Chapter3BacktestErrorCode.AMOUNT_UNIT_VIOLATION);
        assertError(request(List.of(asset("069500", 15_000L)), List.of(), 9_985_000L, 0L, 0L),
                Chapter3BacktestErrorCode.AMOUNT_UNIT_VIOLATION);
    }

    @Test
    void fixedAssetAmountsMustUseUnitButMayBeZero() {
        assertError(request(List.of(), List.of(), -10_000L, 0L, 10_010_000L),
                Chapter3BacktestErrorCode.INVALID_REQUEST);
        assertError(request(List.of(), List.of(), 1L, 0L, 9_999_999L),
                Chapter3BacktestErrorCode.AMOUNT_UNIT_VIOLATION);
        assertError(request(List.of(), List.of(), 0L, 1L, 9_999_999L),
                Chapter3BacktestErrorCode.AMOUNT_UNIT_VIOLATION);
        assertError(request(List.of(), List.of(), 0L, 0L, 9_999_999L),
                Chapter3BacktestErrorCode.AMOUNT_UNIT_VIOLATION);

        assertThatCode(() -> validate(request(List.of(), List.of(), 0L, 0L, 10_000_000L)))
                .doesNotThrowAnyException();
    }

    @Test
    void duplicateCodesWithinAndAcrossArraysAreRejected() {
        assertError(request(
                        List.of(asset("069500", 10_000L), asset("069500", 10_000L)),
                        List.of(), 0L, 0L, 9_980_000L),
                Chapter3BacktestErrorCode.DUPLICATE_ASSET_CODE);
        assertError(request(
                        List.of(),
                        List.of(asset("005930", 10_000L), asset("005930", 10_000L)),
                        0L, 0L, 9_980_000L),
                Chapter3BacktestErrorCode.DUPLICATE_ASSET_CODE);
        assertError(request(
                        List.of(asset("069500", 10_000L)),
                        List.of(asset("069500", 10_000L)),
                        0L, 0L, 9_980_000L),
                Chapter3BacktestErrorCode.DUPLICATE_ASSET_CODE);
    }

    @Test
    void selectionCountIsUnlimited() {
        List<Chapter3InvestedAssetRequest> manyAssets = IntStream.range(0, 1_000)
                .mapToObj(index -> asset(String.format("%06d", index), 10_000L))
                .toList();

        assertThatCode(() -> validate(request(manyAssets, List.of(), 0L, 0L, 0L)))
                .doesNotThrowAnyException();
    }

    @Test
    void configuredMaximumSecurityCountIsEnforced() {
        AllocationRules limitedRules =
                new AllocationRules(10_000L, 10_000L, 2, false, false, 10_000_000L);
        Chapter3BacktestRequest request = request(
                List.of(asset("069500", 10_000L), asset("102110", 10_000L)),
                List.of(asset("005930", 10_000L)),
                0L, 0L, 9_970_000L);

        validator.validateStructure(request);
        assertThatThrownBy(() -> validator.validateAllocation(request, limitedRules))
                .isInstanceOfSatisfying(BusinessException.class,
                        error -> assertThat(error.getErrorCode())
                                .isEqualTo(Chapter3BacktestErrorCode.INVALID_REQUEST));
    }

    @Test
    void configuredMaximumSecurityCountAllowsBoundary() {
        AllocationRules limitedRules =
                new AllocationRules(10_000L, 10_000L, 2, false, false, 10_000_000L);
        Chapter3BacktestRequest request = request(
                List.of(asset("069500", 10_000L)),
                List.of(asset("005930", 10_000L)),
                0L, 0L, 9_980_000L);

        validator.validateStructure(request);
        assertThatCode(() -> validator.validateAllocation(request, limitedRules))
                .doesNotThrowAnyException();
    }

    @Test
    void zeroStockAllocationWithEmptyArraysIsAllowed() {
        assertThatCode(() -> validate(request(List.of(), List.of(), 6_000_000L, 1_000_000L, 3_000_000L)))
                .doesNotThrowAnyException();
    }

    private static void validate(Chapter3BacktestRequest request) {
        validator.validateStructure(request);
        validator.validateAllocation(request, RULES);
    }

    private static void assertError(
            Chapter3BacktestRequest request,
            Chapter3BacktestErrorCode expected
    ) {
        assertThatThrownBy(() -> validate(request))
                .isInstanceOfSatisfying(BusinessException.class,
                        error -> assertThat(error.getErrorCode()).isEqualTo(expected));
    }

    private static Chapter3InvestedAssetRequest asset(String code, long amount) {
        return new Chapter3InvestedAssetRequest(code, amount);
    }

    private static Chapter3BacktestRequest request(
            List<Chapter3InvestedAssetRequest> etf,
            List<Chapter3InvestedAssetRequest> stocks,
            long bond,
            long gold,
            long cash
    ) {
        return new Chapter3BacktestRequest(etf, stocks, bond, gold, cash);
    }
}
