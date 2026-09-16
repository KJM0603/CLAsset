package com.classet.calculation.spi;

/**
 * 서비스 DB의 금융 데이터가 계산에 필요한 만큼 없을 때 SPI 어댑터가 던진다 (예: 콜금리 미반입, 장기 결측).
 *
 * <p>사용자 입력으로 해소되는 문제가 아니라 반입 누락·데이터 결함이므로 엔진 {@code EngineException}(400 계열)과
 * 구분해 공통 500 처리에 맡긴다. 명세 6.2: "데이터가 지원하지 않는 기간과 내부 데이터 장애를 구분한다".
 */
public class MarketDataUnavailableException extends RuntimeException {

    public MarketDataUnavailableException(String message) {
        super(message);
    }

    public MarketDataUnavailableException(String message, Throwable cause) {
        super(message, cause);
    }
}
