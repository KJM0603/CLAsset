package com.classet.result.repository;

import com.classet.result.entity.Result;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface ResultRepository extends JpaRepository<Result, Long> {

    Optional<Result> findByPortfolioId(Long portfolioId);

    List<Result> findByPortfolioIdInOrderByPortfolioIdAsc(Collection<Long> portfolioIds);
}
