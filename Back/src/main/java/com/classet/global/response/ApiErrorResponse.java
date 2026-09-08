package com.classet.global.response;

public record ApiErrorResponse(int status, String code, String message) {
}
