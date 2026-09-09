package com.classet.engine.core;

import com.classet.engine.spi.CashRateProvider;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;

/**
 * 현금 자산군의 정규화 가치 경로 (계산 정책 §3).
 * v_t = v_{t-1} × (1 + 직전 고시 CD금리/365 × 경과 달력일수) — act/365, 세전, 단순 일복리.
 * 거래일 사이의 주말·연휴 일수만큼 이자가 붙는다.
 */
public final class CashSeries {

    private CashSeries() {
    }

    /** 시작=1.0인 정규화 경로 */
    public static double[] unitPath(List<LocalDate> axis, CashRateProvider rates) {
        double[] v = new double[axis.size()];
        v[0] = 1.0;
        for (int i = 1; i < v.length; i++) {
            long days = ChronoUnit.DAYS.between(axis.get(i - 1), axis.get(i));
            double r = rates.rateOn(axis.get(i - 1));
            v[i] = v[i - 1] * (1.0 + r / 365.0 * days);
        }
        return v;
    }
}
