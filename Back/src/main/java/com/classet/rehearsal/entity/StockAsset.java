package com.classet.rehearsal.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** 실행 당시 사용자가 선택한 ETF 또는 단일종목과 최초 투자금을 보존한다. */
@Entity
@Table(name = "stock_asset")
public class StockAsset {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "id")
    private Long id;

    @Column(name = "portfolio_id", nullable = false)
    private Long portfolioId;

    @Enumerated(EnumType.STRING)
    @Column(name = "type", nullable = false, length = 20)
    private StockAssetType type;

    /** 실행 당시 표시 이름. 이후 종목 마스터 변경과 관계없이 결과 재조회에 사용한다. */
    @Column(name = "name", nullable = false)
    private String name;

    /** API의 code. 앞자리 0을 보존하는 문자열이다. */
    @Column(name = "symbol", nullable = false, length = 30)
    private String symbol;

    /** 최초 투자금, 원 단위. */
    @Column(name = "cost", nullable = false)
    private Long cost;

    protected StockAsset() {
    }

    public StockAsset(Long portfolioId, StockAssetType type, String name, String symbol, Long cost) {
        this.portfolioId = portfolioId;
        this.type = type;
        this.name = name;
        this.symbol = symbol;
        this.cost = cost;
    }

    public Long getId() {
        return id;
    }

    public Long getPortfolioId() {
        return portfolioId;
    }

    public StockAssetType getType() {
        return type;
    }

    public String getName() {
        return name;
    }

    public String getSymbol() {
        return symbol;
    }

    public Long getCost() {
        return cost;
    }
}
