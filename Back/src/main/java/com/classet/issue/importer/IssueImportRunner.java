package com.classet.issue.importer;

import com.classet.issue.entity.IssueDatasetVersion;
import java.nio.file.Path;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.ExitCodeGenerator;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * {@code issue-import} 프로필 전용 일회성 명령. 웹 서버를 띄우지 않고({@code application-issue-import.yml})
 * 반입·활성화를 수행한 뒤 종료한다. 성공 exit 0, 실패 exit 1. 일반 API 서버 기동 시에는 등록되지 않는다.
 *
 * <p>옵션 조합: {@code path}(반입), {@code path + activate-after-import}(반입 후 그 버전 활성화),
 * {@code activate-version}(기존 버전 활성화). {@code activate-after-import}와 {@code activate-version}을 함께 주면
 * 방금 반입한 버전이 곧바로 다른 버전에 대체되는 모호한 실행이라 거절한다.
 */
@Component
@Profile("issue-import")
public class IssueImportRunner implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(IssueImportRunner.class);

    private final IssueImportProperties properties;
    private final IssueImportService importService;
    private final IssueActivationService activationService;

    public IssueImportRunner(IssueImportProperties properties, IssueImportService importService,
                             IssueActivationService activationService) {
        this.properties = properties;
        this.importService = importService;
        this.activationService = activationService;
    }

    @Override
    public void run(ApplicationArguments args) {
        if (!properties.hasImport() && !properties.hasActivation()) {
            throw new CommandFailed("issue-import.path 또는 issue-import.activate-version 중 하나는 필요합니다");
        }
        if (properties.activateAfterImport() && properties.hasActivation()) {
            throw new CommandFailed("issue-import.activate-after-import와 issue-import.activate-version은 함께 쓸 수 없습니다. "
                    + "반입한 버전을 활성화하려면 activate-after-import만, 다른 버전을 활성화하려면 activate-version만 지정하세요");
        }
        if (properties.activateAfterImport() && !properties.hasImport()) {
            throw new CommandFailed("issue-import.activate-after-import는 issue-import.path와 함께 써야 합니다");
        }
        try {
            if (properties.hasImport()) {
                IssueImportService.ImportResult result =
                        importService.importBundle(Path.of(properties.path()), properties.allowSynthetic());
                log.info("[issue-import] 결과 {} version={}", result.status(), result.datasetVersion());
                if (properties.activateAfterImport()) {
                    IssueDatasetVersion v = activationService.activate(result.datasetVersion());
                    log.info("[issue-import] 활성화 {} status={}", v.getDatasetVersion(), v.getStatus());
                }
            }
            if (properties.hasActivation()) {
                IssueDatasetVersion v = activationService.activate(properties.activateVersion());
                log.info("[issue-import] 활성화 {} status={}", v.getDatasetVersion(), v.getStatus());
            }
        } catch (IssueImportException e) {
            throw new CommandFailed(e.code() + ": " + e.getMessage(), e);
        } catch (RuntimeException e) {
            // 서비스가 모든 실패를 IssueImportException으로 감싸지만, 그래도 새는 예외가 있으면 exit 1로 끝낸다
            throw new CommandFailed("예기치 않은 오류: " + e, e);
        }
    }

    /** exit code 1로 종료시키는 실패. 원인은 이미 로그와 issue_import_attempt에 남아 있다 */
    static final class CommandFailed extends RuntimeException implements ExitCodeGenerator {
        CommandFailed(String message) {
            super(message);
        }

        CommandFailed(String message, Throwable cause) {
            super(message, cause);
        }

        @Override
        public int getExitCode() {
            return 1;
        }
    }
}
