package com.classet.issue.dto;

public record IssueVerificationResponse(String extractorVersion, boolean semanticReviewPassed) {
}
