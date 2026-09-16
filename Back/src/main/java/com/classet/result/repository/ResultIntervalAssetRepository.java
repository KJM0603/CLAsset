package com.classet.result.repository;

import com.classet.result.entity.ResultIntervalAsset;
import com.classet.result.entity.ResultIntervalAssetId;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;

public interface ResultIntervalAssetRepository extends JpaRepository<ResultIntervalAsset, ResultIntervalAssetId> {

    List<ResultIntervalAsset> findByIdIntervalIdIn(Collection<Long> intervalIds);

    List<ResultIntervalAsset> findByIdIntervalIdInOrderByIdIntervalIdAscIdAssetTypeAsc(Collection<Long> intervalIds);
}
