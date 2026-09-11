package com.classet.issue.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import java.io.Serializable;
import java.util.Objects;

/** {@code economic_issue} 복합 PK: (데이터셋 버전 id, 데이터 서버가 발급한 issueId) */
@Embeddable
public class EconomicIssueId implements Serializable {

    @Column(name = "dataset_version_id", nullable = false)
    private Long datasetVersionId;

    @Column(name = "issue_id", nullable = false)
    private Long issueId;

    protected EconomicIssueId() {
    }

    public EconomicIssueId(Long datasetVersionId, Long issueId) {
        this.datasetVersionId = datasetVersionId;
        this.issueId = issueId;
    }

    public Long getDatasetVersionId() {
        return datasetVersionId;
    }

    public Long getIssueId() {
        return issueId;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) {
            return true;
        }
        if (!(o instanceof EconomicIssueId that)) {
            return false;
        }
        return Objects.equals(datasetVersionId, that.datasetVersionId) && Objects.equals(issueId, that.issueId);
    }

    @Override
    public int hashCode() {
        return Objects.hash(datasetVersionId, issueId);
    }
}
