package com.classet.rehearsal.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.classet.engine.api.EngineConfig;
import com.classet.engine.spi.TradingCalendar;
import com.classet.global.exception.BusinessException;
import com.classet.marketdata.entity.AssetMaster;
import com.classet.marketdata.entity.AssetMasterType;
import com.classet.marketdata.repository.AssetMasterRepository;
import com.classet.rehearsal.dto.AssetQueryRequest;
import com.classet.rehearsal.dto.AssetResponse;
import com.classet.rehearsal.exception.RehearsalErrorCode;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** 지원 기간 판정과 응답 매핑. 실제 조회 조건은 {@code AssetQueryIntegrationTest}가 DB로 확인한다. */
class AssetQueryServiceTest {

    private static final EngineConfig CONFIG = EngineConfig.defaults()
            .withSupport(LocalDate.of(2015, 3, 1), LocalDate.of(2026, 7, 31));

    private AssetMasterRepository repository;
    private TradingCalendar calendar;
    private AssetQueryService service;

    @BeforeEach
    void setUp() {
        repository = mock(AssetMasterRepository.class);
        calendar = mock(TradingCalendar.class);
        service = new AssetQueryService(repository, CONFIG, calendar);
    }

    @Test
    void 지원_기간_안의_시작일은_유형을_변환해_조회하고_symbol을_code로_내려준다() {
        LocalDate startDate = LocalDate.of(2018, 1, 1);
        LocalDate actualStart = LocalDate.of(2018, 1, 2);
        // 목 생성(내부 스텁)을 when(...) 인자 안에서 하면 중첩 스텁이 되므로 먼저 만든다
        List<AssetMaster> rows = List.of(asset("069500", "KODEX 200"), asset("102110", "TIGER 200"));
        when(calendar.nextTradingDayOnOrAfter(startDate)).thenReturn(actualStart);
        when(repository.findSelectableAt(AssetMasterType.ETF, actualStart)).thenReturn(rows);

        List<AssetResponse> result = service.findSelectable(new AssetQueryRequest(AssetQueryRequest.Type.ETF, startDate));

        assertThat(result).containsExactly(
                new AssetResponse("069500", "KODEX 200"),
                new AssetResponse("102110", "TIGER 200"));
    }

    @Test
    void STOCK_유형은_단일종목만_조회한다() {
        LocalDate startDate = LocalDate.of(2020, 6, 1);
        when(calendar.nextTradingDayOnOrAfter(startDate)).thenReturn(startDate);
        when(repository.findSelectableAt(AssetMasterType.STOCK, startDate)).thenReturn(List.of());

        assertThat(service.findSelectable(new AssetQueryRequest(AssetQueryRequest.Type.STOCK, startDate))).isEmpty();
        verify(repository).findSelectableAt(AssetMasterType.STOCK, startDate);
    }

    @Test
    void 지원_기간_경계는_포함이고_밖이면_INVALID_REQUEST로_거절하며_조회하지_않는다() {
        when(repository.findSelectableAt(any(), any())).thenReturn(List.of());
        when(calendar.nextTradingDayOnOrAfter(CONFIG.supportStart()))
                .thenReturn(LocalDate.of(2015, 3, 2));
        when(calendar.nextTradingDayOnOrAfter(CONFIG.supportEnd())).thenReturn(CONFIG.supportEnd());

        service.findSelectable(new AssetQueryRequest(AssetQueryRequest.Type.ETF, CONFIG.supportStart()));
        service.findSelectable(new AssetQueryRequest(AssetQueryRequest.Type.ETF, CONFIG.supportEnd()));

        AssetMasterRepository untouched = mock(AssetMasterRepository.class);
        TradingCalendar untouchedCalendar = mock(TradingCalendar.class);
        AssetQueryService strict = new AssetQueryService(untouched, CONFIG, untouchedCalendar);
        for (LocalDate outside : List.of(CONFIG.supportStart().minusDays(1), CONFIG.supportEnd().plusDays(1))) {
            assertThatThrownBy(() -> strict.findSelectable(new AssetQueryRequest(AssetQueryRequest.Type.ETF, outside)))
                    .isInstanceOf(BusinessException.class)
                    .extracting(e -> ((BusinessException) e).getErrorCode())
                    .isEqualTo(RehearsalErrorCode.START_DATE_OUT_OF_SUPPORT);
        }
        verify(untouched, never()).findSelectableAt(any(), any());
        verify(untouchedCalendar, never()).nextTradingDayOnOrAfter(any());
        assertThat(RehearsalErrorCode.START_DATE_OUT_OF_SUPPORT.code()).isEqualTo("INVALID_REQUEST");
    }

    @Test
    void 지원_범위_안에도_이후_거래일이_없으면_INVALID_REQUEST다() {
        LocalDate startDate = LocalDate.of(2026, 7, 31);
        when(calendar.nextTradingDayOnOrAfter(startDate)).thenReturn(null);

        assertThatThrownBy(() -> service.findSelectable(
                new AssetQueryRequest(AssetQueryRequest.Type.ETF, startDate)))
                .isInstanceOf(BusinessException.class)
                .extracting(e -> ((BusinessException) e).getErrorCode())
                .isEqualTo(RehearsalErrorCode.NO_TRADING_DAY_AT_START);
        verify(repository, never()).findSelectableAt(any(), any());
        assertThat(RehearsalErrorCode.NO_TRADING_DAY_AT_START.code()).isEqualTo("INVALID_REQUEST");
    }

    @Test
    void 이후_첫_거래일이_지원_종료일을_넘으면_INVALID_REQUEST다() {
        LocalDate startDate = CONFIG.supportEnd();
        when(calendar.nextTradingDayOnOrAfter(startDate)).thenReturn(startDate.plusDays(3));

        assertThatThrownBy(() -> service.findSelectable(
                new AssetQueryRequest(AssetQueryRequest.Type.ETF, startDate)))
                .isInstanceOf(BusinessException.class)
                .extracting(e -> ((BusinessException) e).getErrorCode())
                .isEqualTo(RehearsalErrorCode.NO_TRADING_DAY_AT_START);
        verify(repository, never()).findSelectableAt(any(), any());
    }

    /** AssetMaster는 불변 엔티티라 생성자가 없다. 응답 매핑에 쓰는 두 getter만 스텁한다 */
    private static AssetMaster asset(String symbol, String name) {
        AssetMaster asset = mock(AssetMaster.class);
        when(asset.getSymbol()).thenReturn(symbol);
        when(asset.getName()).thenReturn(name);
        return asset;
    }
}
