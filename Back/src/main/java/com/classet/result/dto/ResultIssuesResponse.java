package com.classet.result.dto;

import java.time.LocalDate;
import java.util.List;

public record ResultIssuesResponse(
        Long portfolioId,
        Long resultId,
        String issueDataVersion,
        DataStatus dataStatus,
        MatchMode matchMode,
        String matchingPolicyVersion,
        int maxIssuesPerInterval,
        CoverageResponse coverage,
        List<IntervalIssuesResponse> intervals
) {
    public enum DataStatus { AVAILABLE, NOT_AVAILABLE }
    public enum MatchMode { DATE_OVERLAP }
    public enum CoverageStatus { COVERED, PARTIAL, OUT_OF_RANGE }

    public record CoverageResponse(
            LocalDate startDate, LocalDate endDate, boolean complete, String note) {
    }

    public record IntervalIssuesResponse(
            Long intervalId,
            List<ResultIntervalResponse.Type> types,
            LocalDate startDate,
            LocalDate endDate,
            CoverageStatus coverageStatus,
            List<MatchedIssueResponse> issues) {
    }
}
