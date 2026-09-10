package com.classet.engine.api;

/** 주식 자산군 내 개별 보유: 종목 식별자와 투자 금액(원). */
public record Holding(String assetId, long amount) {
    public Holding {
        if (assetId == null || assetId.isBlank()) {
            throw new EngineException(ErrorCode.ASSET_DATA_MISSING, "assetId가 비어 있습니다");
        }
    }
}
