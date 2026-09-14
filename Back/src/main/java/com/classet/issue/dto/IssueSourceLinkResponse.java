package com.classet.issue.dto;

/** Safe public projection of a handoff source; article content and internal IDs are excluded. */
public record IssueSourceLinkResponse(
        String publisher,
        String title,
        String url,
        String publishedAt,
        String sourceType
) {
}
