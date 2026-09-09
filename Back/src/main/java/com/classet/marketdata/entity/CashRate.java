package com.classet.marketdata.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.Immutable;

import java.math.BigDecimal;
import java.time.LocalDate;

/** 현금 자산 이자 계산 기준 금리 (V2 cash_rate). ECOS CD 91일물, 연율 소수, 세전 (계산 정책 §3) */
@Entity
@Immutable
@Table(name = "cash_rate")
public class CashRate {

    @Id
    @Column(name = "rate_date")
    private LocalDate rateDate;

    /** 연율 소수. 0.0213 = 연 2.13% */
    @Column(name = "cd91_rate", nullable = false, precision = 9, scale = 6)
    private BigDecimal cd91Rate;

    protected CashRate() {
    }

    public LocalDate getRateDate() {
        return rateDate;
    }

    public BigDecimal getCd91Rate() {
        return cd91Rate;
    }
}
