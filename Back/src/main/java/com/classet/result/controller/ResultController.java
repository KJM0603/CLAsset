package com.classet.result.controller;

import com.classet.result.dto.ExecutionResultResponse;
import com.classet.result.dto.ResultComparisonResponse;
import com.classet.result.dto.ResultGraphResponse;
import com.classet.result.dto.SavePortfolioRequest;
import com.classet.result.dto.SavePortfolioResponse;
import com.classet.result.service.ResultService;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** API v6 Result 조회, 비교, 그래프 및 보관함 저장 엔드포인트다. */
@RestController
@RequestMapping("/api/result")
public class ResultController {

    private final ResultService resultService;

    public ResultController(ResultService resultService) {
        this.resultService = resultService;
    }

    @GetMapping("/load")
    public ExecutionResultResponse load(
            @AuthenticationPrincipal Long userId,
            @RequestParam Long portfolioId) {
        return resultService.load(portfolioId, userId);
    }

    @GetMapping("/comparison")
    public ResultComparisonResponse comparison(
            @AuthenticationPrincipal Long userId,
            @RequestParam Long portfolioId) {
        return resultService.comparison(portfolioId, userId);
    }

    @GetMapping("/graph")
    public ResultGraphResponse graph(
            @AuthenticationPrincipal Long userId,
            @RequestParam Long portfolioId) {
        return resultService.graph(portfolioId, userId);
    }

    @PutMapping("/save")
    public SavePortfolioResponse save(
            @AuthenticationPrincipal Long userId,
            @Valid @RequestBody SavePortfolioRequest request) {
        return resultService.save(request, userId);
    }
}
