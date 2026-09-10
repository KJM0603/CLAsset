package com.classet.rehearsal.service;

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
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * {@code GET /api/rehearsal/asset} (API v6 6.1): 분석 시작일 기준으로 투자 가능한 ETF 또는 단일종목 목록.
 *
 * <p>요청일이 휴장일이면 엔진과 같은 {@link TradingCalendar}로 이후 첫 거래일을 구한다. 판정 기준은
 * 상장일이 아니라 실제 가격 데이터 범위다(계산 정책 §7). {@code data_start ≤ actualStart ≤ data_end}인
 * 종목만 반환하며, 종료일까지의 데이터 완전성은 백테스트 실행(6.2)이 재검증한다. 지원 기간은
 * {@link EngineConfig}에서 읽어 숫자를 두 곳에 적지 않는다.
 */
@Service
public class AssetQueryService {

    private final AssetMasterRepository assetMasterRepository;
    private final EngineConfig engineConfig;
    private final TradingCalendar tradingCalendar;

    public AssetQueryService(AssetMasterRepository assetMasterRepository, EngineConfig engineConfig,
                             TradingCalendar tradingCalendar) {
        this.assetMasterRepository = assetMasterRepository;
        this.engineConfig = engineConfig;
        this.tradingCalendar = tradingCalendar;
    }

    /**
     * @param query 유형과 분석 시작일. 형식·필수 검증은 Controller 바인딩이 끝낸 상태다
     * @return 이름순(동명이면 코드순) 선택 가능 목록. 없으면 빈 목록
     * @throws BusinessException {@code INVALID_REQUEST} — 시작일이 지원 기간 밖
     */
    @Transactional(readOnly = true)
    public List<AssetResponse> findSelectable(AssetQueryRequest query) {
        LocalDate startDate = query.startDate();
        if (startDate.isBefore(engineConfig.supportStart()) || startDate.isAfter(engineConfig.supportEnd())) {
            throw new BusinessException(RehearsalErrorCode.START_DATE_OUT_OF_SUPPORT);
        }
        LocalDate actualStart = tradingCalendar.nextTradingDayOnOrAfter(startDate);
        if (actualStart == null || actualStart.isAfter(engineConfig.supportEnd())) {
            throw new BusinessException(RehearsalErrorCode.NO_TRADING_DAY_AT_START);
        }
        return assetMasterRepository.findSelectableAt(toMasterType(query.type()), actualStart).stream()
                .map(AssetQueryService::toResponse)
                .toList();
    }

    private static AssetMasterType toMasterType(AssetQueryRequest.Type type) {
        return switch (type) {
            case ETF -> AssetMasterType.ETF;
            case STOCK -> AssetMasterType.STOCK;
        };
    }

    /** API code는 앞자리 0을 보존하는 {@code symbol}이다. {@code asset_id}는 내부 시계열 식별자라 노출하지 않는다 */
    private static AssetResponse toResponse(AssetMaster asset) {
        return new AssetResponse(asset.getSymbol(), asset.getName());
    }
}
