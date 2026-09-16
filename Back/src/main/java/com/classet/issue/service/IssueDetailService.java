package com.classet.issue.service;

import com.classet.global.exception.BusinessException;
import com.classet.global.exception.CommonErrorCode;
import com.classet.issue.dto.IssueDetailResponse;
import com.classet.issue.entity.IssueDatasetVersion;
import com.classet.issue.exception.IssueErrorCode;
import com.classet.issue.repository.EconomicIssueRepository;
import com.classet.issue.repository.IssueDatasetVersionRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class IssueDetailService {

    private final IssueDatasetVersionRepository versions;
    private final EconomicIssueRepository issues;
    private final EconomicIssueResponseMapper mapper;

    public IssueDetailService(IssueDatasetVersionRepository versions, EconomicIssueRepository issues,
                              EconomicIssueResponseMapper mapper) {
        this.versions = versions;
        this.issues = issues;
        this.mapper = mapper;
    }

    public IssueDetailResponse get(long issueId, String requestedVersion) {
        if (issueId <= 0 || requestedVersion != null && requestedVersion.isBlank()) {
            throw new BusinessException(CommonErrorCode.INVALID_REQUEST);
        }
        IssueDatasetVersion version = requestedVersion == null
                ? versions.findActiveEconomicIssues()
                    .orElseThrow(() -> new BusinessException(IssueErrorCode.ISSUE_DATA_VERSION_NOT_FOUND))
                : versions.findByDatasetKindAndDatasetVersion(
                        IssueDatasetVersion.KIND_ECONOMIC_ISSUES, requestedVersion)
                    .orElseThrow(() -> new BusinessException(IssueErrorCode.ISSUE_DATA_VERSION_NOT_FOUND));

        return issues.findByIdDatasetVersionIdAndIdIssueIdAndPublicationStatus(
                        version.getId(), issueId, "PUBLISHED")
                .map(issue -> mapper.toDetail(version.getDatasetVersion(), issue))
                .orElseThrow(() -> new BusinessException(IssueErrorCode.ISSUE_NOT_FOUND));
    }
}
