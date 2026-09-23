package com.classet.result.service;

import com.classet.result.dto.CalculationPolicyResponse;
import com.classet.result.dto.ResultVersionResponse;
import com.classet.result.entity.Result;
import java.math.BigDecimal;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import static org.assertj.core.api.Assertions.*;

class CalculationPolicyTest {
    private final ResultResponseAssembler assembler = new ResultResponseAssembler();

    @Test void legacyVersionLabelsCannotProvePolicy() {
        var result = result();
        assertThat(assembler.assembleVersions(result).calculationPolicy().status()).isEqualTo("UNKNOWN");
        assertThat(new ResultVersionResponse("TOTAL_RETURN", "v1.3", null).calculationPolicy().status())
                .isEqualTo("UNKNOWN");
        assertThat(CalculationPolicyResponse.fromId("future-policy").status()).isEqualTo("UNKNOWN");
    }

    @Test void recordedPolicyIsSharedBySummaryAndDetailWithoutClaimingInputBasis() {
        var result = result();
        result.recordCalculationPolicy(CalculationPolicyResponse.ENGINE_V1);
        var policy = assembler.assembleSummary(result, java.util.List.of()).versions().calculationPolicy();
        assertThat(policy.status()).isEqualTo("RECORDED");
        assertThat(policy.details()).anyMatch(s -> s.contains("별도로 차감하지"));
        assertThat(policy.limit()).contains("이미 반영됐는지는 별도 확인", "단정할 수 없어요");
        assertThat(assembler.assembleDetail(result, java.util.List.of()).versions().calculationPolicy()).isEqualTo(policy);
    }

    @Test void cannotRewritePolicyOrBackfillPersistedLegacyEntity() {
        var fresh = result();
        fresh.recordCalculationPolicy(CalculationPolicyResponse.ENGINE_V1);
        assertThatThrownBy(() -> fresh.recordCalculationPolicy("another")).isInstanceOf(IllegalStateException.class);
        var legacy = result();
        ReflectionTestUtils.setField(legacy, "id", 1L);
        assertThatThrownBy(() -> legacy.recordCalculationPolicy(CalculationPolicyResponse.ENGINE_V1))
                .isInstanceOf(IllegalStateException.class);
    }

    private Result result() {
        return new Result(1L, LocalDate.of(2020, 1, 1), LocalDate.of(2025, 1, 1),
                100L, BigDecimal.ZERO, BigDecimal.ZERO, 1, "TOTAL_RETURN", "v1.3", null);
    }
}
