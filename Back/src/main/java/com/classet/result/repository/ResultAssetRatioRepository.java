package com.classet.result.repository;

import com.classet.result.entity.ResultAssetRatio;
import com.classet.result.entity.ResultAssetRatioId;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;

public interface ResultAssetRatioRepository extends JpaRepository<ResultAssetRatio, ResultAssetRatioId> {

    List<ResultAssetRatio> findByIdResultId(Long resultId);

    List<ResultAssetRatio> findByIdResultIdInOrderByIdResultIdAscIdAssetTypeAsc(Collection<Long> resultIds);
}
