package com.classet.tutor.service;

import com.classet.global.exception.BusinessException;
import com.classet.tutor.config.TutorProperties;
import com.classet.tutor.exception.TutorErrorCode;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Semaphore;
import org.springframework.stereotype.Component;

/**
 * 메모리 기반 LLM 호출 한도. 백엔드 한 대를 전제로 한다(재기동하면 초기화).
 *
 * <p>사용자당·전체 하루(한국 시간) 호출 수, 동시 호출 수, 같은 사용자의 겹친 요청을 막는다. 한도에 걸려도
 * 결과 화면과 결정적 해석은 그대로 동작한다.
 */
@Component
public class TutorRateLimiter {

    private static final ZoneId KST = ZoneId.of("Asia/Seoul");

    private final int userDaily;
    private final int globalDaily;
    private final Semaphore concurrency;
    private final Clock clock;
    private final Map<Long, Integer> userCounts = new HashMap<>();
    private final Set<Long> inFlight = new HashSet<>();
    private int globalCount;
    private LocalDate day;

    public TutorRateLimiter(TutorProperties properties, Clock clock) {
        this.userDaily = properties.limits().userDaily();
        this.globalDaily = properties.limits().globalDaily();
        this.concurrency = new Semaphore(properties.limits().maxConcurrent());
        this.clock = clock;
    }

    /** 호출 한 번을 예약한다. 끝나면 반드시 {@link Permit#close()}로 돌려준다. */
    public Permit acquire(Long userId) {
        synchronized (this) {
            rollOverDay();
            if (inFlight.contains(userId)
                    || userCounts.getOrDefault(userId, 0) >= userDaily
                    || globalCount >= globalDaily) {
                throw new BusinessException(TutorErrorCode.TUTOR_RATE_LIMITED);
            }
            if (!concurrency.tryAcquire()) {
                throw new BusinessException(TutorErrorCode.TUTOR_BUSY);
            }
            inFlight.add(userId);
            userCounts.merge(userId, 1, Integer::sum);
            globalCount++;
        }
        return () -> release(userId);
    }

    private synchronized void release(Long userId) {
        if (inFlight.remove(userId)) {
            concurrency.release();
        }
    }

    private void rollOverDay() {
        LocalDate today = LocalDate.now(clock.withZone(KST));
        if (!today.equals(day)) {
            day = today;
            userCounts.clear();
            globalCount = 0;
        }
    }

    /** 예약한 호출. try-with-resources 로 쓴다. */
    @FunctionalInterface
    public interface Permit extends AutoCloseable {
        @Override
        void close();
    }
}
