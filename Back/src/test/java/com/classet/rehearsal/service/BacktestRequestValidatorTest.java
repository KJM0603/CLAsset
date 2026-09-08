package com.classet.rehearsal.service;

import com.classet.global.exception.BusinessException;
import com.classet.global.exception.CommonErrorCode;
import com.classet.rehearsal.dto.BacktestRequest;
import com.classet.rehearsal.dto.InvestedAssetRequest;
import com.classet.rehearsal.exception.RehearsalErrorCode;
import jakarta.validation.ConstraintViolationException;
import jakarta.validation.Validation;
import jakarta.validation.ValidatorFactory;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class BacktestRequestValidatorTest {

    private static final LocalDate START = LocalDate.of(2020, 1, 1);
    private static final LocalDate END = LocalDate.of(2025, 1, 1);
    private static ValidatorFactory factory;
    private static BacktestRequestValidator validator;

    @BeforeAll
    static void setUp() {
        factory = Validation.buildDefaultValidatorFactory();
        validator = new BacktestRequestValidator(factory.getValidator());
    }

    @AfterAll
    static void tearDown() {
        factory.close();
    }

    @Test
    void acceptsMultipleAssetsAndZeroAllocationsWithoutChangingCodes() {
        var etf = List.of(new InvestedAssetRequest("069500", 20L),
                new InvestedAssetRequest("long-code-without-fixed-length", 10L));
        var stocks = List.of(new InvestedAssetRequest("005930", 20L),
                new InvestedAssetRequest("000000", 0L));
        var request = new BacktestRequest(100L, START, END, etf, stocks, 20L, 10L, 20L);

        assertThatCode(() -> validator.validate(request)).doesNotThrowAnyException();
        assertThat(request.etf()).isEqualTo(etf);
    }

    @Test
    void acceptsAllCashIncludingTheLargestRepresentableTotal() {
        assertThatCode(() -> validator.validate(new BacktestRequest(
                Long.MAX_VALUE, START, END, List.of(), List.of(), 0L, 0L, Long.MAX_VALUE)))
                .doesNotThrowAnyException();
    }

    @Test
    void leavesMinimumDurationAndDuplicateCodePoliciesToLaterValidation() {
        var duplicates = List.of(new InvestedAssetRequest("069500", 1L),
                new InvestedAssetRequest("069500", 1L));
        assertThatCode(() -> validator.validate(new BacktestRequest(
                2L, START, START, duplicates, List.of(), 0L, 0L, 0L)))
                .doesNotThrowAnyException();
    }

    @Test
    void rejectsDatesInReverseOrder() {
        assertBusinessError(new BacktestRequest(
                1L, END, START, List.of(), List.of(), 0L, 0L, 1L),
                RehearsalErrorCode.INVALID_DATE_RANGE);
    }

    @Test
    void rejectsAmountSumMismatch() {
        assertBusinessError(new BacktestRequest(
                100L, START, END, List.of(new InvestedAssetRequest("069500", 99L)),
                List.of(), 0L, 0L, 0L), RehearsalErrorCode.AMOUNT_SUM_MISMATCH);
    }

    @Test
    void rejectsOverflowInBothFixedAndStockAllocations() {
        assertBusinessError(new BacktestRequest(
                Long.MAX_VALUE, START, END, List.of(), List.of(), Long.MAX_VALUE, 1L, 0L),
                RehearsalErrorCode.AMOUNT_SUM_OVERFLOW);
        assertBusinessError(new BacktestRequest(
                Long.MAX_VALUE, START, END, List.of(new InvestedAssetRequest("069500", 1L)),
                List.of(), 0L, 0L, Long.MAX_VALUE), RehearsalErrorCode.AMOUNT_SUM_OVERFLOW);
    }

    @Test
    void validatesStructureEvenWhenCalledWithoutAController() {
        assertThatThrownBy(() -> validator.validate(new BacktestRequest(
                1L, null, END, null, List.of(), 0L, 0L, 1L)))
                .isInstanceOf(ConstraintViolationException.class);
        assertThatThrownBy(() -> validator.validate(new BacktestRequest(
                1L, START, END, Arrays.asList((InvestedAssetRequest) null),
                List.of(), 0L, 0L, 1L)))
                .isInstanceOf(ConstraintViolationException.class);
        assertThatThrownBy(() -> validator.validate(new BacktestRequest(
                1L, START, END, List.of(), List.of(), -1L, 0L, 2L)))
                .isInstanceOf(ConstraintViolationException.class);
    }

    @Test
    void rejectsNullRequestAsInputError() {
        assertThatThrownBy(() -> validator.validate(null))
                .isInstanceOfSatisfying(BusinessException.class,
                        error -> assertThat(error.getErrorCode()).isEqualTo(CommonErrorCode.INVALID_REQUEST));
    }

    private void assertBusinessError(BacktestRequest request, RehearsalErrorCode expected) {
        assertThatThrownBy(() -> validator.validate(request))
                .isInstanceOfSatisfying(BusinessException.class,
                        error -> assertThat(error.getErrorCode()).isEqualTo(expected));
    }
}
