package com.classet.test.service;

public class AssessmentDataException extends RuntimeException {

    public AssessmentDataException(String message) {
        super(message);
    }

    public AssessmentDataException(String message, Throwable cause) {
        super(message, cause);
    }
}
