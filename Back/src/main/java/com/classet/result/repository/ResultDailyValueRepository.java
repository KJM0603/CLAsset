package com.classet.result.repository;

import com.classet.result.entity.ResultDailyValue;
import com.classet.result.entity.ResultDailyValueId;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface ResultDailyValueRepository extends JpaRepository<ResultDailyValue, ResultDailyValueId> {

    List<ResultDailyValue> findByIdResultIdOrderByIdValuationDateAsc(Long resultId);
}
