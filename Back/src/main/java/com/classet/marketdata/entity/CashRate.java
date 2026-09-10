package com.classet.marketdata.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.Immutable;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * 현금 자산 이자 계산 기준 금리 (V2 cash_rate, V5에서 컬럼명 교체).
 * 한국은행 ECOS 콜금리(1일, 전체거래), 연율 소수, 세전 (API v6 10.2 · 계산 정책 §3)
 */
@Entity
@Immutable
@Table(name = "cash_rate")
public class CashRate {

    @Id
    @Column(name = "rate_date")
    private LocalDate rateDate;

    /** 연율 소수. 0.0213 = 연 2.13%. 컬럼명은 기준 금리와 무관하게 유지한다 */
    @Column(name = "annual_rate", nullable = false, precision = 9, scale = 6)
    private BigDecimal annualRate;

    protected CashRate() {
    }

    public LocalDate getRateDate() {
        return rateDate;
    }

    public BigDecimal getAnnualRate() {
        return annualRate;
    }
}
