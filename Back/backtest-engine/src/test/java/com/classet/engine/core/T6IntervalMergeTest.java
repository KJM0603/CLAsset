package com.classet.engine.core;

import com.classet.engine.api.IntervalType;
import com.classet.engine.core.IntervalMerger.Candidate;
import com.classet.engine.core.IntervalMerger.Merged;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** T6: 구간 병합 — 하루라도 겹치면 합집합, types 집계 (계산 정책 §5) */
class T6IntervalMergeTest {

    @Test
    @DisplayName("T6: 겹치는 두 구간은 병합, 떨어진 구간은 유지")
    void overlappingIntervalsMerge() {
        List<Merged> out = IntervalMerger.merge(List.of(
                new Candidate(IntervalType.MDD, 10, 15),
                new Candidate(IntervalType.DOWN20, 5, 12),
                new Candidate(IntervalType.UP20, 20, 29)
        ));
        assertEquals(2, out.size());
        assertEquals(List.of(IntervalType.MDD, IntervalType.DOWN20), out.get(0).types());
        assertEquals(5, out.get(0).start());
        assertEquals(15, out.get(0).end());
        assertEquals(List.of(IntervalType.UP20), out.get(1).types());
        assertEquals(20, out.get(1).start());
        assertEquals(29, out.get(1).end());
    }

    @Test
    @DisplayName("T6: 연쇄로 겹치면 세 구간이 하나로 병합된다")
    void chainMergeCollapsesToOne() {
        List<Merged> out = IntervalMerger.merge(List.of(
                new Candidate(IntervalType.MDD, 10, 15),
                new Candidate(IntervalType.DOWN20, 14, 22),
                new Candidate(IntervalType.UP20, 22, 28)
        ));
        assertEquals(1, out.size());
        assertEquals(List.of(IntervalType.MDD, IntervalType.DOWN20, IntervalType.UP20), out.get(0).types());
        assertEquals(10, out.get(0).start());
        assertEquals(28, out.get(0).end());
    }

    @Test
    @DisplayName("T6: 경계가 하루 차이로 떨어져 있으면 병합하지 않는다")
    void adjacentButNotOverlappingStaysSeparate() {
        List<Merged> out = IntervalMerger.merge(List.of(
                new Candidate(IntervalType.MDD, 0, 5),
                new Candidate(IntervalType.UP20, 6, 10)
        ));
        assertEquals(2, out.size());
    }
}
