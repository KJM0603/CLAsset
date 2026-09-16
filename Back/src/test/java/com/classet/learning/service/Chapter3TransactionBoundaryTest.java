package com.classet.learning.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.classet.learning.dto.Chapter3BacktestRequest;
import com.classet.learning.scenario.model.Chapter3Scenario;
import java.lang.reflect.Method;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.annotation.Transactional;

class Chapter3TransactionBoundaryTest {

    @Test
    void backtestOrchestrationAndMarketDataReadsDoNotHoldOneLongTransaction() throws Exception {
        assertNotTransactional(
                Chapter3BacktestService.class,
                Chapter3BacktestService.class.getMethod(
                        "run", String.class, Chapter3BacktestRequest.class));
        assertNotTransactional(
                Chapter3AssetResolver.class,
                Chapter3AssetResolver.class.getMethod(
                        "resolve", String.class, Chapter3BacktestRequest.class));
        assertNotTransactional(
                Chapter3ScenarioPeriodResolver.class,
                Chapter3ScenarioPeriodResolver.class.getMethod(
                        "resolve", Chapter3Scenario.class));
        assertNotTransactional(
                ConfiguredChapter3DefaultStockProvider.class,
                ConfiguredChapter3DefaultStockProvider.class.getMethod(
                        "findTopFiveAssetIds", Chapter3Scenario.class));
    }

    private void assertNotTransactional(Class<?> type, Method method) {
        assertThat(type.isAnnotationPresent(Transactional.class)).isFalse();
        assertThat(method.isAnnotationPresent(Transactional.class)).isFalse();
    }
}
