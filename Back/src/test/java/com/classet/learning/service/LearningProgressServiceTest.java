package com.classet.learning.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.classet.global.exception.BusinessException;
import com.classet.learning.dto.LearningProgressRequest;
import com.classet.learning.dto.LearningProgressResponse;
import com.classet.learning.entity.LearningProgress;
import com.classet.learning.exception.LearningErrorCode;
import com.classet.learning.provider.LearningChapterMetadataProvider;
import com.classet.learning.repository.LearningProgressRepository;
import java.time.Instant;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class LearningProgressServiceTest {

    @Mock
    private LearningProgressRepository learningProgressRepository;

    @Mock
    private LearningChapterMetadataProvider learningChapterMetadataProvider;

    private LearningProgressService learningProgressService;

    @BeforeEach
    void setUp() {
        learningProgressService = new LearningProgressService(
                learningProgressRepository, learningChapterMetadataProvider);
    }

    @Test
    void returnsDefaultLocationWithoutCreatingRowWhenProgressDoesNotExist() {
        when(learningProgressRepository.findByUserId(1L)).thenReturn(Optional.empty());

        LearningProgressResponse response = learningProgressService.getProgress(1L);

        assertThat(response.getChapterId()).isEqualTo(1);
        assertThat(response.getBundleId()).isNull();
        assertThat(response.getPageId()).isNull();
        verify(learningProgressRepository, never()).save(org.mockito.ArgumentMatchers.any());
    }

    @Test
    void returnsStoredLocationWhenProgressExists() {
        LearningProgress progress = new LearningProgress(
                1L, 2, "C2-B03", "C2-12", Instant.parse("2026-09-10T00:00:00Z"));
        when(learningProgressRepository.findByUserId(1L)).thenReturn(Optional.of(progress));

        LearningProgressResponse response = learningProgressService.getProgress(1L);

        assertThat(response.getChapterId()).isEqualTo(2);
        assertThat(response.getBundleId()).isEqualTo("C2-B03");
        assertThat(response.getPageId()).isEqualTo("C2-12");
    }

    @Test
    void firstSaveCreatesProgressWithAccessTimestamp() {
        when(learningChapterMetadataProvider.isValidLocation(1, "C1-B03", "C1-12"))
                .thenReturn(true);
        when(learningProgressRepository.findByUserId(1L)).thenReturn(Optional.empty());
        Instant beforeSave = Instant.now();

        learningProgressService.saveProgress(
                1L, new LearningProgressRequest(1, "C1-B03", "C1-12"));

        Instant afterSave = Instant.now();
        ArgumentCaptor<LearningProgress> captor = ArgumentCaptor.forClass(LearningProgress.class);
        verify(learningProgressRepository).save(captor.capture());
        LearningProgress saved = captor.getValue();
        assertThat(saved.getUserId()).isEqualTo(1L);
        assertThat(saved.getCurrentChapter()).isEqualTo(1);
        assertThat(saved.getCurrentBundleId()).isEqualTo("C1-B03");
        assertThat(saved.getCurrentPageId()).isEqualTo("C1-12");
        assertThat(saved.getLastAccessedAt()).isBetween(beforeSave, afterSave);
        verify(learningChapterMetadataProvider)
                .isValidLocation(1, "C1-B03", "C1-12");
    }

    @Test
    void laterSaveUpdatesExistingRowWithoutCreatingDuplicate() {
        Instant previousAccess = Instant.parse("2026-09-09T00:00:00Z");
        LearningProgress progress = new LearningProgress(
                1L, 1, "C1-B01", "C1-01", previousAccess);
        when(learningChapterMetadataProvider.isValidLocation(1, "C1-B07", "C1-31"))
                .thenReturn(true);
        when(learningProgressRepository.findByUserId(1L)).thenReturn(Optional.of(progress));

        learningProgressService.saveProgress(
                1L, new LearningProgressRequest(1, "C1-B07", "C1-31"));

        assertThat(progress.getCurrentChapter()).isEqualTo(1);
        assertThat(progress.getCurrentBundleId()).isEqualTo("C1-B07");
        assertThat(progress.getCurrentPageId()).isEqualTo("C1-31");
        assertThat(progress.getLastAccessedAt()).isAfter(previousAccess);
        verify(learningProgressRepository, never()).save(org.mockito.ArgumentMatchers.any());
    }

    @Test
    void laterSaveUpdatesLastPageId() {
        LearningProgress progress = new LearningProgress(
                1L, 1, "C1-B03", "C1-11", Instant.parse("2026-09-09T00:00:00Z"));
        when(learningChapterMetadataProvider.isValidLocation(1, "C1-B03", "C1-12"))
                .thenReturn(true);
        when(learningProgressRepository.findByUserId(1L)).thenReturn(Optional.of(progress));

        learningProgressService.saveProgress(
                1L, new LearningProgressRequest(1, "C1-B03", "C1-12"));

        assertThat(progress.getCurrentPageId()).isEqualTo("C1-12");
        verify(learningProgressRepository, never()).save(org.mockito.ArgumentMatchers.any());
    }

    @ParameterizedTest
    @ValueSource(ints = {0, 2, 3, 4})
    void rejectsChapterNotLoadedFromMetadata(int chapterId) {
        assertInvalid(new LearningProgressRequest(chapterId, "C1-B01", "C1-01"));
    }

    @Test
    void rejectsNullChapter() {
        assertInvalid(new LearningProgressRequest(null, "C1-B01", "C1-01"));
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"", " ", "\t"})
    void rejectsNullOrBlankBundle(String bundleId) {
        assertInvalid(new LearningProgressRequest(1, bundleId, "C1-01"));
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"", " ", "\t"})
    void rejectsNullOrBlankPage(String pageId) {
        assertInvalid(new LearningProgressRequest(1, "C1-B01", pageId));
    }

    @Test
    void rejectsBundleNotFoundInLocations() {
        assertInvalid(new LearningProgressRequest(1, "C1-B08", "C1-01"));
    }

    @Test
    void rejectsPageNotFoundInLocations() {
        assertInvalid(new LearningProgressRequest(1, "C1-B01", "C1-32"));
    }

    @Test
    void rejectsPageThatBelongsToAnotherBundle() {
        assertInvalid(new LearningProgressRequest(1, "C1-B03", "C1-30"));
    }

    private void assertInvalid(LearningProgressRequest request) {
        assertThatThrownBy(() -> learningProgressService.saveProgress(1L, request))
                .isInstanceOf(BusinessException.class)
                .satisfies(exception -> assertThat(((BusinessException) exception).getErrorCode())
                        .isEqualTo(LearningErrorCode.INVALID_LOCATION));
        verifyNoInteractions(learningProgressRepository);
    }
}
