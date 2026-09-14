package com.classet.issue.dto;

import java.util.List;

/** Public links for exactly one confirmed fact.  Internal source IDs stay in the handoff record. */
public record FactSourceLinkResponse(
        int factIndex,
        List<IssueSourceLinkResponse> sources
) {
}
