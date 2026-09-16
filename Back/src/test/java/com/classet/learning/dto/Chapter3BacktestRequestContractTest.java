package com.classet.learning.dto;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.classet.global.exception.BusinessException;
import com.classet.learning.exception.Chapter3BacktestErrorCode;
import com.classet.learning.service.Chapter3BacktestRequestValidator;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Validation;
import jakarta.validation.ValidatorFactory;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

class Chapter3BacktestRequestContractTest {

    private static final ObjectMapper MAPPER = new ObjectMapper().findAndRegisterModules();
    private static ValidatorFactory factory;
    private static Chapter3BacktestRequestValidator validator;

    @BeforeAll
    static void setUp() {
        factory = Validation.buildDefaultValidatorFactory();
        validator = new Chapter3BacktestRequestValidator(factory.getValidator());
    }

    @AfterAll
    static void tearDown() {
        factory.close();
    }

    @Test
    void acceptsV11RequestWithoutDatesOrTotalAndPreservesLeadingZeros() throws Exception {
        Chapter3BacktestRequest request = read("""
                {
                  "etf":[{"code":"069500","amount":2000000}],
                  "stocks":[{"code":"001200","amount":1000000}],
                  "bondAmount":4000000,
                  "goldAmount":1000000,
                  "cashAmount":2000000
                }
                """);

        assertThatCode(() -> validator.validateStructure(request)).doesNotThrowAnyException();
        assertThat(request.etf().getFirst().code()).isEqualTo("069500");
        assertThat(request.stocks().getFirst().code()).isEqualTo("001200");
    }

    @Test
    void acceptsEmptyEtfAndStockArrays() throws Exception {
        Chapter3BacktestRequest request = read("""
                {"etf":[],"stocks":[],"bondAmount":6000000,
                 "goldAmount":1000000,"cashAmount":3000000}
                """);

        assertThatCode(() -> validator.validateStructure(request)).doesNotThrowAnyException();
        assertThat(request.etf()).isEmpty();
        assertThat(request.stocks()).isEmpty();
    }

    @ParameterizedTest
    @MethodSource("invalidStructures")
    void rejectsMissingNullOrBlankStructures(String json) throws Exception {
        Chapter3BacktestRequest request = read(json);

        assertThatThrownBy(() -> validator.validateStructure(request))
                .isInstanceOfSatisfying(BusinessException.class,
                        error -> assertThat(error.getErrorCode())
                                .isEqualTo(Chapter3BacktestErrorCode.INVALID_REQUEST));
    }

    static Stream<Arguments> invalidStructures() {
        return Stream.of(
                Arguments.of("""
                        {"stocks":[],"bondAmount":0,"goldAmount":0,"cashAmount":0}
                        """),
                Arguments.of("""
                        {"etf":null,"stocks":[],"bondAmount":0,"goldAmount":0,"cashAmount":0}
                        """),
                Arguments.of("""
                        {"etf":[null],"stocks":[],"bondAmount":0,"goldAmount":0,"cashAmount":0}
                        """),
                Arguments.of("""
                        {"etf":[],"bondAmount":0,"goldAmount":0,"cashAmount":0}
                        """),
                Arguments.of("""
                        {"etf":[],"stocks":null,"bondAmount":0,"goldAmount":0,"cashAmount":0}
                        """),
                Arguments.of("""
                        {"etf":[],"stocks":[null],"bondAmount":0,"goldAmount":0,"cashAmount":0}
                        """),
                Arguments.of("""
                        {"etf":[{"code":null,"amount":10000}],"stocks":[],
                         "bondAmount":0,"goldAmount":0,"cashAmount":0}
                        """),
                Arguments.of("""
                        {"etf":[{"code":"   ","amount":10000}],"stocks":[],
                         "bondAmount":0,"goldAmount":0,"cashAmount":0}
                        """),
                Arguments.of("""
                        {"etf":[{"code":"069500"}],"stocks":[],
                         "bondAmount":0,"goldAmount":0,"cashAmount":0}
                        """),
                Arguments.of("""
                        {"etf":[],"stocks":[],"goldAmount":0,"cashAmount":0}
                        """),
                Arguments.of("""
                        {"etf":[],"stocks":[],"bondAmount":0,"goldAmount":null,"cashAmount":0}
                        """));
    }

    @Test
    void negativeAmountsPassStructureValidationForBusinessErrorClassification() throws Exception {
        Chapter3BacktestRequest request = read("""
                {"etf":[{"code":"069500","amount":-5000}],"stocks":[],
                 "bondAmount":0,"goldAmount":0,"cashAmount":10005000}
                """);

        assertThatCode(() -> validator.validateStructure(request)).doesNotThrowAnyException();
    }

    @ParameterizedTest
    @MethodSource("invalidJsonTypes")
    void rejectsNumericCodesAndNonIntegerAmounts(String json) {
        assertThatThrownBy(() -> read(json)).isInstanceOf(JsonProcessingException.class);
    }

    static Stream<Arguments> invalidJsonTypes() {
        return Stream.of(
                Arguments.of("""
                        {"etf":[{"code":69500,"amount":10000}],"stocks":[],
                         "bondAmount":0,"goldAmount":0,"cashAmount":9990000}
                        """),
                Arguments.of("""
                        {"etf":[{"code":"069500","amount":"10000"}],"stocks":[],
                         "bondAmount":0,"goldAmount":0,"cashAmount":9990000}
                        """),
                Arguments.of("""
                        {"etf":[],"stocks":[],"bondAmount":10000.5,"goldAmount":0,"cashAmount":0}
                        """),
                Arguments.of("""
                        {"etf":[],"stocks":[],"bondAmount":true,"goldAmount":0,"cashAmount":0}
                        """));
    }

    private static Chapter3BacktestRequest read(String json) throws JsonProcessingException {
        return MAPPER.readValue(json, Chapter3BacktestRequest.class);
    }
}
