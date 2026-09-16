package com.classet.issue.importer;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Stream;

/**
 * 전달 디렉터리의 세 파일 원본 바이트. 검증은 이 바이트 그대로 한다(줄바꿈 변환 등 어떤 정규화도 하지 않는다).
 *
 * <p>읽기 전에 파일 종류(심볼릭 링크 아님·일반 파일)와 크기 상한을 확인한다. 잘못 놓인 대용량 파일이
 * 검증도 하기 전에 프로세스를 OOM으로 죽이지 않게 하려는 것이다. issues.json 상한은 manifest 스키마의
 * {@code files[].bytes maximum}(50,000,000)과 같다.
 *
 * @param directory 묶음 디렉터리
 * @param manifestBytes {@code manifest.json}
 * @param manifestSha256File {@code manifest.sha256} 내용(공백·BOM 제거, 소문자). "해시" 또는 "해시  파일명" 형식 모두 허용
 * @param issuesBytes {@code issues.json}
 */
public record HandoffBundle(Path directory, byte[] manifestBytes, String manifestSha256File, byte[] issuesBytes) {

    public static final String MANIFEST = "manifest.json";
    public static final String MANIFEST_SHA256 = "manifest.sha256";
    public static final String ISSUES = "issues.json";

    /** 파일별 크기 상한(바이트). issues.json은 manifest 스키마 files[].bytes maximum과 동일 */
    static final long MAX_ISSUES_BYTES = 50_000_000L;
    static final long MAX_MANIFEST_BYTES = 1_000_000L;
    static final long MAX_SHA256_FILE_BYTES = 1_024L;

    private static final Map<String, Long> MAX_BYTES = Map.of(
            MANIFEST, MAX_MANIFEST_BYTES,
            MANIFEST_SHA256, MAX_SHA256_FILE_BYTES,
            ISSUES, MAX_ISSUES_BYTES);
    private static final Set<String> EXPECTED_FILES = MAX_BYTES.keySet();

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
                    "묶음은 정확히 " + new TreeSet<>(EXPECTED_FILES) + " 세 파일이어야 합니다. 실제: " + names);
        }
        for (String name : EXPECTED_FILES) {
            checkRegularFileWithinLimit(directory.resolve(name), MAX_BYTES.get(name));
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

    private static void checkRegularFileWithinLimit(Path file, long maxBytes) {
        if (!Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS)) {
            throw new IssueImportException(IssueImportException.Code.BUNDLE_LAYOUT_INVALID,
                    file.getFileName() + " 은 일반 파일이어야 합니다(심볼릭 링크·디렉터리 불가)");
        }
        long size;
        try {
            size = Files.size(file);
        } catch (IOException e) {
            throw new IssueImportException(IssueImportException.Code.BUNDLE_LAYOUT_INVALID,
                    file.getFileName() + " 크기를 읽을 수 없습니다", e);
        }
        if (size > maxBytes) {
            throw new IssueImportException(IssueImportException.Code.BUNDLE_LAYOUT_INVALID,
                    file.getFileName() + " 크기 " + size + "B 가 상한 " + maxBytes + "B 를 넘습니다");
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
