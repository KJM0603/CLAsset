package com.classet.issue.importer;

import com.classet.issue.entity.IssueImportAttempt;
import com.classet.issue.repository.IssueImportAttemptRepository;
import java.time.Instant;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 반입 시도를 적재 트랜잭션과 분리된 트랜잭션으로 기록한다.
 * 적재가 롤백돼도 실패 원인과 재시도 시각이 남아야 하기 때문이다 (9.5 5항).
 */
@Component
public class IssueImportAttemptRecorder {

    private final IssueImportAttemptRepository attempts;

    public IssueImportAttemptRecorder(IssueImportAttemptRepository attempts) {
        this.attempts = attempts;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public IssueImportAttempt record(String datasetKind, String datasetVersion, IssueImportAttempt.Status status,
                                     String outcomeCode, String manifestSha256, String bundlePath,
                                     Instant startedAt, String detail) {
        return attempts.save(new IssueImportAttempt(datasetKind, datasetVersion, status, outcomeCode,
                manifestSha256, bundlePath, startedAt, Instant.now(), truncate(detail)));
    }

    private static String truncate(String detail) {
        if (detail == null) {
            return null;
        }
        return detail.length() > 4000 ? detail.substring(0, 4000) : detail;
    }
}
