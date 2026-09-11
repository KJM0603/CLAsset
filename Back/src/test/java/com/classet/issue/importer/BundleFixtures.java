package com.classet.issue.importer;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.function.Consumer;

/**
 * 테스트용 묶음 생성 도우미.
 *
 * <p>레포의 AI 픽스처는 Windows 체크아웃(core.autocrlf)에서 CRLF로 바뀌어 manifest의 해시와 어긋난다.
 * 그래서 파일을 그대로 쓰지 않고 LF로 되돌려 임시 디렉터리에 복사한다. 변형 묶음은 내용을 바꾼 뒤
 * 해시·크기를 다시 계산해 "형식은 유효하지만 내용이 다른" 묶음을 만든다.
 */
final class BundleFixtures {

    static final Path AI_FIXTURE_V2 = Path.of("..", "AI", "fixtures", "handoff", "bundles", "fixture-handoff.v2");
    static final Path AI_FIXTURE_V1 = Path.of("..", "AI", "fixtures", "handoff", "bundles", "fixture-handoff.v1");

    private static final ObjectMapper MAPPER = new ObjectMapper();

    private BundleFixtures() {
    }

    /** 레포 픽스처를 LF로 정규화해 {@code target}에 복사한다 */
    static Path copyNormalized(Path source, Path target) {
        try {
            Files.createDirectories(target);
            for (String name : new String[]{HandoffBundle.MANIFEST, HandoffBundle.MANIFEST_SHA256, HandoffBundle.ISSUES}) {
                String text = Files.readString(source.resolve(name), StandardCharsets.UTF_8).replace("\r\n", "\n");
                Files.writeString(target.resolve(name), text, StandardCharsets.UTF_8);
            }
            return target;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** v2 픽스처 사본 */
    static Path fixtureV2(Path target) {
        return copyNormalized(AI_FIXTURE_V2, target);
    }

    /**
     * v2 픽스처를 읽어 manifest·issues를 변형한 뒤 해시·크기를 다시 맞춰 유효한 묶음으로 쓴다.
     *
     * @param mutateManifest manifest 변형(파일 해시·크기는 이후 덮어씀). null 가능
     * @param mutateIssues issues 변형. null 가능
     */
    static Path derived(Path target, Consumer<ObjectNode> mutateManifest, Consumer<ObjectNode> mutateIssues) {
        try {
            ObjectNode manifest = (ObjectNode) MAPPER.readTree(
                    Files.readString(AI_FIXTURE_V2.resolve(HandoffBundle.MANIFEST), StandardCharsets.UTF_8));
            ObjectNode issues = (ObjectNode) MAPPER.readTree(
                    Files.readString(AI_FIXTURE_V2.resolve(HandoffBundle.ISSUES), StandardCharsets.UTF_8));
            if (mutateManifest != null) {
                mutateManifest.accept(manifest);
            }
            if (mutateIssues != null) {
                mutateIssues.accept(issues);
            }
            return write(target, manifest, issues, true);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /**
     * 묶음을 파일로 쓴다.
     *
     * @param fixChecksums true면 manifest.files[0]과 manifest.sha256을 실제 바이트로 다시 계산한다.
     *                     false면 manifest에 적힌 값을 그대로 두어 체크섬 불일치 묶음을 만든다
     */
    static Path write(Path target, ObjectNode manifest, JsonNode issues, boolean fixChecksums) {
        try {
            Files.createDirectories(target);
            byte[] issuesBytes = MAPPER.writerWithDefaultPrettyPrinter().writeValueAsBytes(issues);
            if (fixChecksums) {
                ObjectNode file = (ObjectNode) manifest.get("files").get(0);
                file.put("bytes", issuesBytes.length);
                file.put("sha256", HandoffBundle.sha256Hex(issuesBytes));
            }
            byte[] manifestBytes = MAPPER.writerWithDefaultPrettyPrinter().writeValueAsBytes(manifest);
            Files.write(target.resolve(HandoffBundle.ISSUES), issuesBytes);
            Files.write(target.resolve(HandoffBundle.MANIFEST), manifestBytes);
            Files.writeString(target.resolve(HandoffBundle.MANIFEST_SHA256),
                    fixChecksums ? HandoffBundle.sha256Hex(manifestBytes) + "\n" : "0".repeat(64) + "\n",
                    StandardCharsets.UTF_8);
            return target;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    static ObjectNode readJson(Path file) {
        try {
            return (ObjectNode) MAPPER.readTree(Files.readString(file, StandardCharsets.UTF_8));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
