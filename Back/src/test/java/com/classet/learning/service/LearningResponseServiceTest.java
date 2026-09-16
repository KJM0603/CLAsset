package com.classet.learning.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import com.classet.global.exception.BusinessException;
import com.classet.learning.content.store.LearningChapterContentStore;
import com.classet.learning.dto.LearningResponseSaveRequest;
import com.classet.learning.dto.LearningResponseSaveResponse;
import com.classet.learning.entity.LearningResponseType;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.core.io.ClassPathResource;

class LearningResponseServiceTest {

    private LearningResponseWriter writer;
    private LearningResponseService service;

    @BeforeEach
    void setUp() {
        LearningChapterContentStore contentStore = new LearningChapterContentStore(
                new ObjectMapper(),
                new ClassPathResource("data/learning/chapter1-content.json"));
        writer = Mockito.mock(LearningResponseWriter.class);
        service = new LearningResponseService(
                new LearningResponseValidator(contentStore), writer);
    }

    @Test
    void savesValidQuizSelection() {
        var response = service.save(7L, 1, "C1-04-Q01", new LearningResponseSaveRequest(
                LearningResponseType.QUIZ, "C1-04-Q01-O02", null));

        assertThat(response).isEqualTo(new LearningResponseSaveResponse.Quiz(
                "C1-04-Q01", "C1-04-Q01-O02"));
        verify(writer).saveQuiz(7L, 1, "C1-04-Q01", "C1-04-Q01-O02");
    }

    @ParameterizedTest
    @ValueSource(strings = {"UNKNOWN", "C1-09-Q01-O01"})
    void rejectsQuizOptionThatDoesNotBelongToElement(String optionId) {
        assertInvalid(() -> service.save(7L, 1, "C1-04-Q01", new LearningResponseSaveRequest(
                LearningResponseType.QUIZ, optionId, null)));
    }

    @Test
    void rejectsQuestionFromAnotherChapter() {
        assertThatThrownBy(() -> service.save(7L, 2, "C1-04-Q01", new LearningResponseSaveRequest(
                LearningResponseType.QUIZ, "C1-04-Q01-O02", null)))
                .isInstanceOf(BusinessException.class)
                .satisfies(exception -> assertThat(((BusinessException) exception).getErrorCode().code())
                        .isEqualTo("CHAPTER_NOT_FOUND"));
        verify(writer, never()).saveQuiz(
                Mockito.any(), Mockito.any(), Mockito.any(), Mockito.any());
    }

    @Test
    void savesPartialMatchingInContentItemOrder() {
        Map<String, String> selections = new LinkedHashMap<>();
        selections.put("C1-14-M01-I03", "C1-14-M01-O03");
        selections.put("C1-14-M01-I01", "C1-14-M01-O01");

        var response = service.save(7L, 1, "C1-14-M01", new LearningResponseSaveRequest(
                LearningResponseType.MATCHING, null, selections));

        assertThat(((LearningResponseSaveResponse.Matching) response).selections())
                .containsExactly(
                        Map.entry("C1-14-M01-I01", "C1-14-M01-O01"),
                        Map.entry("C1-14-M01-I03", "C1-14-M01-O03"));
        verify(writer).saveMatching(7L, 1, "C1-14-M01", Map.of(
                "C1-14-M01-I01", "C1-14-M01-O01",
                "C1-14-M01-I03", "C1-14-M01-O03"));
    }

    @Test
    void acceptsEmptyMatchingSelectionsForDeletion() {
        service.save(7L, 1, "C1-14-M01", new LearningResponseSaveRequest(
                LearningResponseType.MATCHING, null, Map.of()));

        verify(writer).saveMatching(7L, 1, "C1-14-M01", Map.of());
    }

    @Test
    void rejectsUnknownMatchingItem() {
        assertInvalid(() -> service.save(7L, 1, "C1-14-M01", new LearningResponseSaveRequest(
                LearningResponseType.MATCHING,
                null,
                Map.of("UNKNOWN", "C1-14-M01-O01"))));
    }

    @Test
    void rejectsUnknownMatchingOption() {
        assertInvalid(() -> service.save(7L, 1, "C1-14-M01", new LearningResponseSaveRequest(
                LearningResponseType.MATCHING,
                null,
                Map.of("C1-14-M01-I01", "UNKNOWN"))));
    }

    @Test
    void rejectsRequestTypeThatDoesNotMatchContent() {
        assertInvalid(() -> service.save(7L, 1, "C1-04-Q01", new LearningResponseSaveRequest(
                LearningResponseType.MATCHING, null, Map.of())));
    }

    private void assertInvalid(Runnable operation) {
        assertThatThrownBy(operation::run)
                .isInstanceOf(BusinessException.class)
                .satisfies(exception -> assertThat(((BusinessException) exception).getErrorCode().code())
                        .isEqualTo("INVALID_REQUEST"));
    }
}
