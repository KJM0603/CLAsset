package com.classet.result.repository;

import com.classet.result.entity.ResultIntervalType;
import com.classet.result.entity.ResultIntervalTypeId;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;

public interface ResultIntervalTypeRepository extends JpaRepository<ResultIntervalType, ResultIntervalTypeId> {

    List<ResultIntervalType> findByIdIntervalIdIn(Collection<Long> intervalIds);

    List<ResultIntervalType> findByIdIntervalIdInOrderByIdIntervalIdAscIdTypeAsc(Collection<Long> intervalIds);
}
