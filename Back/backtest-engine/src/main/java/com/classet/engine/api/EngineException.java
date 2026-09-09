package com.classet.engine.api;

/** 엔진이 던지는 유일한 예외. 오류 코드와 사람이 읽을 메시지를 갖는다. */
public class EngineException extends RuntimeException {

    private final ErrorCode code;

    public EngineException(ErrorCode code, String message) {
        super(message);
        this.code = code;
    }

    public ErrorCode code() {
        return code;
    }
}
