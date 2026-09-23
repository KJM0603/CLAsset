package com.classet.tutor.learning;

import com.classet.global.exception.BusinessException;
import com.classet.learning.dto.Chapter3BacktestResponse;
import com.classet.tutor.exception.TutorErrorCode;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;

/** Small, user-bound, expiring snapshots. No graphs, security identifiers, or conversation text. */
@Component
public class LearningTutorResultStore {
    private static final Duration TTL = Duration.ofMinutes(30);
    private final Clock clock;
    private final Map<String, Snapshot> entries = new LinkedHashMap<>();

    public LearningTutorResultStore(Clock clock) { this.clock = clock; }

    public synchronized String put(Long userId, Chapter3BacktestResponse response) {
        prune();
        while (entries.values().stream().filter(s -> s.userId().equals(userId)).count() >= 5) {
            String oldest = entries.entrySet().stream().filter(e -> e.getValue().userId().equals(userId))
                    .findFirst().orElseThrow().getKey();
            entries.remove(oldest);
        }
        while (entries.size() >= 1000) entries.remove(entries.keySet().iterator().next());
        String token = UUID.randomUUID().toString();
        entries.put(token, new Snapshot(userId, response.scenario().scenarioId(), response.result(),
                clock.instant().plus(TTL)));
        return token;
    }

    public synchronized Snapshot get(Long userId, String scenarioId, String token) {
        prune();
        Snapshot snapshot = entries.get(token);
        if (snapshot == null || !snapshot.userId().equals(userId) || !snapshot.scenarioId().equals(scenarioId)) {
            throw new BusinessException(TutorErrorCode.TUTOR_CONTEXT_EXPIRED);
        }
        return snapshot;
    }

    private void prune() { entries.values().removeIf(s -> !clock.instant().isBefore(s.expiresAt())); }

    public record Snapshot(Long userId, String scenarioId, Chapter3BacktestResponse.ResultResponse result,
                           Instant expiresAt) {}
}
