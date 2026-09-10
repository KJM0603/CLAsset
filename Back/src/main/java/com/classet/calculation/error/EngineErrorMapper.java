package com.classet.calculation.error;

import com.classet.engine.api.EngineException;
import com.classet.global.exception.BusinessException;

/**
 * 엔진 {@link EngineException}을 API 오류 {@link BusinessException}으로 바꾼다.
 *
 * <p>사용법: 엔진 호출을 감싸고 {@code throw EngineErrorMapper.toBusinessException(e)}. 서비스가 엔진 오류 코드를
 * 개별로 알 필요가 없도록 변환은 여기 한 곳에서만 한다. switch에 default가 없어서 엔진에 오류 코드가 추가되면
 * 컴파일이 실패하고, 그때 이 표를 함께 갱신한다.
 *
 * <p>사용자가 입력을 바꿔 해소할 수 있는 위반은 전부 400이다. 데이터 자체가 없는 상황(콜금리 미반입 등)은 엔진 예외가
 * 아니라 SPI 어댑터의 {@code MarketDataUnavailableException}으로 올라와 공통 500 처리를 탄다.
 */
public final class EngineErrorMapper {

    private EngineErrorMapper() {
    }

    public static BusinessException toBusinessException(EngineException e) {
        CalculationErrorCode code = switch (e.code()) {
            case AMOUNT_NEGATIVE -> CalculationErrorCode.AMOUNT_NEGATIVE;
            case AMOUNT_UNIT_VIOLATION -> CalculationErrorCode.AMOUNT_UNIT_VIOLATION;
            case AMOUNT_OUT_OF_RANGE -> CalculationErrorCode.AMOUNT_OUT_OF_RANGE;
            case AMOUNT_MISMATCH -> CalculationErrorCode.AMOUNT_MISMATCH;
            case PERIOD_ORDER -> CalculationErrorCode.PERIOD_ORDER;
            case PERIOD_TOO_SHORT -> CalculationErrorCode.PERIOD_TOO_SHORT;
            case UNSUPPORTED_RANGE -> CalculationErrorCode.UNSUPPORTED_RANGE;
            case NO_TRADING_DAYS -> CalculationErrorCode.NO_TRADING_DAYS;
            case ASSET_DATA_MISSING -> CalculationErrorCode.ASSET_NOT_AVAILABLE_AT_START_DATE;
            case INCOMPLETE_DATA -> CalculationErrorCode.INCOMPLETE_PRICE_DATA;
        };
        return new BusinessException(code, e);
    }
}
