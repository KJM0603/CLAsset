package com.classet.marketdata.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.Immutable;

import java.time.LocalDate;

/** KRX 거래일 (V2 trading_calendar). 모든 시계열 정렬의 기준 축이며 임시휴장을 반영한다 (계산 정책 §1) */
@Entity
@Immutable
@Table(name = "trading_calendar")
public class TradingCalendar {

    @Id
    @Column(name = "trade_date")
    private LocalDate tradeDate;

    protected TradingCalendar() {
    }

    public LocalDate getTradeDate() {
        return tradeDate;
    }
}
