package com.classet.rehearsal.repository;

import com.classet.rehearsal.entity.Portfolio;
import com.classet.rehearsal.entity.ComparisonType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

public interface PortfolioRepository extends JpaRepository<Portfolio, Long> {

    List<Portfolio> findByParentPortfolioIdOrderByIdAsc(Long parentPortfolioId);

    List<Portfolio> findByParentPortfolioIdAndUserIdAndComparisonTypeInOrderByIdAsc(
            Long parentPortfolioId, Long userId, Collection<ComparisonType> comparisonTypes);

    List<Portfolio> findByUserIdAndSavedTrueAndParentPortfolioIdIsNullOrderBySavedAtDesc(Long userId);

    List<Portfolio> findByUserIdAndSavedTrueAndParentPortfolioIdIsNullAndRequestedStartDateAndRequestedEndDateOrderBySavedAtDesc(
            Long userId, LocalDate requestedStartDate, LocalDate requestedEndDate);

    /** 미저장 일반 Portfolio만 보관함에 노출한다. 동시 요청 중 하나만 1을 반환한다. */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
            update Portfolio p
               set p.title = :title,
                   p.saved = true,
                   p.savedAt = :savedAt,
                   p.updatedAt = :savedAt
             where p.id = :portfolioId
               and p.userId = :userId
               and p.parentPortfolioId is null
               and p.saved = false
            """)
    int saveToArchiveIfUnsaved(
            @Param("portfolioId") Long portfolioId,
            @Param("userId") Long userId,
            @Param("title") String title,
            @Param("savedAt") Instant savedAt);
}
