package com.classet.tutor.learning;

import com.classet.learning.dto.Chapter3BacktestRequest;
import com.classet.learning.dto.Chapter3BacktestResponse;
import com.classet.learning.service.Chapter3BacktestService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/tutor/learning")
@RequiredArgsConstructor
public class LearningTutorController {
    private final LearningTutorService learningTutorService;
    private final Chapter3BacktestService backtestService;
    private final LearningTutorResultStore resultStore;

    @GetMapping("/capabilities")
    public Capabilities capabilities() { return new Capabilities(learningTutorService.available()); }

    @PostMapping("/turns")
    public LearningTutorService.Reply turn(@AuthenticationPrincipal Long userId,
                                           @Valid @RequestBody LearningTutorRequest request) {
        return learningTutorService.turn(userId, request);
    }

    /** Backtest remains usable with AI disabled. Existing non-tutor endpoint remains compatible. */
    @PostMapping("/backtests/{scenarioId}")
    public Execution run(@AuthenticationPrincipal Long userId, @PathVariable String scenarioId,
                         @Valid @RequestBody Chapter3BacktestRequest request) {
        learningTutorService.requireUnlocked(userId, 3);
        var execution = backtestService.run(scenarioId, request);
        String token = learningTutorService.available() ? resultStore.put(userId, execution) : null;
        return new Execution(execution, token);
    }

    public record Capabilities(boolean tutorAvailable) {}
    public record Execution(Chapter3BacktestResponse execution, String tutorToken) {}
}
