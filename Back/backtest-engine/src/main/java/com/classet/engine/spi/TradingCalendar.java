package com.classet.engine.spi;

import java.time.LocalDate;
import java.util.List;

/** 기준 캘린더 = KRX 거래일 (계산 정책 §1). 구현은 호스트 몫. */
public interface TradingCalendar {

    /** [from, to] 구간의 거래일을 오름차순으로 반환 */
    List<LocalDate> tradingDaysBetween(LocalDate from, LocalDate to);

    /** d 이후(포함) 첫 거래일. 없으면 null. */
    LocalDate nextTradingDayOnOrAfter(LocalDate d);

    /** d 이전(포함) 마지막 거래일. 없으면 null. */
    LocalDate prevTradingDayOnOrBefore(LocalDate d);
}
