package com.classet.engine.spi;

import java.time.LocalDate;

/** 현금 이자 금리 제공자 (한국은행 콜금리 1일물, 연율 소수 — API v6 10.2). 구현은 호스트 몫. */
public interface CashRateProvider {

    /**
     * date 이전(포함) 가장 최근 고시 금리(연율, 예: 0.0365).
     * 엔진은 "직전 고시금리"로 다음 거래일까지의 이자를 계산한다. (계산 정책 §3)
     */
    double rateOn(LocalDate date);
}
