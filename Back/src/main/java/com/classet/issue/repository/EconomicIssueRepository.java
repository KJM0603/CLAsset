package com.classet.issue.repository;

import com.classet.issue.entity.EconomicIssue;
import com.classet.issue.entity.EconomicIssueId;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface EconomicIssueRepository extends JpaRepository<EconomicIssue, EconomicIssueId> {

    List<EconomicIssue> findByIdDatasetVersionIdOrderByIdIssueIdAsc(Long datasetVersionId);

    long countByIdDatasetVersionId(Long datasetVersionId);

    Optional<EconomicIssue> findByIdDatasetVersionIdAndIdIssueIdAndPublicationStatus(
            Long datasetVersionId, Long issueId, String publicationStatus);

    /**
     * 구간과 하루 이상 겹치는 게시 이슈 (API v6 7.5 매칭 후보). 정렬·3건 제한은 엔진 {@code IssueMatcher}가 한다.
     * idx_economic_issue_version_dates를 탄다.
     */
    @Query("""
            select i from EconomicIssue i
            where i.id.datasetVersionId = :versionId
              and i.publicationStatus = 'PUBLISHED'
              and i.eventStartDate <= :intervalEnd
              and i.eventEndDate >= :intervalStart
            order by i.id.issueId asc
            """)
    List<EconomicIssue> findPublishedOverlapping(@Param("versionId") Long versionId,
                                                 @Param("intervalStart") LocalDate intervalStart,
                                                 @Param("intervalEnd") LocalDate intervalEnd);
}
