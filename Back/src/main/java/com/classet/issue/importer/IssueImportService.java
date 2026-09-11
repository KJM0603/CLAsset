package com.classet.issue.importer;

import com.classet.issue.entity.IssueDatasetVersion;
import com.classet.issue.entity.IssueImportAttempt;
import com.classet.issue.importer.IssueImportException.Code;
import java.nio.file.Path;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;

/**
 * 경제 이슈 묶음 반입 (API v8 9.5). 읽기 → 검증 → 한 트랜잭션 적재 → 시도 기록.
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
        String path = directory == null ? null : directory.toString();
        String kind = null;
        String version = null;
        String manifestSha = null;
        try {
            HandoffBundle bundle = HandoffBundle.read(directory);
            manifestSha = bundle.manifestSha256();
            ParsedBundle parsed = validator.validate(bundle, allowSynthetic);
            kind = parsed.datasetKind();
            version = parsed.datasetVersion();

            IssueDatasetWriter.Written written = writeOrClassify(parsed, startedAt);
            IssueImportAttempt.Status status = written.outcome() == IssueDatasetWriter.Outcome.IMPORTED
                    ? IssueImportAttempt.Status.IMPORTED : IssueImportAttempt.Status.NOOP;
            record(kind, version, status, status.name(), manifestSha, path, startedAt,
                    status == IssueImportAttempt.Status.IMPORTED
                            ? parsed.issueNodes().size() + "건 적재" : "같은 버전·같은 바이트 재시도");
            log.info("[issue-import] {} {} ({}건, coverage {}~{}, synthetic={})", status, version,
                    parsed.issueNodes().size(), parsed.coverageStart(), parsed.coverageEnd(), parsed.synthetic());
            return new ImportResult(status, written.version());
        } catch (RuntimeException e) {
            IssueImportException failure = e instanceof IssueImportException ie
                    ? ie
                    : new IssueImportException(Code.PERSISTENCE_FAILED, "적재 중 예기치 않은 오류: " + e, e);
            // 검증 도중 실패해도 manifest를 읽었다면 예외가 식별자를 갖고 있다
            failure.withDataset(kind, version);
            record(failure.datasetKind(), failure.datasetVersion(), IssueImportAttempt.Status.FAILED,
                    failure.code().name(), manifestSha, path, startedAt, failure.getMessage());
            log.error("[issue-import] FAILED {} version={} : {}", failure.code(), failure.datasetVersion(),
                    failure.getMessage(), failure == e ? null : e);
            throw failure;
        }
    }

    /** 동시 반입으로 유니크 제약에 걸리면 이미 들어간 행과 다시 비교한다 (같은 바이트면 NOOP) */
    private IssueDatasetWriter.Written writeOrClassify(ParsedBundle parsed, Instant startedAt) {
        try {
            return writer.write(parsed, startedAt);
        } catch (DataIntegrityViolationException e) {
            log.warn("[issue-import] {} 적재 중 제약 위반 — 동시 반입으로 보고 기존 행과 재비교합니다", parsed.datasetVersion());
            return writer.classifyExisting(parsed);
        }
    }

    /** 감사 기록 실패가 본 결과를 덮어쓰지 않도록 여기서 삼킨다(로그만). 반입 자체는 이미 확정된 상태다 */
    private void record(String kind, String version, IssueImportAttempt.Status status, String outcome,
                        String manifestSha, String path, Instant startedAt, String detail) {
        try {
            attempts.record(kind, version, status, outcome, manifestSha, path, startedAt, detail);
        } catch (RuntimeException e) {
            log.error("[issue-import] 감사 기록 실패 (결과 {} {} 는 유효): {}", status, version, e.toString());
        }
    }
}
