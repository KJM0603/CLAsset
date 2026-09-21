package com.classet.engine.api;

import java.time.LocalDate;
import java.util.List;

/**
 * 한 실행의 리밸런싱 요약 (계산 정책 v1.3 §4-2).
 *
 * @param dates    리밸런싱이 실제로 실행된 거래일. 없음 정책이거나 기간이 주기보다 짧으면 빈 목록
 * @param turnover 누적 매매금액(원). 리밸런싱마다 자산군별 |변동액| 합의 절반을 누적한 뒤 원 단위 반올림.
 *                 "돈을 넣지 않았는데 무엇을 샀나"를 화면에서 설명하기 위한 값이다
 */
public record RebalanceSummary(List<LocalDate> dates, long turnover) {

    private static final RebalanceSummary NONE = new RebalanceSummary(List.of(), 0L);

    public RebalanceSummary {
        dates = dates == null ? List.of() : List.copyOf(dates);
        if (turnover < 0) {
            throw new IllegalArgumentException("누적 매매금액은 0원 이상이어야 합니다: " + turnover);
        }
    }

    /** 리밸런싱이 없는 실행. */
    public static RebalanceSummary none() {
        return NONE;
    }

    /** 실행 횟수. */
    public int count() {
        return dates.size();
    }
}
