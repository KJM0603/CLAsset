package com.classet.learning.entity;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.OneToMany;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Entity
@Table(
        name = "learning_response",
        uniqueConstraints = @UniqueConstraint(
                name = "uq_learning_response_user_chapter_element",
                columnNames = {"user_id", "chapter_id", "element_id"}))
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class LearningResponse {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "id")
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "chapter_id", nullable = false)
    private Integer chapterId;

    @Column(name = "element_id", nullable = false, length = 50)
    private String elementId;

    @Enumerated(EnumType.STRING)
    @Column(name = "response_type", nullable = false, length = 20)
    private LearningResponseType responseType;

    @Column(name = "selected_option_id", length = 50)
    private String selectedOptionId;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @OneToMany(mappedBy = "response", cascade = CascadeType.ALL, orphanRemoval = true)
    private final List<LearningResponseItem> items = new ArrayList<>();

    private LearningResponse(
            Long userId,
            Integer chapterId,
            String elementId,
            LearningResponseType responseType,
            String selectedOptionId,
            Instant updatedAt
    ) {
        this.userId = userId;
        this.chapterId = chapterId;
        this.elementId = elementId;
        this.responseType = responseType;
        this.selectedOptionId = selectedOptionId;
        this.updatedAt = updatedAt;
    }

    public static LearningResponse quiz(
            Long userId,
            Integer chapterId,
            String elementId,
            String selectedOptionId,
            Instant updatedAt
    ) {
        if (selectedOptionId == null) {
            throw new IllegalArgumentException("QUIZ 응답에는 선택값이 필요합니다.");
        }
        return new LearningResponse(
                userId, chapterId, elementId, LearningResponseType.QUIZ, selectedOptionId, updatedAt);
    }

    public static LearningResponse matching(
            Long userId,
            Integer chapterId,
            String elementId,
            Map<String, String> selections,
            Instant updatedAt
    ) {
        LearningResponse response = new LearningResponse(
                userId, chapterId, elementId, LearningResponseType.MATCHING, null, updatedAt);
        response.replaceMatchingSelections(selections, updatedAt);
        return response;
    }

    public void updateQuiz(String selectedOptionId, Instant updatedAt) {
        if (responseType != LearningResponseType.QUIZ || selectedOptionId == null) {
            throw new IllegalStateException("QUIZ 응답으로 갱신할 수 없습니다.");
        }
        this.selectedOptionId = selectedOptionId;
        this.updatedAt = updatedAt;
        items.clear();
    }

    public void replaceMatchingSelections(Map<String, String> selections, Instant updatedAt) {
        if (responseType != LearningResponseType.MATCHING) {
            throw new IllegalStateException("MATCHING 응답으로 갱신할 수 없습니다.");
        }
        this.selectedOptionId = null;
        this.updatedAt = updatedAt;
        items.clear();
        selections.forEach((itemId, optionId) ->
                items.add(new LearningResponseItem(this, itemId, optionId)));
    }

    public void clearMatchingSelections(Instant updatedAt) {
        if (responseType != LearningResponseType.MATCHING) {
            throw new IllegalStateException("MATCHING 응답으로 갱신할 수 없습니다.");
        }
        this.selectedOptionId = null;
        this.updatedAt = updatedAt;
        items.clear();
    }
}
