package com.classet.engine.api;

/**
 * 주식 자산군 안의 한 종목(ETF·단일종목)의 성과 분해. ERD {@code result_holding}·{@code result_interval_holding}에 대응한다.
 *
 * <p>{@link AssetContribution}과 같은 기준을 쓴다. startWeight는 포트폴리오 전체 대비 비중이고,
 * 한 구간의 종목 기여 합은 같은 구간의 STOCK 기여와 같다.
 * 기간 중 매매가 없으므로 intervalReturn은 가격 수익률이다.
 *
 * @param assetId        {@link Holding#assetId()}
 * @param startWeight    구간 시작 시점 포트폴리오 전체 대비 비중
 * @param intervalReturn 종목 구간 가격 수익률
 * @param contribution   포트폴리오 구간 수익률에 대한 기여
 */
public record HoldingContribution(
        String assetId,
        double startWeight,
        double intervalReturn,
        double contribution
) {
}
