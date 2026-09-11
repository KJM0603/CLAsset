package com.classet.issue.importer;

import com.classet.issue.entity.IssueDatasetVersion;
import com.classet.issue.entity.IssueImportAttempt;
import com.classet.issue.importer.IssueImportException.Code;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * 활성화 명령 (v8 9.5 4·5항). 트랜잭션 본체는 {@link IssueDatasetActivator}, 이 서비스는 결과가 확정된 뒤
 * 성공·실패를 {@code issue_import_attempt}에 남긴다. 반입과 마찬가지로 실패 원인 코드가 감사 기록에 남는다.
 */
@Service
public class IssueActivationService {

    private static final Logger log = LoggerFactory.getLogger(IssueActivationService.class);

    static final String OUTCOME_ACTIVATED = "ACTIVATED";
    static final String OUTCOME_ALREADY_ACTIVE = "ALREADY_ACTIVE";

    private final IssueDatasetActivator activator;
    private final IssueImportAttemptRecorder attempts;

    public IssueActivationService(IssueDatasetActivator activator, IssueImportAttemptRecorder attempts) {
        this.activator = activator;
        this.attempts = attempts;
    }

    /**
     * @return 활성화된 버전. 이미 활성이면 변경 없이 그대로 반환
     * @throws IssueImportException {@code VERSION_NOT_FOUND}, {@code ACTIVATION_FAILED}. 시도 기록은 이미 남긴 상태
     */
    public IssueDatasetVersion activate(String datasetVersion) {
        return activate(IssueDatasetVersion.KIND_ECONOMIC_ISSUES, datasetVersion);
    }

    public IssueDatasetVersion activate(String datasetKind, String datasetVersion) {
        Instant startedAt = Instant.now();
        try {
            IssueDatasetActivator.Activated result = activator.activate(datasetKind, datasetVersion, startedAt);
            String outcome = result.changed() ? OUTCOME_ACTIVATED : OUTCOME_ALREADY_ACTIVE;
            String detail = result.changed()
                    ? "이전 활성: " + (result.previousVersion() == null ? "없음" : result.previousVersion())
                    : "이미 활성 상태";
            record(datasetKind, datasetVersion, IssueImportAttempt.Status.ACTIVATED, outcome, startedAt, detail);
            log.info("[issue-activate] {} {} ({})", outcome, datasetVersion, detail);
            return result.version();
        } catch (RuntimeException e) {
            IssueImportException failure = e instanceof IssueImportException ie
                    ? ie
                    : new IssueImportException(Code.ACTIVATION_FAILED, "활성화 중 예기치 않은 오류: " + e, e);
            record(datasetKind, datasetVersion, IssueImportAttempt.Status.FAILED, failure.code().name(), startedAt,
                    failure.getMessage());
            log.error("[issue-activate] FAILED {} version={} : {}", failure.code(), datasetVersion, failure.getMessage(),
                    failure == e ? null : e);
            throw failure;
        }
    }

    private void record(String kind, String version, IssueImportAttempt.Status status, String outcome,
                        Instant startedAt, String detail) {
        try {
            attempts.record(kind, version, status, outcome, null, null, startedAt, detail);
        } catch (RuntimeException e) {
            log.error("[issue-activate] 감사 기록 실패 (결과 {} {} 는 유효): {}", status, version, e.toString());
        }
    }
}
