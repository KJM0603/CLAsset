package com.classet.learning.scenario.model;

import com.classet.marketdata.entity.AssetMasterType;

/** 외부 종목 코드와 엔진 시계열 식별자를 함께 보유하는 해석 결과. */
public record ResolvedSecurity(
        AssetMasterType type,
        String assetId,
        String code,
        String name,
        long amount
) {
}
