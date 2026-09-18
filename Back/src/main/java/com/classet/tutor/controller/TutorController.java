package com.classet.tutor.controller;

import com.classet.tutor.dto.TutorTurnRequest;
import com.classet.tutor.dto.TutorTurnResponse;
import com.classet.tutor.service.TutorService;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** AI 결과 해석 튜터 한 턴 엔드포인트다. 대화는 저장하지 않는다. */
@RestController
@RequestMapping("/api/tutor")
public class TutorController {

    private final TutorService tutorService;

    public TutorController(TutorService tutorService) {
        this.tutorService = tutorService;
    }

    @PostMapping("/turns")
    public TutorTurnResponse turn(
            @AuthenticationPrincipal Long userId,
            @Valid @RequestBody TutorTurnRequest request) {
        return tutorService.turn(userId, request);
    }
}
