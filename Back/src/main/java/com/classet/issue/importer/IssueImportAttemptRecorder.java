package com.classet.issue.importer;

import com.classet.issue.entity.IssueImportAttempt;
import com.classet.issue.repository.IssueImportAttemptRepository;
import java.time.Instant;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 반입·활성화 시도를 본 작업 트랜잭션과 분리된 트랜잭션으로 기록한다.
 * 적재가 롤백돼도 실패 원인과 재시도 시각이 남아야 하기 때문이다 (v8 9.5 5항).
 */
@Component
public class IssueImportAttemptRecorder {

    private static final int BUNDLE_PATH_MAX = 1000;
    private static final int DETAIL_MAX = 4000;

    private final IssueImportAttemptRepository attempts;

    public IssueImportAttemptRecorder(IssueImportAttemptRepository attempts) {
        this.attempts = attempts;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public IssueImportAttempt record(String datasetKind, String datasetVersion, IssueImportAttempt.Status status,
                                     String outcomeCode, String manifestSha256, String bundlePath,
                                     Instant startedAt, String detail) {
        return attempts.save(new IssueImportAttempt(datasetKind, datasetVersion, status, outcomeCode,
                manifestSha256, truncate(bundlePath, BUNDLE_PATH_MAX), startedAt, Instant.now(),
                truncate(detail, DETAIL_MAX)));
    }

    private static String truncate(String value, int max) {
        if (value == null) {
            return null;
        }
        return value.length() > max ? value.substring(0, max) : value;
    }
}
