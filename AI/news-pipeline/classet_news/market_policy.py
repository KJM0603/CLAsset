"""Deterministic primary-channel to asset and impact-path policy."""

from __future__ import annotations

from typing import Any


CHANNEL_POLICY: dict[str, tuple[tuple[str, str], ...]] = {
    "FISCAL_POLICY": (
        ("EQUITY", "재정·세제 변화는 기업과 가계의 소득 및 지출을 통해 주식에 영향을 줄 수 있습니다."),
        ("BOND", "재정 변화는 국채 수급과 금리 기대를 통해 채권에 영향을 줄 수 있습니다."),
        ("CASH", "세제와 재정지출 변화는 현금 흐름과 유동성 수요에 영향을 줄 수 있습니다."),
    ),
    "INTEREST_RATE": (
        ("BOND", "금리 변화는 채권 가격과 수익률에 영향을 줄 수 있습니다."),
        ("CASH", "금리 변화는 현금성 자산의 기대수익에 영향을 줄 수 있습니다."),
        ("EQUITY", "금리 변화는 할인율과 자금조달 여건을 통해 주식에 영향을 줄 수 있습니다."),
    ),
    "INFLATION": (
        ("BOND", "물가 변화는 금리 기대를 통해 채권에 영향을 줄 수 있습니다."),
        ("GOLD", "물가 변화는 실질가치 보전 수요를 통해 금에 영향을 줄 수 있습니다."),
        ("CASH", "물가 변화는 현금성 자산의 실질가치에 영향을 줄 수 있습니다."),
    ),
    "FX": (
        ("EQUITY", "환율 변화는 수출입 기업의 비용과 실적 기대를 통해 주식에 영향을 줄 수 있습니다."),
        ("BOND", "환율 변화는 자금 흐름과 금리 기대를 통해 채권에 영향을 줄 수 있습니다."),
        ("GOLD", "환율 변화는 원화 기준 금 가격에 영향을 줄 수 있습니다."),
    ),
    "TRADE": (
        ("EQUITY", "무역 변화는 기업 매출과 실적 기대를 통해 주식에 영향을 줄 수 있습니다."),
        ("BOND", "무역 변화는 성장과 금리 기대를 통해 채권에 영향을 줄 수 있습니다."),
    ),
    "SUPPLY_CHAIN": (
        ("EQUITY", "공급망 변화는 생산과 비용을 통해 주식에 영향을 줄 수 있습니다."),
        ("GOLD", "공급망 불확실성은 안전자산 수요를 통해 금에 영향을 줄 수 있습니다."),
    ),
    "ENERGY": (
        ("EQUITY", "에너지 변화는 기업 비용과 실적 기대를 통해 주식에 영향을 줄 수 있습니다."),
        ("GOLD", "에너지 충격은 물가와 불확실성을 통해 금에 영향을 줄 수 있습니다."),
        ("BOND", "에너지 충격은 물가와 금리 기대를 통해 채권에 영향을 줄 수 있습니다."),
    ),
    "EMPLOYMENT": (
        ("EQUITY", "고용 변화는 소득과 소비를 통해 주식에 영향을 줄 수 있습니다."),
        ("BOND", "고용 변화는 성장과 금리 기대를 통해 채권에 영향을 줄 수 있습니다."),
    ),
    "FINANCIAL_STABILITY": (
        ("BOND", "금융안정 변화는 신용위험과 자금조달 여건을 통해 채권에 영향을 줄 수 있습니다."),
        ("EQUITY", "금융안정 변화는 위험 인식과 기업 자금조달을 통해 주식에 영향을 줄 수 있습니다."),
        ("CASH", "금융안정 변화는 유동성 선호를 통해 현금성 자산에 영향을 줄 수 있습니다."),
    ),
    "INDUSTRIAL_PRODUCTION": (
        ("EQUITY", "산업생산 변화는 기업 실적 기대를 통해 주식에 영향을 줄 수 있습니다."),
        ("BOND", "산업생산 변화는 성장과 금리 기대를 통해 채권에 영향을 줄 수 있습니다."),
    ),
    "RISK_APPETITE": (
        ("EQUITY", "위험선호 변화는 주식 수요와 가격에 영향을 줄 수 있습니다."),
        ("GOLD", "위험선호 변화는 안전자산 수요를 통해 금에 영향을 줄 수 있습니다."),
        ("CASH", "위험선호 변화는 유동성 선호를 통해 현금성 자산에 영향을 줄 수 있습니다."),
    ),
    "CORPORATE_GOVERNANCE": (
        ("EQUITY", "지배구조와 주주권 변화는 상장기업의 가치평가와 주주환원 기대를 통해 주식에 직접 영향을 줄 수 있습니다."),
    ),
}


def derive_market_fields(model_output: dict[str, Any]) -> dict[str, list[Any]]:
    """Derive stable public-facing asset fields from one primary channel."""
    if model_output.get("decision") == "REJECT":
        return {"relatedAssets": [], "possibleImpactPaths": []}
    policy = CHANNEL_POLICY.get(model_output.get("primaryChannel"), ())[:3]
    return {
        "relatedAssets": [asset for asset, _ in policy],
        "possibleImpactPaths": [
            {"text": text, "relatedAssets": [asset]}
            for asset, text in policy
        ],
    }
