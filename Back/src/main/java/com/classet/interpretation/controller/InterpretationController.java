package com.classet.interpretation.controller;

import com.classet.interpretation.dto.ResultInterpretationResponse;
import com.classet.interpretation.service.InterpretationService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 저장된 실행 결과의 해석(계산 사실·개념 설명·한계·성찰 질문) 조회 엔드포인트다. */
@RestController
@RequestMapping("/api/result")
public class InterpretationController {

    private final InterpretationService interpretationService;

    public InterpretationController(InterpretationService interpretationService) {
        this.interpretationService = interpretationService;
    }

    @GetMapping("/interpretation")
    public ResultInterpretationResponse interpretation(
            @AuthenticationPrincipal Long userId,
            @RequestParam Long portfolioId) {
        return interpretationService.interpret(portfolioId, userId);
    }
}
