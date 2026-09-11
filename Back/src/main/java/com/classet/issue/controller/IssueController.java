package com.classet.issue.controller;

import com.classet.issue.dto.IssueDetailResponse;
import com.classet.issue.service.IssueDetailService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/issues")
public class IssueController {

    private final IssueDetailService service;

    public IssueController(IssueDetailService service) {
        this.service = service;
    }

    @GetMapping("/{issueId}")
    public IssueDetailResponse detail(@PathVariable long issueId,
                                      @RequestParam(required = false) String issueDataVersion) {
        return service.get(issueId, issueDataVersion);
    }
}
