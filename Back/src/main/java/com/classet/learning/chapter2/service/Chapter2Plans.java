package com.classet.learning.chapter2.service;

import com.classet.learning.chapter2.dto.Chapter2Allocation;
import java.util.List;

/**
 * 비교안 A·B 의 고정 배분. 프론트 Chapter 2 비교 화면(115)의 값과 같다.
 * 사용자 배분(mine)과 함께 같은 기간·같은 규칙으로 계산되며, 응답 순서는 mine → a → b 로 고정한다.
 */
final class Chapter2Plans {

    static final String MINE = "mine";

    record FixedPlan(String key, Chapter2Allocation allocation) {
    }

    static final List<FixedPlan> COMPARISONS = List.of(
            new FixedPlan("a", Chapter2Allocation.of(70, 15, 5, 10)),
            new FixedPlan("b", Chapter2Allocation.of(25, 45, 10, 20)));

    private Chapter2Plans() {
    }
}
