package com.classet.result.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

import com.classet.issue.entity.EconomicIssue;
import com.classet.issue.entity.EconomicIssueId;
import com.classet.issue.entity.IssueDatasetVersion;
import com.classet.issue.repository.EconomicIssueRepository;
import com.classet.issue.repository.IssueDatasetVersionRepository;
import com.classet.issue.service.EconomicIssueResponseMapper;
import com.classet.rehearsal.entity.Portfolio;
import com.classet.rehearsal.repository.PortfolioRepository;
import com.classet.rehearsal.service.PortfolioAccessService;
import com.classet.result.dto.ResultIssuesResponse;
import com.classet.result.entity.IntervalType;
import com.classet.result.entity.Result;
import com.classet.result.entity.ResultInterval;
import com.classet.result.entity.ResultIntervalType;
import com.classet.result.repository.ResultIntervalRepository;
import com.classet.result.repository.ResultIntervalTypeRepository;
import com.classet.result.repository.ResultRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

@ExtendWith(MockitoExtension.class)
class ResultIssueServiceTest {

    @Mock PortfolioAccessService accessService;
    @Mock PortfolioRepository portfolioRepository;
    @Mock ResultRepository resultRepository;
    @Mock ResultIntervalRepository intervalRepository;
    @Mock ResultIntervalTypeRepository intervalTypeRepository;
    @Mock IssueDatasetVersionRepository versionRepository;
    @Mock EconomicIssueRepository issueRepository;
    ResultIssueService service;

    @BeforeEach
    void setUp() {
        service = new ResultIssueService(accessService, portfolioRepository, resultRepository,
                intervalRepository, intervalTypeRepository, versionRepository, issueRepository,
                new EconomicIssueResponseMapper(new ObjectMapper()));
    }

    @Test
    void activeVersionIsMissingReturnsNotAvailableWithoutFailingBacktest() {
        Portfolio portfolio = portfolio(1L);
        Result result = result(11L, 1L, null);
        ResultInterval interval = interval(21L, 11L, "2020-02-01", "2020-02-10");
        common(portfolio, result, List.of(interval));
        when(intervalTypeRepository.findByIdIntervalIdIn(List.of(21L)))
                .thenReturn(List.of(new ResultIntervalType(21L, IntervalType.MDD)));
        when(versionRepository.findActiveEconomicIssues()).thenReturn(Optional.empty());

        ResultIssuesResponse response = service.get(7L, 1L);

        assertThat(response.dataStatus()).isEqualTo(ResultIssuesResponse.DataStatus.NOT_AVAILABLE);
        assertThat(response.issueDataVersion()).isNull();
        assertThat(response.intervals().getFirst().coverageStatus()).isNull();
        assertThat(response.intervals().getFirst().issues()).isEmpty();
    }

    @Test
    void returnsCoverageAndDeterministicDateOverlapMatches() {
        Portfolio portfolio = portfolio(1L);
        Result result = result(11L, 1L, "issues-v1");
        ResultInterval covered = interval(21L, 11L, "2020-02-01", "2020-02-10");
        ResultInterval partial = interval(22L, 11L, "2020-02-08", "2020-02-15");
        ResultInterval outside = interval(23L, 11L, "2019-01-01", "2019-01-02");
        common(portfolio, result, List.of(covered, partial, outside));
        when(intervalTypeRepository.findByIdIntervalIdIn(List.of(21L, 22L, 23L))).thenReturn(List.of(
                new ResultIntervalType(21L, IntervalType.MDD),
                new ResultIntervalType(22L, IntervalType.DOWN20),
                new ResultIntervalType(23L, IntervalType.UP20)));
        IssueDatasetVersion dataset = dataset(31L, "issues-v1", "2020-02-01", "2020-02-10");
        when(versionRepository.findByDatasetKindAndDatasetVersion(
                IssueDatasetVersion.KIND_ECONOMIC_ISSUES, "issues-v1")).thenReturn(Optional.of(dataset));
        EconomicIssue shortHigh = issue(1L, "짧은 이슈", "2020-02-05", "2020-02-05", "0.99");
        EconomicIssue longLow = issue(2L, "긴 이슈", "2020-02-03", "2020-02-07", "0.50");
        when(issueRepository.findPublishedOverlapping(31L,
                LocalDate.of(2019, 1, 1), LocalDate.of(2020, 2, 15)))
                .thenReturn(List.of(shortHigh, longLow));

        ResultIssuesResponse response = service.get(7L, 1L);

        assertThat(response.dataStatus()).isEqualTo(ResultIssuesResponse.DataStatus.AVAILABLE);
        assertThat(response.matchingPolicyVersion()).isEqualTo("DATE_OVERLAP_V1");
        assertThat(response.coverage().startDate()).isEqualTo("2020-02-01");
        assertThat(response.intervals()).extracting(ResultIssuesResponse.IntervalIssuesResponse::coverageStatus)
                .containsExactly(ResultIssuesResponse.CoverageStatus.COVERED,
                        ResultIssuesResponse.CoverageStatus.PARTIAL,
                        ResultIssuesResponse.CoverageStatus.OUT_OF_RANGE);
        assertThat(response.intervals().getFirst().issues()).extracting(issue -> issue.title())
                .containsExactly("긴 이슈", "짧은 이슈");
        assertThat(response.intervals().getFirst().issues().getFirst().confirmedFacts())
                .containsExactly("확인된 사실");
        assertThat(response.intervals().getFirst().issues().getFirst().factSourceLinks())
                .singleElement().satisfies(link -> {
                    assertThat(link.factIndex()).isZero();
                    assertThat(link.sources()).singleElement().satisfies(source -> {
                        assertThat(source.publisher()).isEqualTo("한국은행");
                        assertThat(source.url()).isEqualTo("https://www.bok.or.kr/news");
                    });
                });
        assertThat(response.intervals().getFirst().issues().getFirst().possibleImpactPaths().getFirst().type())
                .isEqualTo("STOCK");
        assertThat(response.intervals().get(2).issues()).isEmpty();
    }

