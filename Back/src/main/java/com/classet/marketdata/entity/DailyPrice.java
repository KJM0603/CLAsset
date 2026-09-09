package com.classet.marketdata.entity;

import jakarta.persistence.Column;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import org.hibernate.annotations.Immutable;

import java.math.BigDecimal;

/**
 * 일별 가격 시계열 (V2 daily_price). 채권·금 대표 시계열도 한 시리즈로 함께 들어 있다.
 *
 * <p><b>약 285만 행이다.</b> 백테스트 엔진의 SPI는 이 엔티티를 거치지 않고 JDBC로 {@code double[]}을
 * 직접 읽는다. 이 엔티티는 스키마 검증(ddl-auto=validate)과 단건 조회용이며, {@code findAll()} 류 호출은 금지한다.
 */
@Entity
@Immutable
@Table(name = "daily_price")
public class DailyPrice {

    @EmbeddedId
    private DailyPriceId id;

    /** 수정종가(분할·병합 조정, 배당 미포함). 채권은 총수익지수, 금은 원/g */
    @Column(name = "close_adj", nullable = false, precision = 18, scale = 6)
    private BigDecimal closeAdj;

    protected DailyPrice() {
    }

    public DailyPriceId getId() {
        return id;
    }

    public BigDecimal getCloseAdj() {
        return closeAdj;
    }
}
