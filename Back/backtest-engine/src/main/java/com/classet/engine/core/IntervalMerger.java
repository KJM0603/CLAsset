package com.classet.engine.core;

import com.classet.engine.api.IntervalType;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.List;

/**
 * 주요 변동 구간 병합 (계산 정책 §5).
 * 후보 구간(MDD·DOWN20·UP20)이 하루라도 겹치면 합집합으로 병합하고 types에 유형을 모은다.
 * 후보가 최대 3개이므로 병합 결과도 최대 3개다.
 */
public final class IntervalMerger {

    private IntervalMerger() {
    }

    /** 인덱스 기준 후보 구간 */
    public record Candidate(IntervalType type, int start, int end) {
    }

    /** 병합된 구간. types는 enum 선언 순서로 정렬된다. */
    public record Merged(List<IntervalType> types, int start, int end) {
    }

    public static List<Merged> merge(List<Candidate> candidates) {
        if (candidates.isEmpty()) return List.of();
        List<Candidate> sorted = new ArrayList<>(candidates);
        sorted.sort(Comparator.comparingInt(Candidate::start).thenComparingInt(Candidate::end));

        List<Merged> out = new ArrayList<>();
        EnumSet<IntervalType> types = EnumSet.of(sorted.get(0).type());
        int start = sorted.get(0).start();
        int end = sorted.get(0).end();
        for (int i = 1; i < sorted.size(); i++) {
            Candidate c = sorted.get(i);
            if (c.start() <= end) { // 하루라도 겹침 (정렬돼 있으므로 c.start ≥ start)
                end = Math.max(end, c.end());
                types.add(c.type());
            } else {
                out.add(new Merged(List.copyOf(types), start, end));
                types = EnumSet.of(c.type());
                start = c.start();
                end = c.end();
            }
        }
        out.add(new Merged(List.copyOf(types), start, end));
        return out;
    }
}