    @Test
    void firstLookupPinsOneActiveVersionToOriginalAndComparisonFamily() {
        Portfolio parent = portfolio(1L);
        Portfolio child = Portfolio.comparison(7L, 1_000_000L, 0L, 0L, 1_000_000L,
                LocalDate.of(2020, 1, 1), LocalDate.of(2020, 12, 31), 1L,
                com.classet.rehearsal.entity.ComparisonType.MAX_RETURN);
        ReflectionTestUtils.setField(child, "id", 2L);
        Result parentResult = result(11L, 1L, null);
        Result childResult = result(12L, 2L, null);
        IssueDatasetVersion dataset = dataset(31L, "issues-v1", "2020-01-01", "2020-12-31");
        when(accessService.getOwnedPortfolio(1L, 7L)).thenReturn(parent);
        when(resultRepository.findByPortfolioId(1L)).thenReturn(Optional.of(parentResult));
        when(intervalRepository.findByResultIdOrderByStartDateAscIdAsc(11L)).thenReturn(List.of());
        when(portfolioRepository.findByParentPortfolioIdOrderByIdAsc(1L)).thenReturn(List.of(child));
        when(resultRepository.findByPortfolioIdInOrderByPortfolioIdAsc(List.of(1L, 2L))).thenReturn(List.of(parentResult, childResult));
        when(resultRepository.findFamilyForUpdate(List.of(1L, 2L))).thenReturn(List.of(parentResult, childResult));
        when(versionRepository.findActiveEconomicIssues()).thenReturn(Optional.of(dataset));
        when(versionRepository.findByDatasetKindAndDatasetVersion(
                IssueDatasetVersion.KIND_ECONOMIC_ISSUES, "issues-v1")).thenReturn(Optional.of(dataset));

        ResultIssuesResponse response = service.get(7L, 1L);

        assertThat(response.issueDataVersion()).isEqualTo("issues-v1");
        assertThat(parentResult.getIssueDataVersion()).isEqualTo("issues-v1");
        assertThat(childResult.getIssueDataVersion()).isEqualTo("issues-v1");
    }

    private void common(Portfolio portfolio, Result result, List<ResultInterval> intervals) {
        when(accessService.getOwnedPortfolio(1L, 7L)).thenReturn(portfolio);
        when(resultRepository.findByPortfolioId(1L)).thenReturn(Optional.of(result));
        when(intervalRepository.findByResultIdOrderByStartDateAscIdAsc(11L)).thenReturn(intervals);
        when(portfolioRepository.findByParentPortfolioIdOrderByIdAsc(1L)).thenReturn(List.of());
        when(resultRepository.findByPortfolioIdInOrderByPortfolioIdAsc(List.of(1L))).thenReturn(List.of(result));
    }

    private static Portfolio portfolio(Long id) {
        Portfolio portfolio = new Portfolio(7L, 1_000_000L, 0L, 0L, 1_000_000L,
                LocalDate.of(2020, 1, 1), LocalDate.of(2020, 12, 31));
        ReflectionTestUtils.setField(portfolio, "id", id);
        return portfolio;
    }

    private static Result result(Long id, Long portfolioId, String issueVersion) {
        Result result = new Result(portfolioId, LocalDate.of(2020, 1, 1), LocalDate.of(2020, 12, 31),
                1_000_000L, BigDecimal.ZERO, BigDecimal.ZERO, 1, "finance-v1", "calc-v1", issueVersion);
        ReflectionTestUtils.setField(result, "id", id);
        return result;
    }

    private static ResultInterval interval(Long id, Long resultId, String start, String end) {
        ResultInterval interval = new ResultInterval(resultId, LocalDate.parse(start), LocalDate.parse(end), BigDecimal.ZERO);
        ReflectionTestUtils.setField(interval, "id", id);
        return interval;
    }

    private static IssueDatasetVersion dataset(Long id, String version, String start, String end) {
        IssueDatasetVersion dataset = new IssueDatasetVersion(IssueDatasetVersion.KIND_ECONOMIC_ISSUES, version,
                "schema", Instant.parse("2020-02-11T00:00:00Z"), LocalDate.parse(start), LocalDate.parse(end),
                false, "GDELT", false, 2, "a".repeat(64), "b".repeat(64), "policy", "{}", Instant.now());
        ReflectionTestUtils.setField(dataset, "id", id);
        return dataset;
    }

    private static EconomicIssue issue(Long id, String title, String start, String end, String score) {
        return new EconomicIssue(new EconomicIssueId(31L, id), title, "MONETARY_POLICY",
                LocalDate.parse(start), LocalDate.parse(end), "DAILY", new BigDecimal(score), "PUBLISHED",
                "v2.8", true, "AUTOMATED_EVIDENCE_CHECK",
                "[{\"text\":\"확인된 사실\",\"sourceIds\":[\"S1\"]}]",
                "[{\"sourceId\":\"S1\",\"publisher\":\"한국은행\",\"title\":\"금리 발표\",\"url\":\"https://www.bok.or.kr/news\",\"publishedAt\":\"2020-02-01T00:00:00Z\",\"sourceType\":\"OFFICIAL\"}]",
                "[\"RISK_OFF\"]",
                "[\"항공\"]", "[\"STOCK\"]",
                "[{\"text\":\"주식 영향 가능 경로\",\"relatedAssets\":[\"STOCK\"]}]", "[]");
    }
}
