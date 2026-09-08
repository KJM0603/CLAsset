package com.classet.engine.core;

import com.classet.engine.api.AssetClass;
import com.classet.engine.api.AssetContribution;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.EnumMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/**
 * T3: 구간 기여 = 시작 비중 × 자산군 구간 수익률, 0원 자산 기여 0.
 * 50/50 두 자산: +20% / −10% → 기여 +10% / −5%, 합 = 포트폴리오 수익률 +5%.
 */
class T3ContributionTest {

    @Test
    @DisplayName("T3: 기여 분해 합 = 포트폴리오 구간 수익률")
    void contributionDecomposition() {
        Map<AssetClass, double[]> cv = new EnumMap<>(AssetClass.class);
        cv.put(AssetClass.STOCK, new double[]{500_000, 600_000});
        cv.put(AssetClass.BOND, new double[]{500_000, 450_000});
        cv.put(AssetClass.GOLD, new double[]{0, 0});
        cv.put(AssetClass.CASH, new double[]{0, 0});
        double[] total = {1_000_000, 1_050_000};

        List<AssetContribution> out = ContributionCalc.compute(cv, total, 0, 1);

        AssetContribution stock = out.get(0);
        assertEquals(AssetClass.STOCK, stock.assetClass());
        assertEquals(0.5, stock.startWeight(), 1e-12);
        assertEquals(0.2, stock.intervalReturn(), 1e-12);
        assertEquals(0.1, stock.contribution(), 1e-12);

        AssetContribution bond = out.get(1);
        assertEquals(0.5, bond.startWeight(), 1e-12);
        assertEquals(-0.1, bond.intervalReturn(), 1e-12);
        assertEquals(-0.05, bond.contribution(), 1e-12);

        AssetContribution gold = out.get(2);
        assertEquals(0.0, gold.startWeight(), 0.0);
        assertEquals(0.0, gold.contribution(), 0.0);
        assertNull(gold.intervalReturn(), "미투자 자산군의 구간 수익률은 0%가 아니라 정의 불가 → null");

        double sum = out.stream().mapToDouble(AssetContribution::contribution).sum();
        assertEquals(total[1] / total[0] - 1.0, sum, 1e-12);
    }
}
