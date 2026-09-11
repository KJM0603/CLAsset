package com.classet.result.controller;

import com.classet.result.dto.ResultIssuesResponse;
import com.classet.result.service.ResultIssueService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/result")
public class ResultIssueController {

    private final ResultIssueService service;

    public ResultIssueController(ResultIssueService service) {
        this.service = service;
    }

    @GetMapping("/issues")
    public ResultIssuesResponse issues(@AuthenticationPrincipal Long userId,
                                       @RequestParam Long portfolioId) {
        return service.get(userId, portfolioId);
    }
}
