package com.classet.result.repository;

import com.classet.result.entity.ResultHolding;
import com.classet.result.entity.ResultHoldingId;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface ResultHoldingRepository extends JpaRepository<ResultHolding, ResultHoldingId> {

    List<ResultHolding> findByIdResultIdOrderByIdStockAssetIdAsc(Long resultId);
}
