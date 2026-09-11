package com.classet.issue.importer;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Stream;

/**
 * 전달 디렉터리의 세 파일 원본 바이트. 검증은 이 바이트 그대로 한다(줄바꿈 변환 등 어떤 정규화도 하지 않는다).
 *
 * @param directory 묶음 디렉터리
 * @param manifestBytes {@code manifest.json}
 * @param manifestSha256File {@code manifest.sha256} 내용(공백 제거). "해시" 또는 "해시  파일명" 형식 모두 허용
 * @param issuesBytes {@code issues.json}
 */
public record HandoffBundle(Path directory, byte[] manifestBytes, String manifestSha256File, byte[] issuesBytes) {

    public static final String MANIFEST = "manifest.json";
    public static final String MANIFEST_SHA256 = "manifest.sha256";
    public static final String ISSUES = "issues.json";
    private static final Set<String> EXPECTED_FILES = Set.of(MANIFEST, MANIFEST_SHA256, ISSUES);

    /**
     * 디렉터리에 정확히 세 파일만 있어야 읽는다 (HANDOFF_CONTRACT 4절 1단계).
     *
     * @throws IssueImportException {@code BUNDLE_LAYOUT_INVALID}
     */
    public static HandoffBundle read(Path directory) {
        if (directory == null || !Files.isDirectory(directory)) {
            throw new IssueImportException(IssueImportException.Code.BUNDLE_LAYOUT_INVALID,
                    "묶음 디렉터리가 없습니다: " + directory);
        }
        Set<String> names = new TreeSet<>();
        try (Stream<Path> entries = Files.list(directory)) {
            entries.forEach(p -> names.add(p.getFileName().toString()));
        } catch (IOException e) {
            throw new IssueImportException(IssueImportException.Code.BUNDLE_LAYOUT_INVALID,
                    "묶음 디렉터리를 읽을 수 없습니다: " + directory, e);
        }
        if (!names.equals(EXPECTED_FILES)) {
            throw new IssueImportException(IssueImportException.Code.BUNDLE_LAYOUT_INVALID,
                    "묶음은 정확히 " + EXPECTED_FILES + " 세 파일이어야 합니다. 실제: " + names);
        }
        try {
            String shaText = Files.readString(directory.resolve(MANIFEST_SHA256), StandardCharsets.UTF_8);
            // Windows 도구가 붙이는 UTF-8 BOM은 trim()이 지우지 못한다
            if (shaText.startsWith("﻿")) {
                shaText = shaText.substring(1);
            }
            shaText = shaText.trim();
            // "해시  manifest.json" 형식(sha256sum 출력)도 받는다
            int space = shaText.indexOf(' ');
            if (space > 0) {
                shaText = shaText.substring(0, space);
            }
            return new HandoffBundle(directory,
                    Files.readAllBytes(directory.resolve(MANIFEST)),
                    shaText.toLowerCase(),
                    Files.readAllBytes(directory.resolve(ISSUES)));
        } catch (IOException e) {
            throw new IssueImportException(IssueImportException.Code.BUNDLE_LAYOUT_INVALID,
                    "묶음 파일을 읽을 수 없습니다: " + directory, e);
        }
    }

    public String manifestSha256() {
        return sha256Hex(manifestBytes);
    }

    public String issuesSha256() {
        return sha256Hex(issuesBytes);
    }

    static String sha256Hex(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256을 사용할 수 없습니다", e);
        }
    }
}
