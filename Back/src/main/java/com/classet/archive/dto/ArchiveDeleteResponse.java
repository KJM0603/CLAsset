package com.classet.archive.dto;

import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * 전략을 보관함에서 제외한 뒤의 노출 상태를 반환한다.
 *
 * <p>보관함 제외는 isSaved 변경이며 Portfolio와 Result의 물리 삭제를 뜻하지 않는다.
 *
 * @param portfolioId 보관함에서 제외한 Portfolio ID
 * @param isSaved 처리 후 보관함 노출 상태, 제외 성공 시 false
 */
public record ArchiveDeleteResponse(
        Long portfolioId,
        @JsonProperty("isSaved") boolean isSaved
) {
}
