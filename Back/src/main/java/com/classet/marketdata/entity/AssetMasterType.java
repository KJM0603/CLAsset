package com.classet.marketdata.entity;

/**
 * asset_master.type — 시계열 종류.
 * ETF·STOCK은 사용자가 선택하는 종목, BOND_REP·GOLD_REP는 자산군 대표 시계열이다 (계산 정책 §2).
 */
public enum AssetMasterType {
    ETF,
    STOCK,
    BOND_REP,
    GOLD_REP
}
