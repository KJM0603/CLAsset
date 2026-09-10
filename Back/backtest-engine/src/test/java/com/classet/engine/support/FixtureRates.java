package com.classet.engine.support;

import com.classet.engine.spi.CashRateProvider;

import java.time.LocalDate;

/** 고정 금리 테스트용 제공자 */
public final class FixtureRates implements CashRateProvider {

    private final double rate;

    public FixtureRates(double rate) {
        this.rate = rate;
    }

    @Override
    public double rateOn(LocalDate date) {
        return rate;
    }
}
