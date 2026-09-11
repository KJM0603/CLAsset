package com.classet.result.repository;

import com.classet.result.entity.ResultInterval;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;

public interface ResultIntervalRepository extends JpaRepository<ResultInterval, Long> {

    List<ResultInterval> findByResultIdOrderByStartDateAscIdAsc(Long resultId);

    List<ResultInterval> findByResultIdInOrderByResultIdAscStartDateAscIdAsc(Collection<Long> resultIds);
}
