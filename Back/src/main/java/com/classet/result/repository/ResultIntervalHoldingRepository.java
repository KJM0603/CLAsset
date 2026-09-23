package com.classet.result.repository;

import com.classet.result.entity.ResultIntervalHolding;
import com.classet.result.entity.ResultIntervalHoldingId;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;

public interface ResultIntervalHoldingRepository extends JpaRepository<ResultIntervalHolding, ResultIntervalHoldingId> {

    List<ResultIntervalHolding> findByIdIntervalIdInOrderByIdIntervalIdAscIdStockAssetIdAsc(Collection<Long> intervalIds);
}
