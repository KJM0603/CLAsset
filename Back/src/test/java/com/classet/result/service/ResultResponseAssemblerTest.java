package com.classet.result.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.classet.rehearsal.dto.PortfolioAssetResponse;
import com.classet.rehearsal.entity.Portfolio;
import com.classet.rehearsal.entity.StockAsset;
import com.classet.rehearsal.entity.StockAssetType;
import com.classet.result.dto.AssetRatioResponse;
import com.classet.result.dto.ResultIntervalResponse;
import com.classet.result.entity.AssetType;
import com.classet.result.entity.IntervalType;
import com.classet.result.entity.Result;
import com.classet.result.entity.ResultAssetRatio;
import com.classet.result.entity.ResultInterval;
import com.classet.result.entity.ResultIntervalAsset;
import com.classet.result.entity.ResultIntervalType;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

class ResultResponseAssemblerTest {

    private final ResultResponseAssembler assembler = new ResultResponseAssembler();

    @Test
    void Portfolio_Result_버전_구간을_원본_정밀도와_고정_순서로_조립한다() {
        Portfolio portfolio = new Portfolio(
                42L, 10_000_000L, 3_000_000L, 2_000_000L, 1_000_000L,
                LocalDate.of(2020, 1, 1), LocalDate.of(2025, 1, 1));
        ReflectionTestUtils.setField(portfolio, "id", 1L);

        StockAsset stock = stockAsset(2L, 1L, StockAssetType.STOCK,
                "삼성전자", "005930", 2_000_000L);
        StockAsset etf = stockAsset(1L, 1L, StockAssetType.ETF,
                "KODEX 200", "069500", 2_000_000L);
        Result result = result(11L, 1L);

        List<ResultAssetRatio> ratios = List.of(
                new ResultAssetRatio(11L, AssetType.CASH, decimal("0.09123456"), decimal("0.01000000"), 1L),
                new ResultAssetRatio(11L, AssetType.STOCK, decimal("0.46123456"), decimal("0.51000000"), 1L),
                new ResultAssetRatio(11L, AssetType.GOLD, decimal("0.18123456"), decimal("0.10000000"), 1L),
                new ResultAssetRatio(11L, AssetType.BOND, decimal("0.26629632"), decimal("0.02000000"), 1L));

        ResultInterval later = interval(102L, 11L,
                LocalDate.of(2022, 1, 3), LocalDate.of(2022, 2, 1), "0.12345678");
        ResultInterval earlier = interval(101L, 11L,
                LocalDate.of(2020, 2, 19), LocalDate.of(2020, 3, 23), "-0.18610000");
        List<ResultIntervalType> types = List.of(
                new ResultIntervalType(101L, IntervalType.UP20),
                new ResultIntervalType(102L, IntervalType.DOWN20),
                new ResultIntervalType(101L, IntervalType.MDD));
        List<ResultIntervalAsset> assets = List.of(
                intervalAsset(101L, AssetType.CASH, "0.10000000", "0.00100000", "0.00010000"),
                intervalAsset(101L, AssetType.GOLD, "0.19000000", "-0.05000000", "-0.00950000"),
                intervalAsset(101L, AssetType.BOND, "0.29000000", "-0.03000000", "-0.00870000"),
                intervalAsset(101L, AssetType.STOCK, "0.42000000", "-0.40000000", "-0.16800000"));

        var response = assembler.assembleExecution(
                portfolio, result, List.of(stock, etf), ratios,
                List.of(later, earlier), types, assets);

        assertThat(response.portfolio().assets())
                .extracting(PortfolioAssetResponse::type)
                .containsExactly(
                        PortfolioAssetResponse.Type.ETF,
                        PortfolioAssetResponse.Type.STOCK,
                        PortfolioAssetResponse.Type.BOND,
                        PortfolioAssetResponse.Type.GOLD,
                        PortfolioAssetResponse.Type.CASH);
        assertThat(response.portfolio().assets()).extracting(PortfolioAssetResponse::amount)
                .containsExactly(2_000_000L, 2_000_000L, 3_000_000L, 2_000_000L, 1_000_000L);
        assertThat(response.result().returnRate()).isSameAs(result.getReturnRate());
        assertThat(response.result().maxDrawdown()).isSameAs(result.getMaxDrawdown());
        assertThat(response.result().versions().financialDataVersion()).isEqualTo("financial-v1");
        assertThat(response.result().versions().calculationPolicyVersion()).isEqualTo("policy-v1");
        assertThat(response.result().versions().issueDataVersion()).isEqualTo("issue-v1");
        assertThat(response.result().endAssetRatios())
                .extracting(AssetRatioResponse::type)
                .containsExactly(
                        AssetRatioResponse.Type.STOCK,
                        AssetRatioResponse.Type.BOND,
                        AssetRatioResponse.Type.GOLD,
                        AssetRatioResponse.Type.CASH);
        assertThat(response.result().endAssetRatios().getFirst().ratio())
                .isSameAs(ratios.get(1).getRatio());

        assertThat(response.intervals()).extracting(ResultIntervalResponse::intervalId)
                .containsExactly(101L, 102L);
        assertThat(response.intervals().getFirst().types())
                .containsExactly(ResultIntervalResponse.Type.MDD, ResultIntervalResponse.Type.UP20);
        assertThat(response.intervals().getFirst().assets())
                .extracting(asset -> asset.type())
                .containsExactly(
                        AssetRatioResponse.Type.STOCK,
                        AssetRatioResponse.Type.BOND,
                        AssetRatioResponse.Type.GOLD,
                        AssetRatioResponse.Type.CASH);
        assertThat(response.intervals().getFirst().returnRate()).isSameAs(earlier.getReturnRate());
    }

    private static StockAsset stockAsset(
            Long id, Long portfolioId, StockAssetType type, String name, String symbol, Long cost) {
        StockAsset asset = new StockAsset(portfolioId, type, name, symbol, cost);
        ReflectionTestUtils.setField(asset, "id", id);
        return asset;
    }

    private static Result result(Long id, Long portfolioId) {
        Result result = new Result(
                portfolioId,
                LocalDate.of(2020, 1, 2),
                LocalDate.of(2024, 12, 30),
                13_200_000L,
                decimal("0.32000000"),
                decimal("-0.18610000"),
                100,
                "financial-v1",
                "policy-v1",
                "issue-v1");
        ReflectionTestUtils.setField(result, "id", id);
        return result;
    }

    private static ResultInterval interval(
            Long id, Long resultId, LocalDate startDate, LocalDate endDate, String returnRate) {
        ResultInterval interval = new ResultInterval(resultId, startDate, endDate, decimal(returnRate));
        ReflectionTestUtils.setField(interval, "id", id);
        return interval;
    }

    private static ResultIntervalAsset intervalAsset(
            Long intervalId, AssetType type, String ratio, String returnRate, String contribution) {
        return new ResultIntervalAsset(
                intervalId, type, decimal(ratio), decimal(returnRate), decimal(contribution));
    }

    private static BigDecimal decimal(String value) {
        return new BigDecimal(value);
    }
}
