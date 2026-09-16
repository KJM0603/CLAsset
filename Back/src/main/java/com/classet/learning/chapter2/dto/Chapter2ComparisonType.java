package com.classet.learning.chapter2.dto;

import java.util.List;

/**
 * Chapter 2 배분 실습의 비교 유형. 코드와 이름은 API 명세서 5.6 Chapter 3 백테스트의
 * "고정 비교 전략"과 같은 값을 쓴다. 두 챕터에서 같은 유형을 같은 이름으로 읽게 하기 위함이다.
 *
 * <p>MINE 은 사용자가 정한 배분이라 고정 비중이 없다. 비교 유형 넷만 서버 고정값을 가진다.
 */
public enum Chapter2ComparisonType {

    MINE("내 배분", null),
    CONSERVATIVE("안정추구형", Chapter2Allocation.of(10, 50, 10, 30)),
    MODERATE("위험중립형", Chapter2Allocation.of(30, 40, 10, 20)),
    GROWTH("적극투자형", Chapter2Allocation.of(50, 30, 10, 10)),
    AGGRESSIVE("공격투자형", Chapter2Allocation.of(70, 20, 5, 5));

    private static final List<Chapter2ComparisonType> COMPARISONS =
            List.of(CONSERVATIVE, MODERATE, GROWTH, AGGRESSIVE);

    private final String label;
    private final Chapter2Allocation allocation;

    Chapter2ComparisonType(String label, Chapter2Allocation allocation) {
        this.label = label;
        this.allocation = allocation;
    }

    /** 응답에 싣는 유형 이름. 화면 문구가 아니라 유형의 정본 이름이다. */
    public String label() {
        return label;
    }

    /** 서버 고정 비중. MINE 에는 없다. */
    public Chapter2Allocation allocation() {
        if (allocation == null) {
            throw new IllegalStateException(name() + " 에는 고정 비중이 없습니다.");
        }
        return allocation;
    }

    /** 응답에 들어가는 비교 유형 넷. 순서가 곧 응답 순서다. */
    public static List<Chapter2ComparisonType> comparisons() {
        return COMPARISONS;
    }
}
