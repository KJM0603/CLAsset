package com.classet.interpretation.domain;

import com.classet.interpretation.dto.ResultInterpretationResponse;
import com.classet.result.entity.AssetType;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

/**
 * 한 범위(전체 기간 {@code P} 또는 구간 {@code I1}~{@code I3})의 계산 사실과 규칙 판단용 값.
 *
 * @param scopeId     범위 ID
 * @param scopeReturn 범위 수익률
 * @param maxDrawdown 전체 기간 최대 낙폭. 구간 범위는 null
 * @param assets      투자한 자산군만 담는다(enum 순서)
 * @param topPositive 기여가 가장 큰 자산. 모든 기여가 EPS 미만이면 null
 * @param topNegative 기여가 가장 작은 자산. 모든 기여가 -EPS 초과면 null
 * @param facts       화면에 보낼 사실 목록
 */
public record ScopeFacts(
        String scopeId,
        BigDecimal scopeReturn,
        BigDecimal maxDrawdown,
        Map<AssetType, AssetFacts> assets,
        AssetType topPositive,
        AssetType topNegative,
        List<ResultInterpretationResponse.Fact> facts
) {

    /**
     * @param startWeight  시작 비중. 원금 정보가 맞지 않으면 null
     * @param endWeight    끝 비중. 구간 범위는 null
     * @param returnRate   자산군 수익률
     * @param contribution 기여도. 합이 누적 수익률과 맞지 않으면 null
     */
    public record AssetFacts(
            BigDecimal startWeight,
            BigDecimal endWeight,
            BigDecimal returnRate,
            BigDecimal contribution
    ) {
    }

    public String factId(String suffix) {
        return scopeId + "." + suffix;
    }

    public String assetFactId(AssetType asset, String suffix) {
        return scopeId + ".ASSET." + asset.name() + "." + suffix;
    }

    public boolean isOverview() {
        return FactBuilder.OVERVIEW_SCOPE.equals(scopeId);
    }
}
