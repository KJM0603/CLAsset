package com.classet.issue.importer;

import com.classet.issue.entity.IssueDatasetVersion;
import com.classet.issue.entity.IssueImportAttempt;
import java.nio.file.Path;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * 경제 이슈 묶음 반입 (API v6 9.5). 읽기 → 검증 → 한 트랜잭션 적재 → 시도 기록.
 *
 * <p>트랜잭션 경계는 {@link IssueDatasetWriter}(적재)와 {@link IssueImportAttemptRecorder}(감사, REQUIRES_NEW)에
 * 있고 이 서비스는 트랜잭션을 열지 않는다. 그래야 적재가 실패해도 감사 기록이 남는다.
 */
@Service
public class IssueImportService {

    private static final Logger log = LoggerFactory.getLogger(IssueImportService.class);

    /** 반입 결과 */
    public record ImportResult(IssueImportAttempt.Status status, IssueDatasetVersion version) {
        public String datasetVersion() {
            return version.getDatasetVersion();
        }
    }

    private final HandoffBundleValidator validator;
    private final IssueDatasetWriter writer;
    private final IssueImportAttemptRecorder attempts;

    public IssueImportService(HandoffBundleValidator validator, IssueDatasetWriter writer,
                              IssueImportAttemptRecorder attempts) {
        this.validator = validator;
        this.writer = writer;
        this.attempts = attempts;
    }

    /**
     * @param directory 묶음 디렉터리
     * @param allowSynthetic 테스트 픽스처 허용 여부. 운영은 false
     * @return IMPORTED(새 버전 적재) 또는 NOOP(같은 버전·같은 바이트)
     * @throws IssueImportException 검증·적재 실패. 시도 기록은 이미 남긴 상태
     */
    public ImportResult importBundle(Path directory, boolean allowSynthetic) {
        Instant startedAt = Instant.now();
        String kind = null;
        String version = null;
        String manifestSha = null;
        try {
            HandoffBundle bundle = HandoffBundle.read(directory);
            manifestSha = bundle.manifestSha256();
            ParsedBundle parsed = validator.validate(bundle, allowSynthetic);
            kind = parsed.datasetKind();
            version = parsed.datasetVersion();

            IssueDatasetWriter.Written written = writer.write(parsed, startedAt);
            IssueImportAttempt.Status status = written.outcome() == IssueDatasetWriter.Outcome.IMPORTED
                    ? IssueImportAttempt.Status.IMPORTED : IssueImportAttempt.Status.NOOP;
            attempts.record(kind, version, status, status.name(), manifestSha, directory.toString(), startedAt,
                    status == IssueImportAttempt.Status.IMPORTED
                            ? parsed.issueNodes().size() + "건 적재" : "같은 버전·같은 바이트 재시도");
            log.info("[issue-import] {} {} ({}건, coverage {}~{}, synthetic={})", status, version,
                    parsed.issueNodes().size(), parsed.coverageStart(), parsed.coverageEnd(), parsed.synthetic());
            return new ImportResult(status, written.version());
        } catch (IssueImportException e) {
            attempts.record(kind, version, IssueImportAttempt.Status.FAILED, e.code().name(), manifestSha,
                    directory == null ? null : directory.toString(), startedAt, e.getMessage());
            log.error("[issue-import] FAILED {} version={} : {}", e.code(), version, e.getMessage());
            throw e;
        } catch (RuntimeException e) {
            attempts.record(kind, version, IssueImportAttempt.Status.FAILED,
                    IssueImportException.Code.PERSISTENCE_FAILED.name(), manifestSha,
                    directory == null ? null : directory.toString(), startedAt, e.toString());
            log.error("[issue-import] FAILED PERSISTENCE_FAILED version={}", version, e);
            throw new IssueImportException(IssueImportException.Code.PERSISTENCE_FAILED, "적재 중 예기치 않은 오류", e);
        }
    }
}
