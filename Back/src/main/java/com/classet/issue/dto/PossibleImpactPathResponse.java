package com.classet.issue.dto;

/** 자산군별 영향 가능 경로. 방향성을 주장하지 않는다. */
public record PossibleImpactPathResponse(String type, String text) {
}
