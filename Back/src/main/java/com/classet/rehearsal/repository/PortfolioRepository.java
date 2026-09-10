package com.classet.rehearsal.repository;

import com.classet.rehearsal.entity.Portfolio;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDate;
import java.util.List;

public interface PortfolioRepository extends JpaRepository<Portfolio, Long> {

    List<Portfolio> findByParentPortfolioId(Long parentPortfolioId);

    List<Portfolio> findByUserIdAndSavedTrueAndParentPortfolioIdIsNullOrderBySavedAtDesc(Long userId);

    List<Portfolio> findByUserIdAndSavedTrueAndParentPortfolioIdIsNullAndRequestedStartDateAndRequestedEndDateOrderBySavedAtDesc(
            Long userId, LocalDate requestedStartDate, LocalDate requestedEndDate);
}
