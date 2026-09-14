package com.classet.result.dto;

import com.classet.issue.dto.IssueVerificationResponse;
import com.classet.issue.dto.FactSourceLinkResponse;
import com.classet.issue.dto.PossibleImpactPathResponse;
import java.time.LocalDate;
import java.util.List;

public record MatchedIssueResponse(
        int rank,
        long overlapDays,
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
