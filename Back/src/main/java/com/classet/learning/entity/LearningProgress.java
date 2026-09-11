package com.classet.learning.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Entity
@Table(name = "learning_progress")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class LearningProgress {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "id")
    private Long id;

    @Column(name = "user_id", nullable = false, unique = true)
    private Long userId;

    @Column(name = "current_chapter", nullable = false)
    private Integer currentChapter;

    @Column(name = "current_bundle_id", length = 30)
    private String currentBundleId;

    @Column(name = "current_content_id", length = 30)
    private String currentPageId;

    @Column(name = "last_accessed_at")
    private Instant lastAccessedAt;

    public LearningProgress(
            Long userId,
            Integer currentChapter,
            String currentBundleId,
            String currentPageId,
            Instant lastAccessedAt
    ) {
        this.userId = userId;
        this.currentChapter = currentChapter;
        this.currentBundleId = currentBundleId;
        this.currentPageId = currentPageId;
        this.lastAccessedAt = lastAccessedAt;
    }

    public void updateLocation(
            Integer currentChapter,
            String currentBundleId,
            String currentPageId,
            Instant lastAccessedAt
    ) {
        this.currentChapter = currentChapter;
        this.currentBundleId = currentBundleId;
        this.currentPageId = currentPageId;
        this.lastAccessedAt = lastAccessedAt;
    }
}
