package com.classet.issue.repository;

import com.classet.issue.entity.IssueDatasetStatus;
import com.classet.issue.entity.IssueDatasetVersion;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface IssueDatasetVersionRepository extends JpaRepository<IssueDatasetVersion, Long> {

    Optional<IssueDatasetVersion> findByDatasetKindAndDatasetVersion(String datasetKind, String datasetVersion);

    /** 종류별 활성 버전. 부분 유니크 인덱스가 최대 1건을 보장한다 */
    Optional<IssueDatasetVersion> findByDatasetKindAndStatus(String datasetKind, IssueDatasetStatus status);

    /**
     * 현재 활성 경제 이슈 버전. Result 생성 시 {@code issue_data_version} 고정에 쓴다
     * (없으면 NULL로 두고 7.5 최초 조회에서 고정, API v6 1.7).
     */
    default Optional<IssueDatasetVersion> findActiveEconomicIssues() {
        return findByDatasetKindAndStatus(IssueDatasetVersion.KIND_ECONOMIC_ISSUES, IssueDatasetStatus.ACTIVE);
    }
}
