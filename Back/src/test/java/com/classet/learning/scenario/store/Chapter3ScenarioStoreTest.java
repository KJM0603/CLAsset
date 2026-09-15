package com.classet.learning.scenario.store;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.classet.learning.exception.LearningContentDataException;
import com.classet.learning.scenario.model.Chapter3Scenario;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;

class Chapter3ScenarioStoreTest {

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();

    @Test
    void loadsScenarioOneWithDatesAmountsPoliciesAndAllocationRules() {
        Chapter3ScenarioStore store = new Chapter3ScenarioStore(
                objectMapper,
                new ClassPathResource("data/learning/chapter3-scenarios.json"));

        Chapter3Scenario scenario = store.findScenario("SCENARIO_01");

        assertThat(scenario).isNotNull();
        assertThat(scenario.decisionDate()).isEqualTo(LocalDate.of(2020, 2, 18));
        assertThat(scenario.investmentPeriod().startDate()).isEqualTo(LocalDate.of(2020, 2, 19));
        assertThat(scenario.investmentPeriod().endDate()).isEqualTo(LocalDate.of(2020, 3, 23));
        assertThat(scenario.totalAmount()).isEqualTo(10_000_000L);
        assertThat(scenario.investmentPolicy().investmentMethod()).isEqualTo("LUMP_SUM");
        assertThat(scenario.investmentPolicy().holdingMethod()).isEqualTo("BUY_AND_HOLD");
        assertThat(scenario.investmentPolicy().rebalancing()).isFalse();
        assertThat(scenario.investmentPolicy().allowedAssetTypes())
                .containsExactly("ETF", "STOCK", "BOND", "GOLD", "CASH");
        assertThat(scenario.allocationRules().amountUnit()).isEqualTo(10_000L);
        assertThat(scenario.allocationRules().minimumSecurityAmount()).isEqualTo(10_000L);
        assertThat(scenario.allocationRules().maximumSecurityCount()).isNull();
        assertThat(scenario.allocationRules().duplicateCodeAllowed()).isFalse();
        assertThat(scenario.allocationRules().zeroAmountSecurityIncluded()).isFalse();
        assertThat(scenario.allocationRules().requiredTotalAmount()).isEqualTo(10_000_000L);
    }

    @Test
    void rejectsMalformedJsonAsStaticDataError() {
        assertThatThrownBy(() -> store("{"))
                .isInstanceOf(LearningContentDataException.class)
                .hasMessageContaining("읽을 수 없습니다");
    }

    @Test
    void rejectsMissingRequiredFieldAsStaticDataError() {
        String scenarioWithoutTitle = validScenario().replace("\"title\":\"title\",", "");

        assertThatThrownBy(() -> store(catalog(scenarioWithoutTitle)))
                .isInstanceOf(LearningContentDataException.class)
                .hasMessageContaining("읽을 수 없습니다");
    }

    @Test
    void rejectsUnknownFieldAsStaticDataError() {
        String scenarioWithUnknownField = validScenario()
                .replace("\"title\":\"title\",", "\"title\":\"title\",\"articleUrl\":\"https://example.com\",");

        assertThatThrownBy(() -> store(catalog(scenarioWithUnknownField)))
                .isInstanceOf(LearningContentDataException.class)
                .hasMessageContaining("읽을 수 없습니다");
    }

    @Test
    void rejectsDuplicateScenarioId() {
        assertThatThrownBy(() -> store(catalog(validScenario() + "," + validScenario())))
                .isInstanceOf(LearningContentDataException.class)
                .hasMessageContaining("ID가 중복되었습니다");
    }

    @Test
    void rejectsInvalidInvestmentPeriod() {
        String invalidPeriod = validScenario()
                .replace("\"startDate\":\"2020-02-19\"", "\"startDate\":\"2020-03-24\"");

        assertThatThrownBy(() -> store(catalog(invalidPeriod)))
                .isInstanceOf(LearningContentDataException.class)
                .hasMessageContaining("투자 기간이 올바르지 않습니다");
    }

    private Chapter3ScenarioStore store(String json) {
        return new Chapter3ScenarioStore(objectMapper, resource(json));
    }

    private ByteArrayResource resource(String json) {
        return new ByteArrayResource(json.getBytes(StandardCharsets.UTF_8), "scenarios.json");
    }

    private String catalog(String scenarios) {
        return "{\"scenarios\":[" + scenarios + "]}";
    }

    private String validScenario() {
        return """
                {
                  "scenarioId":"SCENARIO_01",
                  "title":"title",
                  "decisionDate":"2020-02-18",
                  "decisionPoint":"MARKET_CLOSE",
                  "decisionPointLabel":"label",
                  "investmentPeriod":{"startDate":"2020-02-19","endDate":"2020-03-23"},
                  "totalAmount":10000000,
                  "currency":"KRW",
                  "concepts":["concept"],
                  "introduction":"introduction",
                  "economicIssues":[{"title":"issue","description":"description"}],
                  "marketConditions":["condition"],
                  "investmentPolicy":{
                    "investmentMethod":"LUMP_SUM",
                    "investmentMethodLabel":"method label",
                    "holdingMethod":"BUY_AND_HOLD",
                    "holdingMethodLabel":"holding label",
                    "rebalancing":false,
                    "allowedAssetTypes":["ETF"]
                  },
                  "allocationRules":{
                    "amountUnit":10000,
                    "minimumSecurityAmount":10000,
                    "maximumSecurityCount":null,
                    "duplicateCodeAllowed":false,
                    "zeroAmountSecurityIncluded":false,
                    "requiredTotalAmount":10000000
                  }
                }
                """;
    }
}
