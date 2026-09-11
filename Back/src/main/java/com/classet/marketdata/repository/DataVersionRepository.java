package com.classet.marketdata.repository;

import com.classet.marketdata.entity.DataVersion;
import org.springframework.data.jpa.repository.JpaRepository;

/** 현재 반입된 금융 데이터 버전 한 행({@code id = 1})을 조회한다. */
public interface DataVersionRepository extends JpaRepository<DataVersion, Short> {
}
