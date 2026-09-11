package com.classet.rehearsal.repository;

import com.classet.rehearsal.entity.StockAsset;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;

public interface StockAssetRepository extends JpaRepository<StockAsset, Long> {

    List<StockAsset> findByPortfolioIdOrderByIdAsc(Long portfolioId);

    List<StockAsset> findByPortfolioIdInOrderByPortfolioIdAscIdAsc(Collection<Long> portfolioIds);
}
