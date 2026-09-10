package com.classet.engine.api;

/**
 * 구간별 자산군 성과 분해. ERD {@code result_interval_asset}에 대응한다.
 * contribution = 구간 시작 시점 비중(startWeight) × 자산군 구간 수익률(intervalReturn).
 *
 * <p>보유 금액 0원 자산군은 startWeight·contribution이 0이고,
 * <b>intervalReturn은 null</b>이다 — 0%가 아니라 정의 불가라는 뜻이다. (계산 정책 §5)
 */
public record AssetContribution(
        AssetClass assetClass,
        double startWeight,
        Double intervalReturn,
        double contribution
) {
}
