package com.classet.issue.repository;

import com.classet.issue.entity.IssueImportAttempt;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface IssueImportAttemptRepository extends JpaRepository<IssueImportAttempt, Long> {

    List<IssueImportAttempt> findByDatasetVersionOrderByStartedAtAsc(String datasetVersion);
}
