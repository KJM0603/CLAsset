package com.classet.marketdata.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.Immutable;

import java.time.LocalDate;

/**
 * 가격 시계열 마스터 (V2 asset_master). 사용자 선택 종목과 채권·금 대표 시계열을 함께 담는다.
 *
 * <p>백필 반입(psql \copy)으로만 채워지는 읽기 전용 테이블이다. 애플리케이션은 생성·수정하지 않는다.
 * 리허설 종목 조회(API v4 6.1)와 백테스트 실행 시 종목 코드 검증에 쓴다.
 */
@Entity
@Immutable
@Table(name = "asset_master")
public class AssetMaster {

    /** 시계열 식별자. 종목은 단축코드, 대표 시계열은 BOND_REP / GOLD_REP */
    @Id
    @Column(name = "asset_id", length = 20)
    private String assetId;

    @Enumerated(EnumType.STRING)
    @Column(name = "type", nullable = false, length = 20)
    private AssetMasterType type;

    @Column(name = "name", nullable = false)
    private String name;

    /** API code. 앞자리 0을 보존하는 문자열이며 stock_asset.symbol이 이 값을 복제 저장한다 */
    @Column(name = "symbol", nullable = false, length = 30)
    private String symbol;

    /** KIND 상장일. 화면 표시용이며 선택 차단 판정에는 쓰지 않는다. 대표 시계열은 null */
    @Column(name = "listed_date")
    private LocalDate listedDate;

    @Column(name = "description", columnDefinition = "text")
    private String description;

    /** 실제 가격 데이터 첫날. 룩어헤드 차단 판정 기준 (계산 정책 §7) */
    @Column(name = "data_start", nullable = false)
    private LocalDate dataStart;

    @Column(name = "data_end", nullable = false)
    private LocalDate dataEnd;

    protected AssetMaster() {
    }

    /** 보정된 실제 시작일에 투자할 수 있는가. 상장일 대신 실제 가격 데이터 기간으로 판정한다. */
    public boolean isAvailableAt(LocalDate actualStart) {
        return !dataStart.isAfter(actualStart) && !dataEnd.isBefore(actualStart);
    }

    public String getAssetId() {
        return assetId;
    }

    public AssetMasterType getType() {
        return type;
    }

    public String getName() {
        return name;
    }

    public String getSymbol() {
        return symbol;
    }

    public LocalDate getListedDate() {
        return listedDate;
    }

    public String getDescription() {
        return description;
    }

    public LocalDate getDataStart() {
        return dataStart;
    }

    public LocalDate getDataEnd() {
        return dataEnd;
    }
}
