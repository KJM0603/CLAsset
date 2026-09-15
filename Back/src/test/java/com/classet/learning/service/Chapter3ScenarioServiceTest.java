package com.classet.learning.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.classet.global.exception.BusinessException;
import com.classet.learning.dto.Chapter3ScenarioResponse;
import com.classet.learning.exception.LearningErrorCode;
import com.classet.learning.scenario.store.Chapter3ScenarioStore;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDate;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;

class Chapter3ScenarioServiceTest {

    private Chapter3ScenarioService service;

    @BeforeEach
    void setUp() {
        Chapter3ScenarioStore store = new Chapter3ScenarioStore(
                new ObjectMapper().findAndRegisterModules(),
                new ClassPathResource("data/learning/chapter3-scenarios.json"));
        service = new Chapter3ScenarioService(store);
    }

    @Test
    void returnsScenarioOneAndMapsEveryPublicField() {
        Chapter3ScenarioResponse response = service.getScenario("SCENARIO_01");

        assertThat(response.scenarioId()).isEqualTo("SCENARIO_01");
        assertThat(response.title()).isEqualTo("코로나 시대, 네 번의 선택");
        assertThat(response.decisionDate()).isEqualTo(LocalDate.of(2020, 2, 18));
        assertThat(response.decisionPoint()).isEqualTo("MARKET_CLOSE");
        assertThat(response.decisionPointLabel()).isEqualTo("2020년 2월 18일 장 마감");
        assertThat(response.investmentPeriod().startDate()).isEqualTo(LocalDate.of(2020, 2, 19));
        assertThat(response.investmentPeriod().endDate()).isEqualTo(LocalDate.of(2020, 3, 23));
        assertThat(response.totalAmount()).isEqualTo(10_000_000L);
        assertThat(response.currency()).isEqualTo("KRW");
        assertThat(response.concepts()).containsExactly("주식 변동성", "ETF와 단일종목", "분산", "최대 낙폭");
        assertThat(response.introduction()).isNotBlank();
        assertThat(response.economicIssues()).hasSize(3);
        assertThat(response.economicIssues().getFirst().title()).isEqualTo("국제적 감염병 비상사태 선언");
        assertThat(response.marketConditions()).hasSize(4);
        assertThat(response.investmentPolicy().investmentMethod()).isEqualTo("LUMP_SUM");
        assertThat(response.investmentPolicy().investmentMethodLabel()).isEqualTo("시작일 일시 투자");
        assertThat(response.investmentPolicy().holdingMethod()).isEqualTo("BUY_AND_HOLD");
        assertThat(response.investmentPolicy().holdingMethodLabel()).isEqualTo("매수 후 보유");
        assertThat(response.investmentPolicy().rebalancing()).isFalse();
        assertThat(response.investmentPolicy().allowedAssetTypes())
                .containsExactly("ETF", "STOCK", "BOND", "GOLD", "CASH");
        assertThat(response.allocationRules().amountUnit()).isEqualTo(10_000L);
        assertThat(response.allocationRules().minimumSecurityAmount()).isEqualTo(10_000L);
        assertThat(response.allocationRules().maximumSecurityCount()).isNull();
        assertThat(response.allocationRules().duplicateCodeAllowed()).isFalse();
        assertThat(response.allocationRules().zeroAmountSecurityIncluded()).isFalse();
        assertThat(response.allocationRules().requiredTotalAmount()).isEqualTo(10_000_000L);
    }

    @Test
    void rejectsUnknownScenario() {
        assertThatThrownBy(() -> service.getScenario("UNKNOWN"))
                .isInstanceOf(BusinessException.class)
                .satisfies(exception -> assertThat(((BusinessException) exception).getErrorCode())
                        .isEqualTo(LearningErrorCode.LEARNING_SCENARIO_NOT_FOUND));
    }
}
