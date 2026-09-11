package com.classet.result.entity;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ResultTest {

    @Test
    void issueDataVersionIsNullableAndCanBePinnedOnlyOnce() {
        Result result = new Result(
                1L, LocalDate.of(2020, 1, 2), LocalDate.of(2024, 12, 31),
                13_200_000L, new BigDecimal("0.32000000"), new BigDecimal("-0.18600000"),
                1234, "financial-v1", "calculation-v1", null);

        assertThat(result.getIssueDataVersion()).isNull();
        assertThat(result.getMatchingPolicyVersion()).isEqualTo("DATE_OVERLAP_V1");

        result.pinIssueDataVersion("issues-v1");
        result.pinIssueDataVersion("issues-v1");

        assertThat(result.getIssueDataVersion()).isEqualTo("issues-v1");
        assertThatThrownBy(() -> result.pinIssueDataVersion("issues-v2"))
                .isInstanceOf(IllegalStateException.class);
        assertThat(result.getIssueDataVersion()).isEqualTo("issues-v1");
    }
}
