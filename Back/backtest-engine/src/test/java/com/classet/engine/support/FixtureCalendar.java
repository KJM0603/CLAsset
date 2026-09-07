package com.classet.engine.support;

import com.classet.engine.spi.TradingCalendar;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

/** 주중(월~금)을 거래일로 보는 테스트용 캘린더. 휴일을 추가로 지정할 수 있다. */
public final class FixtureCalendar implements TradingCalendar {

    private final Set<LocalDate> holidays;

    public FixtureCalendar(LocalDate... holidays) {
        this.holidays = Set.of(holidays);
    }

    private boolean isTradingDay(LocalDate d) {
        DayOfWeek dow = d.getDayOfWeek();
        return dow != DayOfWeek.SATURDAY && dow != DayOfWeek.SUNDAY && !holidays.contains(d);
    }

    @Override
    public List<LocalDate> tradingDaysBetween(LocalDate from, LocalDate to) {
        List<LocalDate> out = new ArrayList<>();
        for (LocalDate d = from; !d.isAfter(to); d = d.plusDays(1)) {
            if (isTradingDay(d)) out.add(d);
        }
        return out;
    }

    @Override
    public LocalDate nextTradingDayOnOrAfter(LocalDate d) {
        LocalDate cur = d;
        for (int i = 0; i < 3660; i++) {
            if (isTradingDay(cur)) return cur;
            cur = cur.plusDays(1);
        }
        return null;
    }

    @Override
    public LocalDate prevTradingDayOnOrBefore(LocalDate d) {
        LocalDate cur = d;
        for (int i = 0; i < 3660; i++) {
            if (isTradingDay(cur)) return cur;
            cur = cur.minusDays(1);
        }
        return null;
    }
}
