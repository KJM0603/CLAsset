package com.classet.learning.exception;

public class LearningContentDataException extends RuntimeException {

    public LearningContentDataException(String message) {
        super(message);
    }

    public LearningContentDataException(String message, Throwable cause) {
        super(message, cause);
    }
}
