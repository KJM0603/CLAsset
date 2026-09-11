package com.classet.archive.controller;

import com.classet.archive.dto.ArchiveDeleteResponse;
import com.classet.archive.dto.ArchiveDetailResponse;
import com.classet.archive.dto.ArchiveListResponse;
import com.classet.archive.dto.ArchiveLoadResponse;
import com.classet.archive.service.ArchiveService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 저장한 리허설 전략의 목록, 설정, 상세 결과와 보관함 제외 API를 제공한다. */
@RestController
@RequestMapping("/api/archive")
public class ArchiveController {

    private final ArchiveService archiveService;

    public ArchiveController(ArchiveService archiveService) {
        this.archiveService = archiveService;
    }

    @GetMapping("/list")
    public ArchiveListResponse list(@AuthenticationPrincipal Long userId) {
        return archiveService.list(userId);
    }

    @GetMapping("/load")
    public ArchiveLoadResponse load(
            @AuthenticationPrincipal Long userId,
            @RequestParam Long portfolioId) {
        return archiveService.load(portfolioId, userId);
    }

    @GetMapping("/detail")
    public ArchiveDetailResponse detail(
            @AuthenticationPrincipal Long userId,
            @RequestParam Long portfolioId) {
        return archiveService.detail(portfolioId, userId);
    }

    @PutMapping("/delete")
    public ArchiveDeleteResponse delete(
            @AuthenticationPrincipal Long userId,
            @RequestParam Long portfolioId) {
        return archiveService.delete(portfolioId, userId);
    }
}
