package com.classet.learning.service;

import com.classet.global.exception.BusinessException;
import com.classet.learning.content.model.LearningChapterContent;
import com.classet.learning.content.model.LearningBundleContent;
import com.classet.learning.content.model.LearningPageContent;
import com.classet.learning.content.model.element.LearningElementContent;
import com.classet.learning.content.model.element.MatchingElement;
import com.classet.learning.content.model.element.QuizElement;
import com.classet.learning.content.store.LearningChapterContentStore;
import com.classet.learning.dto.LearningChapterResponse;
import com.classet.learning.entity.LearningResponse;
import com.classet.learning.entity.LearningResponseItem;
import com.classet.learning.entity.LearningResponseType;
import com.classet.learning.exception.LearningErrorCode;
import com.classet.learning.repository.LearningResponseRepository;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class LearningChapterContentService {

    private final LearningChapterContentStore contentStore;
    private final LearningResponseRepository responseRepository;

    public LearningChapterResponse getChapter(Long userId, Integer chapterId) {
        LearningChapterContent chapter = contentStore.findChapter(chapterId);
        if (chapter == null) {
            throw new BusinessException(LearningErrorCode.CHAPTER_NOT_FOUND);
        }
        Map<String, LearningResponse> responses = responseRepository
                .findChapterResponses(userId, chapterId).stream()
                .collect(Collectors.toMap(
                        LearningResponse::getElementId,
                        Function.identity()));
        return toResponse(chapter, responses);
    }

    private LearningChapterResponse toResponse(
            LearningChapterContent chapter,
            Map<String, LearningResponse> responses
    ) {
        return LearningChapterResponse.builder()
                .chapterId(chapter.chapterId())
                .title(chapter.title())
                .bundles(chapter.bundles().stream()
                        .map(bundle -> mapBundle(bundle, responses))
                        .toList())
                .completion(chapter.completion())
                .build();
    }

    private LearningBundleContent mapBundle(
            LearningBundleContent bundle,
            Map<String, LearningResponse> responses
    ) {
        List<LearningPageContent> pages = bundle.pages().stream()
                .map(page -> new LearningPageContent(
                        page.pageId(),
                        page.title(),
                        page.image(),
                        page.elements().stream()
                                .map(element -> mapElement(element, responses))
                                .toList()))
                .toList();
        return new LearningBundleContent(
                bundle.bundleId(), bundle.title(), bundle.subTitle(), pages);
    }

    private LearningElementContent mapElement(
            LearningElementContent element,
            Map<String, LearningResponse> responses
    ) {
        if (element instanceof QuizElement quiz) {
            LearningResponse response = responses.get(quiz.questionId());
            String selectedOptionId = validQuizSelection(quiz, response)
                    ? response.getSelectedOptionId()
                    : null;
            return quiz.withSelectedOptionId(selectedOptionId);
        }
        if (element instanceof MatchingElement matching) {
            return matching.withSelections(validMatchingSelections(matching, responses.get(matching.matchingId())));
        }
        return element;
    }

    private boolean validQuizSelection(QuizElement quiz, LearningResponse response) {
        return response != null
                && response.getResponseType() == LearningResponseType.QUIZ
                && quiz.options().stream().anyMatch(option ->
                option.optionId().equals(response.getSelectedOptionId()));
    }

    private Map<String, String> validMatchingSelections(
            MatchingElement matching,
            LearningResponse response
    ) {
        if (response == null || response.getResponseType() != LearningResponseType.MATCHING) {
            return Map.of();
        }
        Map<String, String> stored = response.getItems().stream()
                .collect(Collectors.toMap(
                        LearningResponseItem::getItemId,
                        LearningResponseItem::getSelectedOptionId));
        Map<String, String> selections = new LinkedHashMap<>();
        matching.items().forEach(item -> {
            String optionId = stored.get(item.itemId());
            if (optionId != null && matching.options().stream()
                    .anyMatch(option -> option.optionId().equals(optionId))) {
                selections.put(item.itemId(), optionId);
            }
        });
        return selections;
    }
}
