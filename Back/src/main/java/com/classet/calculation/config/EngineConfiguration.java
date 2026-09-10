package com.classet.calculation.config;

import com.classet.engine.api.EngineConfig;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * 백테스트 계산 엔진({@code backtest-engine} 복합 빌드)의 Spring 연결점.
 *
 * <p>이 단계에서는 계산 정책 파라미터 {@link EngineConfig}만 빈으로 노출한다.
 * 종목 조회·요청 검증이 지원 기간과 금액 규칙을 여기서 읽으므로 숫자를 DTO나 서비스에 다시 적지 않는다.
 * 데이터 접근 SPI 3종({@code PriceProvider}·{@code TradingCalendar}·{@code CashRateProvider})의 JPA 구현과
 * {@code BacktestEngine} 빈은 후속 티켓에서 이 설정에 추가한다.
 */
@Configuration
public class EngineConfiguration {

    /**
     * 계산 정책 v1 기본값. 팀이 미결 파라미터(ffill 한도·격자 단위·지원 기간)를 확정하면 이 빈 정의만 바꾼다.
     *
     * @return 엔진이 사용하는 정책 파라미터
     */
    @Bean
    public EngineConfig engineConfig() {
        return EngineConfig.defaults();
    }
}
