package com.classet.issue.importer;

import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class HandoffBundleTest {

    @TempDir
    Path temp;

    @Test
    void issues_파일이_상한을_넘으면_메모리에_읽기_전에_거절한다() throws IOException {
        Files.writeString(temp.resolve(HandoffBundle.MANIFEST), "{}");
        Files.writeString(temp.resolve(HandoffBundle.MANIFEST_SHA256), "0".repeat(64));
        Path issues = temp.resolve(HandoffBundle.ISSUES);
        try (RandomAccessFile file = new RandomAccessFile(issues.toFile(), "rw")) {
            file.setLength(HandoffBundle.MAX_ISSUES_BYTES + 1);
        }

        assertThatThrownBy(() -> HandoffBundle.read(temp))
                .isInstanceOf(IssueImportException.class)
                .extracting(e -> ((IssueImportException) e).code())
                .isEqualTo(IssueImportException.Code.BUNDLE_LAYOUT_INVALID);
    }

    @Test
    void 세_항목의_이름이_맞아도_일반_파일이_아니면_거절한다() throws IOException {
        Files.writeString(temp.resolve(HandoffBundle.MANIFEST), "{}");
        Files.writeString(temp.resolve(HandoffBundle.MANIFEST_SHA256), "0".repeat(64));
        Files.createDirectory(temp.resolve(HandoffBundle.ISSUES));

        assertThatThrownBy(() -> HandoffBundle.read(temp))
                .isInstanceOf(IssueImportException.class)
                .extracting(e -> ((IssueImportException) e).code())
                .isEqualTo(IssueImportException.Code.BUNDLE_LAYOUT_INVALID);
    }
}
