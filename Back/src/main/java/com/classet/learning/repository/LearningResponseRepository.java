package com.classet.learning.repository;

import com.classet.learning.entity.LearningResponse;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface LearningResponseRepository extends JpaRepository<LearningResponse, Long> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            select response
            from LearningResponse response
            where response.userId = :userId
              and response.chapterId = :chapterId
              and response.elementId = :elementId
            """)
    Optional<LearningResponse> findForUpdate(
            @Param("userId") Long userId,
            @Param("chapterId") Integer chapterId,
            @Param("elementId") String elementId);

    @Query("""
            select distinct response
            from LearningResponse response
            left join fetch response.items
            where response.userId = :userId
              and response.chapterId = :chapterId
            """)
    List<LearningResponse> findChapterResponses(
            @Param("userId") Long userId,
            @Param("chapterId") Integer chapterId);
}
