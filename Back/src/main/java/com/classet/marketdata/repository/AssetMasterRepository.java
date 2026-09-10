package com.classet.marketdata.repository;

import com.classet.marketdata.entity.AssetMaster;
import com.classet.marketdata.entity.AssetMasterType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface AssetMasterRepository extends JpaRepository<AssetMaster, String> {

    /**
     * 리허설 종목 조회 (API v4 6.1): 분석 시작일에 이미 가격이 있는 종목만, 이름순.
     * 판정 기준은 상장일이 아니라 data_start다 (계산 정책 §7). idx_asset_master_type_start를 탄다.
     */
    List<AssetMaster> findByTypeAndDataStartLessThanEqualOrderByNameAsc(AssetMasterType type, LocalDate startDate);

    /**
     * 리허설 종목 조회 (API v6 6.1): 보정된 실제 시작일에 가격 데이터가 이미 있고(data_start ≤ actualStart)
     * 아직 끝나지 않은(data_end ≥ actualStart) 종목만 반환한다. 이름순, 동명이면 코드순으로 결정적이다.
     */
    @Query("""
            select a from AssetMaster a
            where a.type = :type and a.dataStart <= :actualStart and a.dataEnd >= :actualStart
            order by a.name asc, a.symbol asc
            """)
    List<AssetMaster> findSelectableAt(
            @Param("type") AssetMasterType type, @Param("actualStart") LocalDate actualStart);

    /** API code(= symbol)로 조회. 백테스트 실행 시 종목 코드·유형 재검증용 (6.2 Validation) */
    Optional<AssetMaster> findBySymbol(String symbol);

    List<AssetMaster> findBySymbolIn(Collection<String> symbols);
}
