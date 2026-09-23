package com.classet.rehearsal.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.classet.engine.api.EngineConfig;
import com.classet.engine.spi.TradingCalendar;
import com.classet.global.exception.BusinessException;
import com.classet.marketdata.entity.AssetMasterType;
import com.classet.marketdata.model.AvailableAsset;
import com.classet.marketdata.repository.AssetAvailabilityRepository;
import com.classet.rehearsal.dto.AssetQueryRequest;
import com.classet.rehearsal.dto.AssetResponse;
import com.classet.rehearsal.exception.RehearsalErrorCode;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** 요청 기간 보정·지원 범위·전체 기간 조회 연결을 검증한다. */
class AssetQueryServiceTest {

    private static final EngineConfig CONFIG = EngineConfig.defaults()
            .withSupport(LocalDate.of(2015, 3, 1), LocalDate.of(2026, 7, 31));
    private static final LocalDate REQUESTED_START = LocalDate.of(2018, 1, 1);
    private static final LocalDate REQUESTED_END = LocalDate.of(2018, 12, 30);
    private static final LocalDate ACTUAL_START = LocalDate.of(2018, 1, 2);
    private static final LocalDate ACTUAL_END = LocalDate.of(2018, 12, 28);

    private AssetAvailabilityRepository repository;
    private TradingCalendar calendar;
    private AssetQueryService service;

    @BeforeEach
    void setUp() {
        repository = mock(AssetAvailabilityRepository.class);
        calendar = mock(TradingCalendar.class);
        service = new AssetQueryService(repository, CONFIG, calendar);
    }

    @Test
    void 시작과_종료를_거래일로_보정해_전체_기간_ETF를_조회한다() {
        when(calendar.nextTradingDayOnOrAfter(REQUESTED_START)).thenReturn(ACTUAL_START);
        when(calendar.prevTradingDayOnOrBefore(REQUESTED_END)).thenReturn(ACTUAL_END);
        when(repository.findAvailableAcrossPeriod(
                AssetMasterType.ETF, ACTUAL_START, ACTUAL_END, CONFIG.ffillLimitDays()))
                .thenReturn(List.of(
                        new AvailableAsset("069500", "KODEX 200", "국내 시장지수", null),
                        new AvailableAsset("102110", "TIGER 200", "국내 시장지수", null)));

        List<AssetResponse> result = service.findSelectable(query(
                AssetQueryRequest.Type.ETF, REQUESTED_START, REQUESTED_END));

        assertThat(result).containsExactly(
                new AssetResponse("069500", "KODEX 200", "국내 시장지수", null),
                new AssetResponse("102110", "TIGER 200", "국내 시장지수", null));
        verify(repository).findAvailableAcrossPeriod(
                AssetMasterType.ETF, ACTUAL_START, ACTUAL_END, CONFIG.ffillLimitDays());
    }

    @Test
    void STOCK_유형은_단일종목만_조회한다() {
        givenTradingPeriod();
        when(repository.findAvailableAcrossPeriod(
                AssetMasterType.STOCK, ACTUAL_START, ACTUAL_END, CONFIG.ffillLimitDays()))
                .thenReturn(List.of());

        assertThat(service.findSelectable(query(
                AssetQueryRequest.Type.STOCK, REQUESTED_START, REQUESTED_END))).isEmpty();

        verify(repository).findAvailableAcrossPeriod(
                AssetMasterType.STOCK, ACTUAL_START, ACTUAL_END, CONFIG.ffillLimitDays());
    }

    @Test
    void 요청_시작일이_종료일보다_늦으면_조회하지_않는다() {
        assertError(
                query(AssetQueryRequest.Type.ETF, REQUESTED_END, REQUESTED_START),
                RehearsalErrorCode.INVALID_DATE_RANGE);

        verify(calendar, never()).nextTradingDayOnOrAfter(any());
        verify(calendar, never()).prevTradingDayOnOrBefore(any());
        verify(repository, never()).findAvailableAcrossPeriod(any(), any(), any(), anyInt());
    }

    @Test
    void 지원_기간_경계는_포함한다() {
        LocalDate actualStart = LocalDate.of(2015, 3, 2);
        when(calendar.nextTradingDayOnOrAfter(CONFIG.supportStart())).thenReturn(actualStart);
        when(calendar.prevTradingDayOnOrBefore(CONFIG.supportEnd())).thenReturn(CONFIG.supportEnd());
        when(repository.findAvailableAcrossPeriod(
                AssetMasterType.ETF, actualStart, CONFIG.supportEnd(), CONFIG.ffillLimitDays()))
                .thenReturn(List.of());

        assertThat(service.findSelectable(query(
                AssetQueryRequest.Type.ETF, CONFIG.supportStart(), CONFIG.supportEnd()))).isEmpty();
    }

