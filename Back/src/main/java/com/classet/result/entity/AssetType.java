package com.classet.result.entity;

/**
 * 자산군 4종. STOCK은 ETF·단일종목을 합산한 하나의 자산군이다.
 * 엔진의 {@code com.classet.engine.api.AssetClass}와 상수 이름이 같아 {@code valueOf(name())}으로 옮긴다.
 */
public enum AssetType {
    STOCK,
    BOND,
    GOLD,
    CASH
}
