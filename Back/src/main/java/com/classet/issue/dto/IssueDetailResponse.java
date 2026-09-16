package com.classet.issue.dto;

import java.time.LocalDate;
import java.util.List;

public record IssueDetailResponse(
        String issueDataVersion,
        Long issueId,
        String title,
        String eventType,
        LocalDate eventStartDate,
        LocalDate eventEndDate,
        String eventScope,
        List<String> confirmedFacts,
        List<FactSourceLinkResponse> factSourceLinks,
        List<String> macroVariables,
        List<String> affectedIndustries,
        List<String> relatedAssets,
        List<PossibleImpactPathResponse> possibleImpactPaths,
        List<String> uncertainties,
        IssueVerificationResponse verification
) {
}