    @Test
    void 시작일이_지원_기간_밖이면_조회하지_않는다() {
        for (AssetQueryRequest request : List.of(
                query(AssetQueryRequest.Type.ETF, CONFIG.supportStart().minusDays(1), CONFIG.supportStart()),
                query(AssetQueryRequest.Type.ETF, CONFIG.supportEnd().plusDays(1), CONFIG.supportEnd().plusDays(1)))) {
            assertError(request, RehearsalErrorCode.START_DATE_OUT_OF_SUPPORT);
        }

        verify(calendar, never()).nextTradingDayOnOrAfter(any());
        verify(repository, never()).findAvailableAcrossPeriod(any(), any(), any(), anyInt());
    }

    @Test
    void 종료일이_지원_기간_밖이면_조회하지_않는다() {
        assertError(
                query(AssetQueryRequest.Type.ETF, CONFIG.supportEnd(), CONFIG.supportEnd().plusDays(1)),
                RehearsalErrorCode.END_DATE_OUT_OF_SUPPORT);

        verify(calendar, never()).nextTradingDayOnOrAfter(any());
        verify(repository, never()).findAvailableAcrossPeriod(any(), any(), any(), anyInt());
    }

    @Test
    void 이후_거래일이_없는_시작일은_거절한다() {
        when(calendar.nextTradingDayOnOrAfter(REQUESTED_START)).thenReturn(null);

        assertError(
                query(AssetQueryRequest.Type.ETF, REQUESTED_START, REQUESTED_END),
                RehearsalErrorCode.NO_TRADING_DAY_AT_START);

        verify(calendar, never()).prevTradingDayOnOrBefore(any());
        verify(repository, never()).findAvailableAcrossPeriod(any(), any(), any(), anyInt());
    }

    @Test
    void 이후_첫_거래일이_지원_종료일을_넘으면_거절한다() {
        when(calendar.nextTradingDayOnOrAfter(REQUESTED_START))
                .thenReturn(CONFIG.supportEnd().plusDays(1));

        assertError(
                query(AssetQueryRequest.Type.ETF, REQUESTED_START, REQUESTED_END),
                RehearsalErrorCode.NO_TRADING_DAY_AT_START);

        verify(calendar, never()).prevTradingDayOnOrBefore(any());
        verify(repository, never()).findAvailableAcrossPeriod(any(), any(), any(), anyInt());
    }

    @Test
    void 이전_거래일이_없는_종료일은_거절한다() {
        when(calendar.nextTradingDayOnOrAfter(REQUESTED_START)).thenReturn(ACTUAL_START);
        when(calendar.prevTradingDayOnOrBefore(REQUESTED_END)).thenReturn(null);

        assertError(
                query(AssetQueryRequest.Type.ETF, REQUESTED_START, REQUESTED_END),
                RehearsalErrorCode.NO_TRADING_DAY_AT_END);

        verify(repository, never()).findAvailableAcrossPeriod(any(), any(), any(), anyInt());
    }

    @Test
    void 이전_마지막_거래일이_지원_시작일보다_앞이면_거절한다() {
        when(calendar.nextTradingDayOnOrAfter(REQUESTED_START)).thenReturn(ACTUAL_START);
        when(calendar.prevTradingDayOnOrBefore(REQUESTED_END))
                .thenReturn(CONFIG.supportStart().minusDays(1));

        assertError(
                query(AssetQueryRequest.Type.ETF, REQUESTED_START, REQUESTED_END),
                RehearsalErrorCode.NO_TRADING_DAY_AT_END);

        verify(repository, never()).findAvailableAcrossPeriod(any(), any(), any(), anyInt());
    }

    @Test
    void 같은_휴일의_보정_결과에_거래일이_없으면_기간_내_거래일_오류를_반환한다() {
        LocalDate holiday = LocalDate.of(2020, 2, 22);
        when(calendar.nextTradingDayOnOrAfter(holiday)).thenReturn(LocalDate.of(2020, 2, 24));
        when(calendar.prevTradingDayOnOrBefore(holiday)).thenReturn(LocalDate.of(2020, 2, 21));

        assertError(
                query(AssetQueryRequest.Type.ETF, holiday, holiday),
                RehearsalErrorCode.NO_TRADING_DAY_IN_RANGE);

        verify(repository, never()).findAvailableAcrossPeriod(any(), any(), any(), anyInt());
    }

    private void givenTradingPeriod() {
        when(calendar.nextTradingDayOnOrAfter(REQUESTED_START)).thenReturn(ACTUAL_START);
        when(calendar.prevTradingDayOnOrBefore(REQUESTED_END)).thenReturn(ACTUAL_END);
    }

    private void assertError(AssetQueryRequest request, RehearsalErrorCode expected) {
        assertThatThrownBy(() -> service.findSelectable(request))
                .isInstanceOf(BusinessException.class)
                .extracting(exception -> ((BusinessException) exception).getErrorCode())
                .isEqualTo(expected);
        assertThat(expected.code()).isEqualTo("INVALID_REQUEST");
    }

    private static AssetQueryRequest query(
            AssetQueryRequest.Type type,
            LocalDate startDate,
            LocalDate endDate
    ) {
        return new AssetQueryRequest(type, startDate, endDate);
    }
}
