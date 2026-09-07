package com.classet.engine.api;

/**
 * 구간별 자산군 성과 분해.
 * contribution = 구간 시작 시점 비중(startWeight) × 자산군 구간 수익률(intervalReturn).
 * 보유 금액 0원 자산은 세 값 모두 0이다. (계산 정책 §5)
 */
public record AssetContribution(
        AssetClass assetClass,
        double startWeight,
        double intervalReturn,
        double contribution
) {
}
