package com.classet.result.dto;

import java.util.List;

/** Immutable policy definitions. Never change a published ID's meaning or infer it from version labels. */
public record CalculationPolicyResponse(String id, String status, List<String> details, String limit) {
    public static final String ENGINE_V1 = "PRICE_RATIO_NO_SEPARATE_COST_V1";
    public static final String EDUCATIONAL_V1 = "EDUCATIONAL_WEIGHTED_REACTION_V1";

    public CalculationPolicyResponse {
        details = List.copyOf(details);
    }

    public static CalculationPolicyResponse fromId(String id) {
        if (ENGINE_V1.equals(id)) {
            return new CalculationPolicyResponse(id, "RECORDED", List.of(
                    "주식·ETF는 입력 가격의 변화를 사용하며, 엔진이 배당금을 별도로 더하거나 재투자하지 않아요.",
                    "거래 수수료·세금을 별도로 차감하지 않아요. 리밸런싱 매매금액도 비용으로 차감하지 않아요.",
                    "채권은 입력 지수의 변화를 사용하고, 현금은 입력 금리에 따른 세전 이자를 계산해요."),
                    "입력 가격·지수에 배당이나 비용이 이미 반영됐는지는 별도 확인이 필요해요. 배당 포함 총수익이나 모든 비용을 뺀 수익률로 단정할 수 없어요.");
        }
        if (EDUCATIONAL_V1.equals(id)) {
            return new CalculationPolicyResponse(id, "RECORDED", List.of(
                    "교육용 반응표의 수익률을 자산 비중대로 더한 결과예요. 실제 시장 수익률이 아니에요.",
                    "배당금 재투자나 거래 수수료·세금 차감을 별도로 계산하지 않아요."),
                    "교육용 반응표로 실제 배당 포함 수익이나 비용 차감 후 수익을 확인할 수는 없어요.");
        }
        return new CalculationPolicyResponse(id, "UNKNOWN", List.of(),
                "이 결과에 기록된 계산 정책을 확인할 수 없어 배당·수수료·세금 반영 여부를 단정할 수 없어요.");
    }
}
