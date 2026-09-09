package com.classet.engine.core;

import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.EngineConfig;
import com.classet.engine.api.EngineException;
import com.classet.engine.api.ErrorCode;
import com.classet.engine.api.Holding;

/** 금액 규칙 검증 (계산 정책 §4, 기능 명세서 PAGE-08 입력 규칙) */
public final class SpecValidator {

    private SpecValidator() {
    }

    public static void validate(BacktestSpec spec, EngineConfig cfg) {
        if (spec.totalAmount() < 0 || spec.bondAmount() < 0 || spec.goldAmount() < 0 || spec.cashAmount() < 0) {
            throw new EngineException(ErrorCode.AMOUNT_NEGATIVE, "자산 금액은 0원 이상이어야 합니다");
        }
        for (Holding h : spec.etfHoldings()) {
            if (h.amount() < 0) throw new EngineException(ErrorCode.AMOUNT_NEGATIVE, "종목 금액은 0원 이상이어야 합니다: " + h.assetId());
        }
        for (Holding h : spec.stockHoldings()) {
            if (h.amount() < 0) throw new EngineException(ErrorCode.AMOUNT_NEGATIVE, "종목 금액은 0원 이상이어야 합니다: " + h.assetId());
        }
        if (spec.totalAmount() % cfg.amountUnit() != 0) {
            throw new EngineException(ErrorCode.AMOUNT_UNIT_VIOLATION,
                    "초기 투자금은 " + cfg.amountUnit() + "원 단위여야 합니다: " + spec.totalAmount());
        }
        if (spec.totalAmount() < cfg.minAmount() || spec.totalAmount() > cfg.maxAmount()) {
            throw new EngineException(ErrorCode.AMOUNT_OUT_OF_RANGE,
                    "초기 투자금은 " + cfg.minAmount() + "~" + cfg.maxAmount() + "원 범위여야 합니다: " + spec.totalAmount());
        }
        if (spec.allocatedTotal() != spec.totalAmount()) {
            throw new EngineException(ErrorCode.AMOUNT_MISMATCH,
                    "자산 금액 합계(" + spec.allocatedTotal() + ")가 초기 투자금(" + spec.totalAmount() + ")과 일치하지 않습니다");
        }
    }
}
