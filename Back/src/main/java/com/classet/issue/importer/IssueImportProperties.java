package com.classet.issue.importer;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * 반입 명령 옵션. {@code issue-import} 프로필로 실행할 때 커맨드라인 인자로 준다.
 *
 * <pre>
 * java -jar app.jar --spring.profiles.active=prod,issue-import --issue-import.path=/data/issues/issues-2026.09.17-1
 * java -jar app.jar --spring.profiles.active=prod,issue-import --issue-import.activate-version=issues-2026.09.17-1
 * </pre>
 *
 * @param path 반입할 묶음 디렉터리(manifest.json·manifest.sha256·issues.json). 없으면 반입하지 않는다
 * @param allowSynthetic {@code manifest.synthetic=true}(테스트 픽스처) 반입 허용. 운영 기본값 false
 * @param activateAfterImport 반입 성공 직후 그 버전을 활성화. 기본은 반입과 활성화를 분리한다(9.5)
 * @param activateVersion 활성화할 기존 버전. 반입과 독립적으로 실행 가능
 */
@ConfigurationProperties(prefix = "issue-import")
public record IssueImportProperties(
        String path,
        @DefaultValue("false") boolean allowSynthetic,
        @DefaultValue("false") boolean activateAfterImport,
        String activateVersion
) {
    public boolean hasImport() {
        return path != null && !path.isBlank();
    }

    public boolean hasActivation() {
        return activateVersion != null && !activateVersion.isBlank();
    }
}
