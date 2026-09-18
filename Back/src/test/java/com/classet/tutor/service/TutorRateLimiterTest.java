package com.classet.tutor.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.classet.global.exception.BusinessException;
import com.classet.tutor.config.TutorProperties;
import com.classet.tutor.exception.TutorErrorCode;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

class TutorRateLimiterTest {

    private final MutableClock clock = new MutableClock(Instant.parse("2026-09-18T03:00:00Z"));

    @Test
    void limitsCallsPerUserPerKoreanDay() {
        TutorRateLimiter limiter = limiter(2, 100, 3);
        limiter.acquire(1L).close();
        limiter.acquire(1L).close();

        assertThatThrownBy(() -> limiter.acquire(1L)).satisfies(error -> assertCode(error, TutorErrorCode.TUTOR_RATE_LIMITED));
        limiter.acquire(2L).close();

        clock.instant = Instant.parse("2026-09-18T15:00:00Z"); // 한국 시간 9월 19일 0시
        limiter.acquire(1L).close();
    }

    @Test
    void limitsCallsForEveryoneTogether() {
        TutorRateLimiter limiter = limiter(10, 2, 3);
        limiter.acquire(1L).close();
        limiter.acquire(2L).close();

        assertThatThrownBy(() -> limiter.acquire(3L)).satisfies(error -> assertCode(error, TutorErrorCode.TUTOR_RATE_LIMITED));
    }

    @Test
    void rejectsASecondRequestFromTheSameUserWhileTheFirstRuns() {
        TutorRateLimiter limiter = limiter(10, 100, 3);
        TutorRateLimiter.Permit first = limiter.acquire(1L);

        assertThatThrownBy(() -> limiter.acquire(1L)).satisfies(error -> assertCode(error, TutorErrorCode.TUTOR_RATE_LIMITED));
        first.close();
        limiter.acquire(1L).close();
    }

    @Test
    void isBusyWhenEverySlotIsTakenAndClosingTwiceFreesOnlyOne() {
        TutorRateLimiter limiter = limiter(10, 100, 1);
        TutorRateLimiter.Permit first = limiter.acquire(1L);

        assertThatThrownBy(() -> limiter.acquire(2L)).satisfies(error -> assertCode(error, TutorErrorCode.TUTOR_BUSY));
        first.close();
        first.close();
        TutorRateLimiter.Permit second = limiter.acquire(2L);
        assertThatThrownBy(() -> limiter.acquire(3L)).satisfies(error -> assertCode(error, TutorErrorCode.TUTOR_BUSY));
        second.close();
    }

    private TutorRateLimiter limiter(int userDaily, int globalDaily, int maxConcurrent) {
        TutorProperties properties = new TutorProperties(true, "m", "minimal", "tutor-v1", 1000,
                new TutorProperties.Gms("http://127.0.0.1:1/v1", "key", Duration.ofSeconds(1), Duration.ofSeconds(1)),
                new TutorProperties.Limits(userDaily, globalDaily, maxConcurrent));
        return new TutorRateLimiter(properties, clock);
    }

    private static void assertCode(Throwable error, TutorErrorCode expected) {
        assertThat(error).isInstanceOf(BusinessException.class);
        assertThat(((BusinessException) error).getErrorCode()).isEqualTo(expected);
    }

    private static final class MutableClock extends Clock {

        private Instant instant;

        private MutableClock(Instant instant) {
            this.instant = instant;
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return Clock.fixed(instant, zone);
        }

        @Override
        public Instant instant() {
            return instant;
        }
    }
}
