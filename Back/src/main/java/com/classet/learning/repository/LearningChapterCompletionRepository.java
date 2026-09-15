package com.classet.learning.repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
@RequiredArgsConstructor
public class LearningChapterCompletionRepository {

    private final JdbcTemplate jdbc;

    public int insertIfAbsent(Long userId, Integer chapterId, Instant completedAt) {
        return jdbc.update("""
                INSERT INTO learning_chapter_completion (user_id, chapter_id, completed_at)
                VALUES (?, ?, ?)
                ON CONFLICT (user_id, chapter_id) DO NOTHING
                """, userId, chapterId, Timestamp.from(completedAt));
    }

    public List<Integer> findCompletedChapterIdsByUserId(Long userId) {
        return jdbc.queryForList("""
                SELECT chapter_id
                FROM learning_chapter_completion
                WHERE user_id = ?
                """, Integer.class, userId);
    }

    public boolean existsByUserIdAndChapterId(Long userId, Integer chapterId) {
        Boolean exists = jdbc.queryForObject("""
                SELECT EXISTS (
                    SELECT 1
                    FROM learning_chapter_completion
                    WHERE user_id = ? AND chapter_id = ?
                )
                """, Boolean.class, userId, chapterId);
        return Boolean.TRUE.equals(exists);
    }
}
