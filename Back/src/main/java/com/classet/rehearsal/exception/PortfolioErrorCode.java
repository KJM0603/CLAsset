package com.classet.rehearsal.exception;

import com.classet.global.exception.ErrorCode;
import org.springframework.http.HttpStatus;

/**
 * 리허설·결과·보관함에서 재사용할 Portfolio 접근 및 저장 상태 오류를 정의한다.
 *
 * <p>{@link com.classet.global.exception.BusinessException}에 전달하면 공통 예외 처리기가
 * 상태·외부 코드·메시지를 API v6 오류 응답으로 반환한다. 실제 판정 로직은 Service가 담당한다.
 */
public enum PortfolioErrorCode implements ErrorCode {
    /** 요청한 Portfolio가 존재하지 않는 경우. */
    PORTFOLIO_NOT_FOUND(HttpStatus.NOT_FOUND, "PORTFOLIO_NOT_FOUND",
            "포트폴리오를 찾을 수 없습니다."),
    /** 다른 사용자 소유의 Portfolio에 접근한 경우. */
    PORTFOLIO_ACCESS_DENIED(HttpStatus.FORBIDDEN, "PORTFOLIO_ACCESS_DENIED",
            "해당 포트폴리오에 접근할 수 없습니다."),
    /** 이미 보관함에 등록된 실행을 다시 저장한 경우. */
    PORTFOLIO_ALREADY_SAVED(HttpStatus.CONFLICT, "PORTFOLIO_ALREADY_SAVED",
            "이미 저장된 포트폴리오입니다."),
    /** 시스템 비교용 자식 Portfolio를 보관함에 저장하려는 경우. */
    COMPARISON_PORTFOLIO_NOT_SAVABLE(HttpStatus.CONFLICT, "COMPARISON_PORTFOLIO_NOT_SAVABLE",
            "비교용 포트폴리오는 저장할 수 없습니다."),
    /** 설정 불러오기나 상세 조회의 대상이 보관함에 저장되지 않은 경우. */
    PORTFOLIO_NOT_SAVED(HttpStatus.CONFLICT, "PORTFOLIO_NOT_SAVED",
            "보관함에 저장된 포트폴리오가 아닙니다."),
    /** 이미 제외된 항목을 다시 제외한 경우. 외부 코드는 PORTFOLIO_NOT_SAVED다. */
    PORTFOLIO_ALREADY_REMOVED(HttpStatus.CONFLICT, "PORTFOLIO_NOT_SAVED",
            "이미 보관함에서 제외된 포트폴리오입니다.");

    private final HttpStatus status;
    private final String code;
    private final String message;

    PortfolioErrorCode(HttpStatus status, String code, String message) {
        this.status = status;
        this.code = code;
        this.message = message;
    }

    /**
     * 오류 응답에 사용할 HTTP 상태를 반환한다.
     *
     * @return API v6에서 정한 HTTP 상태
     */
    @Override
    public HttpStatus status() {
        return status;
    }

    /**
     * 클라이언트가 분기 처리할 외부 오류 코드를 반환한다.
     *
     * <p>여러 내부 오류가 같은 외부 코드를 사용할 수 있어 enum의 name과 항상 같지는 않다.
     *
     * @return API 오류 응답의 code 필드값
     */
    @Override
    public String code() {
        return code;
    }

    /**
     * 요청값이나 내부 예외 상세를 포함하지 않는 안내 문구를 반환한다.
     *
     * @return API 오류 응답의 message 필드값
     */
    @Override
    public String message() {
        return message;
    }
}
