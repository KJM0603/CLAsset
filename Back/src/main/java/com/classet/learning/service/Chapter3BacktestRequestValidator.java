package com.classet.learning.service;

import com.classet.global.exception.BusinessException;
import com.classet.learning.dto.Chapter3BacktestRequest;
import com.classet.learning.dto.Chapter3InvestedAssetRequest;
import com.classet.learning.exception.Chapter3BacktestErrorCode;
import com.classet.learning.scenario.model.Chapter3Scenario.AllocationRules;
import jakarta.validation.Validator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.springframework.stereotype.Component;

/** DB 조회 없이 Chapter 3 요청 구조와 시나리오 자산 배분 규칙을 검증한다. */
@Component
public class Chapter3BacktestRequestValidator {

    private final Validator validator;

    public Chapter3BacktestRequestValidator(Validator validator) {
        this.validator = validator;
    }

    /** 시나리오 조회보다 먼저 요청의 필수값과 중첩 구조를 검증한다. */
    public void validateStructure(Chapter3BacktestRequest request) {
        if (request == null || !validator.validate(request).isEmpty()) {
            throw error(Chapter3BacktestErrorCode.INVALID_REQUEST);
        }
    }

    /** 금액 규칙, 전체 코드 중복, 합계를 고정된 순서로 검증한다. */
    public void validateAllocation(Chapter3BacktestRequest request, AllocationRules rules) {
        validateAmountRules(request, rules);
        validateSecurityCount(request, rules.maximumSecurityCount());
        validateDuplicateCodes(request, rules);
        validateTotal(request, rules.requiredTotalAmount());
    }

    private void validateAmountRules(Chapter3BacktestRequest request, AllocationRules rules) {
        for (Chapter3InvestedAssetRequest asset : request.etf()) {
            validateSecurityAmount(asset.amount(), rules);
        }
        for (Chapter3InvestedAssetRequest asset : request.stocks()) {
            validateSecurityAmount(asset.amount(), rules);
        }
        validateUnit(request.bondAmount(), rules.amountUnit());
        validateUnit(request.goldAmount(), rules.amountUnit());
        validateUnit(request.cashAmount(), rules.amountUnit());
    }

    private void validateSecurityAmount(long amount, AllocationRules rules) {
        if ((!rules.zeroAmountSecurityIncluded() && amount == 0)
                || amount < rules.minimumSecurityAmount()
                || amount % rules.amountUnit() != 0) {
            throw error(Chapter3BacktestErrorCode.AMOUNT_UNIT_VIOLATION);
        }
    }

    private void validateUnit(long amount, long amountUnit) {
        if (amount < 0) {
            throw error(Chapter3BacktestErrorCode.INVALID_REQUEST);
        }
        if (amount % amountUnit != 0) {
            throw error(Chapter3BacktestErrorCode.AMOUNT_UNIT_VIOLATION);
        }
    }

    private void validateSecurityCount(Chapter3BacktestRequest request, Integer maximumSecurityCount) {
        if (maximumSecurityCount != null
                && (long) request.etf().size() + request.stocks().size() > maximumSecurityCount) {
            throw error(Chapter3BacktestErrorCode.INVALID_REQUEST);
        }
    }

    private void validateDuplicateCodes(Chapter3BacktestRequest request, AllocationRules rules) {
        if (rules.duplicateCodeAllowed()) {
            return;
        }
        Set<String> codes = new HashSet<>();
        if (hasDuplicate(request.etf(), codes) || hasDuplicate(request.stocks(), codes)) {
            throw error(Chapter3BacktestErrorCode.DUPLICATE_ASSET_CODE);
        }
    }

    private boolean hasDuplicate(
            List<Chapter3InvestedAssetRequest> assets,
            Set<String> codes
    ) {
        for (Chapter3InvestedAssetRequest asset : assets) {
            if (!codes.add(asset.code())) {
                return true;
            }
        }
        return false;
    }

    private void validateTotal(Chapter3BacktestRequest request, long requiredTotalAmount) {
        try {
            long total = Math.addExact(request.bondAmount(), request.goldAmount());
            total = Math.addExact(total, request.cashAmount());
            total = addAssets(total, request.etf());
            total = addAssets(total, request.stocks());
            if (total != requiredTotalAmount) {
                throw error(Chapter3BacktestErrorCode.AMOUNT_SUM_MISMATCH);
            }
        } catch (ArithmeticException exception) {
            throw new BusinessException(Chapter3BacktestErrorCode.INVALID_REQUEST, exception);
        }
    }

    private long addAssets(long total, List<Chapter3InvestedAssetRequest> assets) {
        long sum = total;
        for (Chapter3InvestedAssetRequest asset : assets) {
            sum = Math.addExact(sum, asset.amount());
        }
        return sum;
    }

    private BusinessException error(Chapter3BacktestErrorCode errorCode) {
        return new BusinessException(errorCode);
    }
}
