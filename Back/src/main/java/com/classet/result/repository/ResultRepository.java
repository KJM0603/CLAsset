package com.classet.result.repository;

import com.classet.result.entity.Result;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface ResultRepository extends JpaRepository<Result, Long> {

    Optional<Result> findByPortfolioId(Long portfolioId);

    List<Result> findByPortfolioIdInOrderByPortfolioIdAsc(Collection<Long> portfolioIds);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from Result r where r.portfolioId in :portfolioIds order by r.portfolioId")
    List<Result> findFamilyForUpdate(@Param("portfolioIds") Collection<Long> portfolioIds);
}
