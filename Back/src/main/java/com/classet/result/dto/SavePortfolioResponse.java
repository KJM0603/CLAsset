package com.classet.result.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.OffsetDateTime;

/**
 * 기존 Portfolio를 보관함에 등록한 결과다.
 *
 * <p>savedAt은 DB의 절대 시점을 UTC 오프셋이 포함된 날짜·시각으로 반환한다.
 *
 * @param portfolioId 저장 처리한 Portfolio ID
 * @param title 저장한 전략명
 * @param isSaved 처리 후 보관함 노출 상태, 저장 성공 시 true
 * @param savedAt 보관함 저장 시각
 */
public record SavePortfolioResponse(
        Long portfolioId,
        String title,
        @JsonProperty("isSaved") boolean isSaved,
        OffsetDateTime savedAt
) {
}
