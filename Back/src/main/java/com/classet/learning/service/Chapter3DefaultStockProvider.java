package com.classet.learning.service;

import com.classet.learning.scenario.model.Chapter3Scenario;
import java.util.List;

/** 사용자 주식 배분이 0원일 때 시나리오의 역사적 시가총액 상위 종목을 해석하는 경계. */
public interface Chapter3DefaultStockProvider {

    /** 시나리오 의사결정일 기준 상위 5개 종목을 검증하고 엔진 assetId 순서로 반환한다. */
    List<String> findTopFiveAssetIds(Chapter3Scenario scenario);
}
