package com.classet.learning.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.classet.global.exception.BusinessException;
import com.classet.learning.dto.LearningChapterCompletionResponse;
import com.classet.learning.dto.LearningStatusResponse;
import com.classet.learning.exception.LearningErrorCode;
import com.classet.learning.repository.LearningChapterCompletionRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

class LearningChapterCompletionServiceTest {

    private static final Instant NOW = Instant.parse("2026-09-14T07:00:00Z");

    private LearningChapterCompletionRepository repository;
    private LearningChapterCompletionService service;

    @BeforeEach
    void setUp() {
        repository = Mockito.mock(LearningChapterCompletionRepository.class);
        service = new LearningChapterCompletionService(
                repository,
                Clock.fixed(NOW, ZoneOffset.UTC));
    }

    @Test
    void firstCompletionStoresCurrentTimeAndReturnsCompleted() {
        LearningChapterCompletionResponse response = service.complete(7L, 1);

        assertThat(response).isEqualTo(new LearningChapterCompletionResponse(1, true));
        verify(repository).insertIfAbsent(7L, 1, NOW);
        verify(repository, never()).existsByUserIdAndChapterId(7L, 0);
    }

    @Test
    void chapterTwoRequiresChapterOneCompletion() {
        when(repository.existsByUserIdAndChapterId(7L, 1)).thenReturn(false);

        assertThatThrownBy(() -> service.complete(7L, 2))
                .isInstanceOf(BusinessException.class)
                .satisfies(exception -> assertThat(((BusinessException) exception).getErrorCode())
                        .isEqualTo(LearningErrorCode.PREVIOUS_CHAPTER_NOT_COMPLETED));
        verify(repository, never()).insertIfAbsent(7L, 2, NOW);
    }

    @Test
    void chapterTwoCanCompleteAfterChapterOne() {
        when(repository.existsByUserIdAndChapterId(7L, 1)).thenReturn(true);

        assertThat(service.complete(7L, 2).completed()).isTrue();

        verify(repository).insertIfAbsent(7L, 2, NOW);
    }

    @Test
    void chapterThreeRequiresChapterTwoCompletion() {
        when(repository.existsByUserIdAndChapterId(7L, 2)).thenReturn(false);

        assertThatThrownBy(() -> service.complete(7L, 3))
                .isInstanceOf(BusinessException.class)
                .satisfies(exception -> assertThat(((BusinessException) exception).getErrorCode())
                        .isEqualTo(LearningErrorCode.PREVIOUS_CHAPTER_NOT_COMPLETED));
        verify(repository, never()).insertIfAbsent(7L, 3, NOW);
    }

    @Test
    void chapterThreeCanCompleteAfterChapterTwo() {
        when(repository.existsByUserIdAndChapterId(7L, 2)).thenReturn(true);

        assertThat(service.complete(7L, 3).completed()).isTrue();

        verify(repository).insertIfAbsent(7L, 3, NOW);
    }

    @Test
    void statusCalculatesUnlocksFromCompletedChaptersInOneLookup() {
        when(repository.findCompletedChapterIdsByUserId(7L)).thenReturn(List.of(1));

        LearningStatusResponse response = service.getStatus(7L);

        assertThat(response.chapters()).containsExactly(
                new LearningStatusResponse.ChapterStatus(1, true, true),
                new LearningStatusResponse.ChapterStatus(2, false, true),
                new LearningStatusResponse.ChapterStatus(3, false, false));
        verify(repository).findCompletedChapterIdsByUserId(7L);
    }

    @Test
    void chapterThreeUnlocksOnlyWhenChapterTwoIsCompleted() {
        when(repository.findCompletedChapterIdsByUserId(7L)).thenReturn(List.of(1, 2));

        assertThat(service.getStatus(7L).chapters()).containsExactly(
                new LearningStatusResponse.ChapterStatus(1, true, true),
                new LearningStatusResponse.ChapterStatus(2, true, true),
                new LearningStatusResponse.ChapterStatus(3, false, true));
    }

    @Test
    void invalidChapterIdIsRejected() {
        assertThatThrownBy(() -> service.complete(7L, 4))
                .isInstanceOf(BusinessException.class)
                .satisfies(exception -> assertThat(((BusinessException) exception).getErrorCode())
                        .isEqualTo(LearningErrorCode.CHAPTER_NOT_FOUND));
    }
}
