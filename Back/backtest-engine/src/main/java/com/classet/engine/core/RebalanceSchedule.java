package com.classet.engine.core;

import com.classet.engine.api.RebalancingPolicy;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * 리밸런싱 실행일 규칙 (계산 정책 v1.3 §4-2).
 *
 * <p>실행일 = 실제 계산 시작일({@code axis.get(0)}) + k × 주기(개월), k ≥ 1 이상인 첫 거래일.
 * 시작일 당일과 종료일 당일은 제외한다 — 시작일은 매수 당일이고 종료일은 팔고 바로 끝나므로 의미가 없다.
 * 달력 연초·분기초가 아니라 시작일 기준인 이유: 사용자가 시작일을 자유롭게 고르므로 횟수가 기간 ÷ 주기로
 * 예측 가능해야 하고, 1월 1일 시작 1년 요청에서 연 리밸런싱이 0회가 되는 혼란을 피한다.
 *
 * <p>순수 달력 산술이라 가격 데이터가 필요 없다. 호스트(그래프 API)가 저장된 날짜 축으로 실행일을 재계산할 때도
 * 이 함수를 쓴다.
 */
public final class RebalanceSchedule {

    private RebalanceSchedule() {
    }

    /**
     * @param axis   오름차순 거래일 축 (길이 ≥ 2)
     * @param policy 리밸런싱 정책
     * @return 실행일의 축 인덱스(오름차순, 0과 마지막 인덱스 제외). 없음 정책이면 빈 배열
     */
    public static int[] indices(List<LocalDate> axis, RebalancingPolicy policy) {
        if (policy == null || policy.isNone() || axis.size() < 3) {
            return new int[0];
        }
        LocalDate start = axis.get(0);
        LocalDate last = axis.get(axis.size() - 1);
        List<Integer> out = new ArrayList<>();
        for (long k = 1; ; k++) {
            LocalDate target = start.plusMonths(k * policy.months());
            if (!target.isBefore(last)) {
                break; // 종료일 당일 이후는 실행하지 않는다
            }
            int idx = firstIndexOnOrAfter(axis, target);
            if (idx >= axis.size() - 1) {
                break;
            }
            if (idx > 0 && (out.isEmpty() || out.get(out.size() - 1) != idx)) {
                out.add(idx);
            }
        }
        int[] result = new int[out.size()];
        for (int i = 0; i < result.length; i++) result[i] = out.get(i);
        return result;
    }

    /** {@link #indices}를 날짜 목록으로. */
    public static List<LocalDate> dates(List<LocalDate> axis, RebalancingPolicy policy) {
        int[] idx = indices(axis, policy);
        if (idx.length == 0) return List.of();
        List<LocalDate> out = new ArrayList<>(idx.length);
        for (int i : idx) out.add(axis.get(i));
        return Collections.unmodifiableList(out);
    }

    /** {@code target} 이상인 첫 원소의 인덱스 (이진 탐색). 없으면 axis.size(). */
    private static int firstIndexOnOrAfter(List<LocalDate> axis, LocalDate target) {
        int lo = 0;
        int hi = axis.size();
        while (lo < hi) {
            int mid = (lo + hi) >>> 1;
            if (axis.get(mid).isBefore(target)) {
                lo = mid + 1;
            } else {
                hi = mid;
            }
        }
        return lo;
    }
}
