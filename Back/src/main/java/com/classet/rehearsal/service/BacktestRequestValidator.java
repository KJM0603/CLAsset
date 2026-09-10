package com.classet.rehearsal.service;

import com.classet.global.exception.BusinessException;
import com.classet.global.exception.CommonErrorCode;
import com.classet.rehearsal.dto.BacktestRequest;
import com.classet.rehearsal.dto.InvestedAssetRequest;
import com.classet.rehearsal.exception.RehearsalErrorCode;
import jakarta.validation.ConstraintViolationException;
import jakarta.validation.Validator;
import org.springframework.stereotype.Component;

/**
 * DB와 계산 엔진 없이 검사할 수 있는 백테스트 입력 규칙을 검증한다.
 *
 * <p>Bean Validation을 먼저 적용한 뒤 날짜 순서와 원 단위 투자금 합계를 확인한다.
 * 종목 조회·계산·저장은 수행하지 않으며, 지원 기간과 종목 중복 정책은 별도 검증 대상이다.
 */
@Component
public class BacktestRequestValidator {

    private final Validator validator;

    /**
     * Spring이 제공하는 Bean Validation 검사기를 주입받는다.
     *
     * @param validator 필수값·중첩 항목·금액 부호를 검사할 검증기
     */
    public BacktestRequestValidator(Validator validator) {
        this.validator = validator;
    }

    /**
     * 요청의 구조, 날짜 순서, 투자금 합계를 순서대로 검증한다.
     *
     * <p>Controller를 거치지 않는 호출에도 구조 검증을 적용한다.
     * 합산에는 {@link Math#addExact(long, long)}를 사용해 정수 오버플로를 거절한다.
     * 정상 종료는 입력 검증 통과만 의미하며 실제 기간의 계산 가능 여부를 보장하지 않는다.
     *
     * @param request 검증할 백테스트 요청
     * @throws ConstraintViolationException 필수값, 금액 부호 또는 중첩 투자 항목이 잘못된 경우
     * @throws BusinessException 요청 자체가 null이거나 날짜 역전, 합계 불일치, 합계 오버플로가 있는 경우
     */
    public void validate(BacktestRequest request) {
        if (request == null) {
            throw new BusinessException(CommonErrorCode.INVALID_REQUEST);
        }
        var violations = validator.validate(request);
        if (!violations.isEmpty()) {
            throw new ConstraintViolationException(violations);
        }
        if (request.startDate().isAfter(request.endDate())) {
            throw new BusinessException(RehearsalErrorCode.INVALID_DATE_RANGE);
        }

        try {
            long total = Math.addExact(request.bondAmount(), request.goldAmount());
            total = Math.addExact(total, request.cashAmount());
            for (InvestedAssetRequest asset : request.etf()) {
                total = Math.addExact(total, asset.amount());
            }
            for (InvestedAssetRequest asset : request.stocks()) {
                total = Math.addExact(total, asset.amount());
            }
            if (total != request.totalAmount()) {
                throw new BusinessException(RehearsalErrorCode.AMOUNT_SUM_MISMATCH);
            }
        } catch (ArithmeticException exception) {
            throw new BusinessException(RehearsalErrorCode.AMOUNT_SUM_OVERFLOW);
        }
    }
}
