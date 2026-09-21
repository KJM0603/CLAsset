package com.classet.result.dto;

import com.classet.archive.dto.ArchiveDeleteResponse;
import com.classet.archive.dto.ArchiveDetailResponse;
import com.classet.archive.dto.ArchiveListResponse;
import com.classet.archive.dto.ArchiveLoadResponse;
import com.classet.interpretation.dto.ResultInterpretationResponse;
import com.classet.rehearsal.dto.AssetResponse;
import com.classet.rehearsal.dto.BacktestRequest;
import com.classet.rehearsal.dto.PortfolioAssetResponse;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.skyscreamer.jsonassert.JSONAssert;
import org.skyscreamer.jsonassert.JSONCompareMode;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.json.JsonTest;
import org.springframework.core.io.ClassPathResource;
import org.springframework.test.context.ActiveProfiles;

import static org.assertj.core.api.Assertions.assertThat;

@ActiveProfiles("test")
@JsonTest
class ApiV6ResponseContractTest {

    @Autowired
    private ObjectMapper objectMapper;

    @ParameterizedTest
    @MethodSource("contracts")
    void roundTripsV6FixturesWithExactlyTheDocumentedFields(String fixture, Class<?> type) throws Exception {
        String json = fixture(fixture);
        Object response = objectMapper.readValue(json, type);
        JSONAssert.assertEquals(json, objectMapper.writeValueAsString(response), JSONCompareMode.STRICT);
    }

    static Stream<Arguments> contracts() {
        return Stream.of(
                Arguments.of("backtest-request", BacktestRequest.class),
                Arguments.of("execution-result-response", ExecutionResultResponse.class),
                Arguments.of("result-comparison-response", ResultComparisonResponse.class),
                Arguments.of("save-portfolio-request", SavePortfolioRequest.class),
                Arguments.of("save-portfolio-response", SavePortfolioResponse.class),
                Arguments.of("result-graph-response", ResultGraphResponse.class),
                Arguments.of("archive-list-response", ArchiveListResponse.class),
                Arguments.of("archive-load-response", ArchiveLoadResponse.class),
                Arguments.of("archive-detail-response", ArchiveDetailResponse.class),
                Arguments.of("archive-delete-response", ArchiveDeleteResponse.class),
                Arguments.of("available-assets-response", AssetResponse[].class),
                Arguments.of("result-interpretation-response", ResultInterpretationResponse.class)
        );
    }

    @Test
    void executionAndArchiveKeepTheirDifferentIdLocations() throws Exception {
        var execution = objectMapper.readTree(objectMapper.writeValueAsString(objectMapper.readValue(
                fixture("execution-result-response"), ExecutionResultResponse.class)));
        var archive = objectMapper.readTree(objectMapper.writeValueAsString(objectMapper.readValue(
                fixture("archive-detail-response"), ArchiveDetailResponse.class)));
        assertThat(execution.path("resultId").asLong()).isEqualTo(1);
        assertThat(execution.path("result").has("resultId")).isFalse();
        assertThat(archive.path("result").path("resultId").asLong()).isEqualTo(1);
        assertThat(archive.path("portfolio").path("portfolioId").asLong()).isEqualTo(1);
    }

    @Test
    void preservesAmountsRatesAndMultipleIntervalTypesWithoutRounding() throws Exception {
        var asset = new IntervalAssetResponse(AssetRatioResponse.Type.STOCK,
                new BigDecimal("0.12345678"), new BigDecimal("-0.87654321"), new BigDecimal("-0.10821520"));
        var interval = new ResultIntervalResponse(1L,
                List.of(ResultIntervalResponse.Type.MDD, ResultIntervalResponse.Type.DOWN20),
                LocalDate.of(2020, 2, 19), LocalDate.of(2020, 3, 23),
                new BigDecimal("-0.12345678"), List.of(asset));
        var restored = objectMapper.readValue(objectMapper.writeValueAsString(interval), ResultIntervalResponse.class);
        assertThat(restored).isEqualTo(interval);
        var graph = new ResultGraphResponse(1L, 1L, "KRW", LocalDate.of(2020, 1, 1),
                LocalDate.of(2020, 1, 1), List.of(new ResultGraphResponse.Point(LocalDate.of(2020, 1, 1), Long.MAX_VALUE)));
        assertThat(objectMapper.readValue(objectMapper.writeValueAsString(graph), ResultGraphResponse.class))
                .isEqualTo(graph);
    }

    @Test
    void omitsOnlyOptionalAssetLabelsAndKeepsUnknownReturnsAsNull() throws Exception {
        var bond = new PortfolioAssetResponse(PortfolioAssetResponse.Type.BOND, null, null, 0L);
        var bondJson = objectMapper.readTree(objectMapper.writeValueAsString(bond));
        assertThat(bondJson.has("code")).isFalse();
        assertThat(bondJson.has("name")).isFalse();
        assertThat(bondJson.path("amount").asLong()).isZero();

        var uninvested = new IntervalAssetResponse(AssetRatioResponse.Type.BOND, BigDecimal.ZERO, null, BigDecimal.ZERO);
        var json = objectMapper.readTree(objectMapper.writeValueAsString(uninvested));
        assertThat(json.has("returnRate")).isTrue();
        assertThat(json.path("returnRate").isNull()).isTrue();
    }

    @Test
    void preservesTheIsSavedFieldForTrueAndFalse() throws Exception {
        var savedJson = objectMapper.readTree(objectMapper.writeValueAsString(
                objectMapper.readValue(fixture("save-portfolio-response"), SavePortfolioResponse.class)));
        assertThat(savedJson.path("isSaved").asBoolean()).isTrue();
        assertThat(savedJson.has("saved")).isFalse();
        var deletedJson = objectMapper.readTree(objectMapper.writeValueAsString(new ArchiveDeleteResponse(1L, false)));
        assertThat(deletedJson.has("isSaved")).isTrue();
        assertThat(deletedJson.path("isSaved").asBoolean()).isFalse();
        assertThat(deletedJson.has("saved")).isFalse();
    }

    @Test
    void representsEmptyCollectionsAsArrays() throws Exception {
        JSONAssert.assertEquals("{\"portfolios\":[]}",
                objectMapper.writeValueAsString(new ArchiveListResponse(List.of())), JSONCompareMode.STRICT);
        JSONAssert.assertEquals("{\"portfolioId\":1,\"comparisons\":[]}",
                objectMapper.writeValueAsString(new ResultComparisonResponse(1L, List.of())), JSONCompareMode.STRICT);
    }

    private String fixture(String name) throws Exception {
        return new ClassPathResource("fixtures/" + name + ".json")
                .getContentAsString(StandardCharsets.UTF_8);
    }
}
