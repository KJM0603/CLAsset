package com.classet.engine.core;

import com.classet.engine.api.EngineConfig;
import com.classet.engine.api.EngineException;
import com.classet.engine.api.ErrorCode;
import com.classet.engine.spi.TradingCalendar;

import java.time.LocalDate;

/**
 * 요청 기간 → 실제 계산 기간 산출 (계산 정책 §1).
 *
 * <ul>
 *   <li>actualStart = 요청 시작일 이후 첫 거래일</li>
 *   <li>actualEnd = 요청 종료일 이전 마지막 거래일</li>
 *   <li>최소 기간 검증은 요청 기간 기준: 기간(양끝 포함)이 N년 이상 ⇔ end ≥ start + N년 − 1일</li>
 * </ul>
 */
public final class PeriodResolver {

    private PeriodResolver() {
    }

    public record ResolvedPeriod(LocalDate actualStart, LocalDate actualEnd) {
    }

    public static ResolvedPeriod resolve(LocalDate reqStart, LocalDate reqEnd, EngineConfig cfg, TradingCalendar cal) {
        if (reqStart == null || reqEnd == null || !reqEnd.isAfter(reqStart)) {
            throw new EngineException(ErrorCode.PERIOD_ORDER, "종료일은 시작일보다 늦어야 합니다");
        }
        if (reqStart.isBefore(cfg.supportStart()) || reqEnd.isAfter(cfg.supportEnd())) {
            throw new EngineException(ErrorCode.UNSUPPORTED_RANGE,
                    "지원 기간은 " + cfg.supportStart() + " ~ " + cfg.supportEnd() + " 입니다");
        }
        if (cfg.minSpanYears() > 0) {
            LocalDate minEnd = reqStart.plusYears(cfg.minSpanYears()).minusDays(1);
            if (reqEnd.isBefore(minEnd)) {
                throw new EngineException(ErrorCode.PERIOD_TOO_SHORT,
                        "분석 기간은 최소 " + cfg.minSpanYears() + "년이어야 합니다");
            }
        }
        LocalDate actualStart = cal.nextTradingDayOnOrAfter(reqStart);
        LocalDate actualEnd = cal.prevTradingDayOnOrBefore(reqEnd);
        if (actualStart == null || actualEnd == null || !actualEnd.isAfter(actualStart)) {
            throw new EngineException(ErrorCode.NO_TRADING_DAYS, "기간 내 거래일이 부족합니다");
        }
        return new ResolvedPeriod(actualStart, actualEnd);
    }
}
