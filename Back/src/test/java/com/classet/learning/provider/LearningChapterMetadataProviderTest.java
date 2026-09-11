package com.classet.learning.provider;

import static org.assertj.core.api.Assertions.assertThat;

import com.classet.learning.content.store.LearningChapterContentStore;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;

class LearningChapterMetadataProviderTest {

    private LearningChapterMetadataProvider provider;

    @BeforeEach
    void setUp() {
        LearningChapterContentStore contentStore = new LearningChapterContentStore(
                new ObjectMapper(),
                new ClassPathResource("data/learning/chapter1-content.json"));
        provider = new LearningChapterMetadataProvider(contentStore);
    }

    @Test
    void acceptsLocationDefinedInMetadata() {
        assertThat(provider.isValidLocation(1, "C1-B03", "C1-12")).isTrue();
    }

    @Test
    void rejectsUnknownBundle() {
        assertThat(provider.isValidLocation(1, "C1-B08", "C1-12")).isFalse();
    }

    @Test
    void rejectsPageBelongingToAnotherBundle() {
        assertThat(provider.isValidLocation(1, "C1-B03", "C1-30")).isFalse();
    }

    @Test
    void rejectsUnknownPage() {
        assertThat(provider.isValidLocation(1, "C1-B07", "C1-32")).isFalse();
    }

    @Test
    void rejectsUnknownChapter() {
        assertThat(provider.isValidLocation(2, "C1-B03", "C1-12")).isFalse();
    }
}
