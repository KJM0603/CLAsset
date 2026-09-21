package com.classet.tutor.llm;

/**
 * LLM 호출 실패. 코드는 데이터 파이프라인의 GMS 클라이언트와 같은 이름을 쓴다
 * ({@code GMS_TRANSPORT_TIMEOUT}, {@code GMS_HTTP_<상태>}, {@code GMS_REFUSAL}, {@code GMS_OUTPUT_TRUNCATED},
 * {@code GMS_CONTENT_FILTER}, {@code GMS_INVALID_JSON}). 메시지에 요청·응답 본문을 담지 않는다.
 */
public class LlmCallException extends RuntimeException {

    private final String code;

    public LlmCallException(String code) {
        super(code);
        this.code = code;
    }

    public LlmCallException(String code, Throwable cause) {
        super(code, cause);
        this.code = code;
    }

    public String code() {
        return code;
    }
}
