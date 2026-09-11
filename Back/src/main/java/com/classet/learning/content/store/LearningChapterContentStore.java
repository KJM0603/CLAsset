package com.classet.learning.content.store;

import com.classet.learning.exception.LearningContentDataException;
import com.classet.learning.content.model.LearningChapterContent;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;

@Component
public class LearningChapterContentStore {

    private final Map<Integer, LearningChapterContent> chapters;

    public LearningChapterContentStore(
            ObjectMapper objectMapper,
            @Value("${learning.json.chapter1-path}") Resource chapter1Resource
    ) {
        LearningChapterContent chapter1 = read(objectMapper, chapter1Resource);
        validateChapter(chapter1);
        this.chapters = Map.of(chapter1.chapterId(), chapter1);
    }

    public LearningChapterContent findChapter(Integer chapterId) {
        return chapters.get(chapterId);
    }

    private LearningChapterContent read(ObjectMapper objectMapper, Resource resource) {
        try (InputStream inputStream = resource.getInputStream()) {
            return objectMapper.readerFor(LearningChapterContent.class)
                    .with(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
                    .readValue(inputStream);
        } catch (IOException exception) {
            throw new LearningContentDataException(
                    "학습 콘텐츠를 읽을 수 없습니다: " + resource.getDescription(), exception);
        }
    }

    private void validateChapter(LearningChapterContent chapter) {
        if (chapter == null
                || chapter.chapterId() == null
                || chapter.locations() == null
                || chapter.title() == null
                || chapter.bundles() == null
                || chapter.completion() == null) {
            throw new LearningContentDataException("학습 콘텐츠의 필수 데이터가 누락되었습니다.");
        }
    }
}
