package com.classet.learning.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.classet.global.exception.BusinessException;
import com.classet.learning.content.model.element.KeyMessageElement;
import com.classet.learning.content.model.element.LearningElementContent;
import com.classet.learning.content.model.element.ListElement;
import com.classet.learning.content.model.element.MatchingElement;
import com.classet.learning.content.model.element.NoticeElement;
import com.classet.learning.content.model.element.QuestionElement;
import com.classet.learning.content.model.element.QuizElement;
import com.classet.learning.content.model.element.TableElement;
import com.classet.learning.content.model.element.TextElement;
import com.classet.learning.content.store.LearningChapterContentStore;
import com.classet.learning.dto.LearningChapterResponse;
import com.classet.learning.exception.LearningErrorCode;
import com.classet.learning.repository.LearningResponseRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class LearningChapterContentServiceTest {

    private LearningChapterContentService service;

    @BeforeEach
    void setUp() {
        LearningChapterContentStore contentStore = new LearningChapterContentStore(
                new ObjectMapper(),
                new ClassPathResource("data/learning/chapter1-content.json"));
        LearningResponseRepository repository = mock(LearningResponseRepository.class);
        when(repository.findChapterResponses(7L, 1)).thenReturn(List.of());
        service = new LearningChapterContentService(contentStore, repository);
    }

    @Test
    void loadsChapterOneContentFromJson() {
        LearningChapterResponse chapter = service.getChapter(7L, 1);

        assertThat(chapter.getChapterId()).isEqualTo(1);
        assertThat(chapter.getBundles()).hasSize(7);
        assertThat(chapter.getBundles())
                .flatExtracting(bundle -> bundle.pages())
                .hasSize(31);
        assertThat(chapter.getCompletion().reviewItems()).isNotEmpty();
    }

    @Test
    void mapsEveryElementTypePolymorphically() {
        List<LearningElementContent> elements = service.getChapter(7L, 1).getBundles().stream()
                .flatMap(bundle -> bundle.pages().stream())
                .flatMap(page -> page.elements().stream())
                .toList();

        assertThat(elements).anyMatch(QuestionElement.class::isInstance);
        assertThat(elements).anyMatch(TextElement.class::isInstance);
        assertThat(elements).anyMatch(ListElement.class::isInstance);
        assertThat(elements).anyMatch(TableElement.class::isInstance);
        assertThat(elements).anyMatch(NoticeElement.class::isInstance);
        assertThat(elements).anyMatch(KeyMessageElement.class::isInstance);
        assertThat(elements).anyMatch(QuizElement.class::isInstance);
        assertThat(elements).anyMatch(MatchingElement.class::isInstance);
    }

    @Test
    void rejectsUnsupportedChapter() {
        assertThatThrownBy(() -> service.getChapter(7L, 2))
                .isInstanceOf(BusinessException.class)
                .satisfies(exception -> assertThat(((BusinessException) exception).getErrorCode())
                        .isEqualTo(LearningErrorCode.CHAPTER_NOT_FOUND));
    }
}
