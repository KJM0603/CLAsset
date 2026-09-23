package com.classet.rehearsal.service;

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
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * {@code GET /api/rehearsal/asset} (API v12 6.1): 요청한 전체 분석 기간에 투자 가능한 ETF 또는 단일종목 목록.
 *
 * <p>시작일은 이후 첫 거래일, 종료일은 이전 마지막 거래일로 보정한다. 판정 기준은 상장일이 아니라
 * 실제 가격 데이터 범위와 엔진의 연속 결측 허용치다. 목록 조회와 백테스트 실행이 같은 전체 기간 기준을 사용한다.
 */
@Service
public class AssetQueryService {

    private final AssetAvailabilityRepository assetAvailabilityRepository;
    private final EngineConfig engineConfig;
    private final TradingCalendar tradingCalendar;

    public AssetQueryService(AssetAvailabilityRepository assetAvailabilityRepository, EngineConfig engineConfig,
                             TradingCalendar tradingCalendar) {
        this.assetAvailabilityRepository = assetAvailabilityRepository;
        this.engineConfig = engineConfig;
        this.tradingCalendar = tradingCalendar;
    }

    /**
     * @param query 유형과 분석 시작일·종료일. 형식·필수 검증은 Controller 바인딩이 끝낸 상태다
     * @return 규모(주식 시가총액·ETF 순자산총액) 내림차순 선택 가능 목록. 규모를 모르는 종목은 뒤로
     *         밀린 뒤 이름순(동명이면 코드순)으로 잇는다. 없으면 빈 목록
     *         — 화면 기본 정렬이 이 순서를 그대로 쓴다. 각 항목에는 거르기용 분류와 WICS 소분류도 함께 실린다
     *         (S15P21A607-219)
     * @throws BusinessException {@code INVALID_REQUEST} — 날짜 범위나 거래일 보정이 유효하지 않음
     */
    @Transactional(readOnly = true)
    public List<AssetResponse> findSelectable(AssetQueryRequest query) {
        LocalDate startDate = query.startDate();
        LocalDate endDate = query.endDate();
        if (startDate.isAfter(endDate)) {
            throw new BusinessException(RehearsalErrorCode.INVALID_DATE_RANGE);
        }
        if (startDate.isBefore(engineConfig.supportStart()) || startDate.isAfter(engineConfig.supportEnd())) {
            throw new BusinessException(RehearsalErrorCode.START_DATE_OUT_OF_SUPPORT);
        }
        if (endDate.isBefore(engineConfig.supportStart()) || endDate.isAfter(engineConfig.supportEnd())) {
            throw new BusinessException(RehearsalErrorCode.END_DATE_OUT_OF_SUPPORT);
        }
        LocalDate actualStart = tradingCalendar.nextTradingDayOnOrAfter(startDate);
        if (actualStart == null || actualStart.isAfter(engineConfig.supportEnd())) {
            throw new BusinessException(RehearsalErrorCode.NO_TRADING_DAY_AT_START);
        }
        LocalDate actualEnd = tradingCalendar.prevTradingDayOnOrBefore(endDate);
        if (actualEnd == null || actualEnd.isBefore(engineConfig.supportStart())) {
            throw new BusinessException(RehearsalErrorCode.NO_TRADING_DAY_AT_END);
        }
        if (actualStart.isAfter(actualEnd)) {
            throw new BusinessException(RehearsalErrorCode.NO_TRADING_DAY_IN_RANGE);
        }
        return assetAvailabilityRepository.findAvailableAcrossPeriod(
                        toMasterType(query.type()), actualStart, actualEnd, engineConfig.ffillLimitDays()).stream()
                .map(AssetQueryService::toResponse)
                .toList();
    }

    private static AssetMasterType toMasterType(AssetQueryRequest.Type type) {
        return switch (type) {
            case ETF -> AssetMasterType.ETF;
            case STOCK -> AssetMasterType.STOCK;
        };
    }

    /** API code는 앞자리 0을 보존하는 symbol이며, 내부 시계열 식별자는 노출하지 않는다. */
    private static AssetResponse toResponse(AvailableAsset asset) {
        return new AssetResponse(asset.code(), asset.name(), asset.category(), asset.industry());
    }
}
