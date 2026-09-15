package com.classet.learning.scenario.model;

import java.time.LocalDate;

/** 시나리오 요청 기간을 KRX 거래일로 보정한 실제 계산 기간. */
public record Chapter3TradingPeriod(
        LocalDate actualStart,
        LocalDate actualEnd
) {
}
