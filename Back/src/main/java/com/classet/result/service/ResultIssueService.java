package com.classet.result.service;

import com.classet.engine.api.IssueRef;
import com.classet.engine.core.IssueMatcher;
import com.classet.global.exception.BusinessException;
import com.classet.global.exception.CommonErrorCode;
import com.classet.issue.entity.EconomicIssue;
import com.classet.issue.entity.IssueDatasetVersion;
import com.classet.issue.repository.EconomicIssueRepository;
import com.classet.issue.repository.IssueDatasetVersionRepository;
import com.classet.issue.service.EconomicIssueResponseMapper;
import com.classet.rehearsal.entity.Portfolio;
import com.classet.rehearsal.repository.PortfolioRepository;
import com.classet.rehearsal.service.PortfolioAccessService;
import com.classet.result.dto.MatchedIssueResponse;
import com.classet.result.dto.ResultIntervalResponse;
import com.classet.result.dto.ResultIssuesResponse;
import com.classet.result.entity.Result;
import com.classet.result.entity.ResultInterval;
import com.classet.result.entity.ResultIntervalType;
import com.classet.result.exception.ResultErrorCode;
import com.classet.result.repository.ResultIntervalRepository;
import com.classet.result.repository.ResultIntervalTypeRepository;
import com.classet.result.repository.ResultRepository;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 백테스트 계산 후 ResultInterval과 경제 이슈를 날짜로만 매칭한다. */
@Service
public class ResultIssueService {

    private static final String AVAILABLE_NOTE =
            "이 데이터셋은 기간 내 모든 경제 이슈를 보장하지 않습니다.";
    private static final String UNAVAILABLE_NOTE = "경제 이슈 데이터가 아직 준비되지 않았습니다.";

    private final PortfolioAccessService accessService;
    private final PortfolioRepository portfolioRepository;
    private final ResultRepository resultRepository;
    private final ResultIntervalRepository intervalRepository;
    private final ResultIntervalTypeRepository intervalTypeRepository;
    private final IssueDatasetVersionRepository versionRepository;
    private final EconomicIssueRepository issueRepository;
    private final EconomicIssueResponseMapper responseMapper;

    public ResultIssueService(
            PortfolioAccessService accessService,
            PortfolioRepository portfolioRepository,
            ResultRepository resultRepository,
            ResultIntervalRepository intervalRepository,
            ResultIntervalTypeRepository intervalTypeRepository,
            IssueDatasetVersionRepository versionRepository,
            EconomicIssueRepository issueRepository,
            EconomicIssueResponseMapper responseMapper) {
        this.accessService = accessService;
        this.portfolioRepository = portfolioRepository;
        this.resultRepository = resultRepository;
        this.intervalRepository = intervalRepository;
        this.intervalTypeRepository = intervalTypeRepository;
        this.versionRepository = versionRepository;
        this.issueRepository = issueRepository;
        this.responseMapper = responseMapper;
    }

    @Transactional
    public ResultIssuesResponse get(Long userId, Long portfolioId) {
        if (portfolioId == null || portfolioId <= 0) {
            throw new BusinessException(CommonErrorCode.INVALID_REQUEST);
        }
        Portfolio portfolio = accessService.getOwnedPortfolio(portfolioId, userId);
        Result result = resultRepository.findByPortfolioId(portfolioId)
                .orElseThrow(() -> new BusinessException(ResultErrorCode.RESULT_NOT_FOUND));
        // 정책은 Result 에 고정되고 DB 트리거가 변경을 막는다. 재현성이 목적이므로
        // 지원 정책이 하나뿐이면 옛 Result 가 전부 500 이 된다. 둘 다 처리한다.
        String matchingPolicy = result.getMatchingPolicyVersion();
        if (!Result.DEFAULT_MATCHING_POLICY_VERSION.equals(matchingPolicy)
                && !Result.LEGACY_MATCHING_POLICY_VERSION.equals(matchingPolicy)) {
            throw new BusinessException(CommonErrorCode.INTERNAL_SERVER_ERROR);
        }

        List<ResultInterval> intervals = intervalRepository.findByResultIdOrderByStartDateAscIdAsc(result.getId());
        Map<Long, List<ResultIntervalResponse.Type>> types = types(intervals);
        String issueDataVersion = resolveFamilyVersion(portfolio, result);
        if (issueDataVersion == null) {
            return unavailable(portfolioId, result, intervals, types);
        }

        IssueDatasetVersion dataset = versionRepository.findByDatasetKindAndDatasetVersion(
                        IssueDatasetVersion.KIND_ECONOMIC_ISSUES, issueDataVersion)
                .orElseThrow(() -> new BusinessException(CommonErrorCode.INTERNAL_SERVER_ERROR));
        List<EconomicIssue> candidates = candidates(dataset, intervals);
        Map<Long, EconomicIssue> issueById = candidates.stream().collect(Collectors.toMap(
                issue -> issue.getId().getIssueId(), Function.identity(), (left, right) -> left));

        List<ResultIssuesResponse.IntervalIssuesResponse> intervalResponses = new ArrayList<>(intervals.size());
        for (ResultInterval interval : intervals) {
            ResultIssuesResponse.CoverageStatus coverageStatus = coverageStatus(dataset, interval);
            List<MatchedIssueResponse> matched = coverageStatus == ResultIssuesResponse.CoverageStatus.OUT_OF_RANGE
                    ? List.of()
                    : matched(interval, candidates, issueById, matchingPolicy);
            intervalResponses.add(new ResultIssuesResponse.IntervalIssuesResponse(
                    interval.getId(), types.getOrDefault(interval.getId(), List.of()),
                    interval.getStartDate(), interval.getEndDate(), coverageStatus, matched));
        }

        return new ResultIssuesResponse(portfolioId, result.getId(), issueDataVersion,
                ResultIssuesResponse.DataStatus.AVAILABLE, ResultIssuesResponse.MatchMode.DATE_OVERLAP,
                result.getMatchingPolicyVersion(), IssueMatcher.DEFAULT_LIMIT,
                new ResultIssuesResponse.CoverageResponse(dataset.getCoverageStartDate(),
                        dataset.getCoverageEndDate(), dataset.isCoverageComplete(), AVAILABLE_NOTE),
                List.copyOf(intervalResponses));
    }

    private String resolveFamilyVersion(Portfolio portfolio, Result requestedResult) {
        Long rootId = portfolio.getParentPortfolioId() == null ? portfolio.getId() : portfolio.getParentPortfolioId();
        List<Long> portfolioIds = new ArrayList<>();
        portfolioIds.add(rootId);
        portfolioRepository.findByParentPortfolioIdOrderByIdAsc(rootId).stream()
                .map(Portfolio::getId).forEach(portfolioIds::add);

        List<Result> family = resultRepository.findByPortfolioIdInOrderByPortfolioIdAsc(portfolioIds);
        Set<String> pinned = pinnedVersions(family);
        if (pinned.size() > 1) {
            throw new BusinessException(CommonErrorCode.INTERNAL_SERVER_ERROR);
        }
        boolean hasNull = family.stream().anyMatch(member -> member.getIssueDataVersion() == null);
        if (!hasNull) {
            return requestedResult.getIssueDataVersion();
        }
        if (pinned.isEmpty() && versionRepository.findActiveEconomicIssues().isEmpty()) {
            return null;
        }

        family = resultRepository.findFamilyForUpdate(portfolioIds);
        pinned = pinnedVersions(family);
        if (pinned.size() > 1) {
            throw new BusinessException(CommonErrorCode.INTERNAL_SERVER_ERROR);
        }
        String version = pinned.stream().findFirst().orElseGet(() -> versionRepository.findActiveEconomicIssues()
                .map(IssueDatasetVersion::getDatasetVersion).orElse(null));
        if (version == null) {
            return null;
        }
        for (Result member : family) {
            if (member.getIssueDataVersion() == null) {
                member.pinIssueDataVersion(version);
            }
        }
        resultRepository.flush();
        return version;
    }

    private static Set<String> pinnedVersions(List<Result> family) {
        return family.stream().map(Result::getIssueDataVersion)
                .filter(version -> version != null).collect(Collectors.toCollection(LinkedHashSet::new));
    }

    private List<EconomicIssue> candidates(IssueDatasetVersion dataset, List<ResultInterval> intervals) {
        if (intervals.isEmpty()) {
            return List.of();
        }
        LocalDate start = intervals.stream().map(ResultInterval::getStartDate).min(LocalDate::compareTo).orElseThrow();
        LocalDate end = intervals.stream().map(ResultInterval::getEndDate).max(LocalDate::compareTo).orElseThrow();
        return issueRepository.findPublishedOverlapping(dataset.getId(), start, end);
    }

    private List<MatchedIssueResponse> matched(ResultInterval interval, List<EconomicIssue> candidates,
                                                Map<Long, EconomicIssue> issueById, String matchingPolicy) {
        List<IssueRef> refs = candidates.stream()
                .map(issue -> new IssueRef(issue.getId().getIssueId(), issue.getEventStartDate(),
                        issue.getEventEndDate(), issue.getScore().doubleValue(), issue.getEventType(),
                        issue.getPublisherCount(), issue.getArticleCount(), issue.getBurstEvidence(),
                        responseMapper.channelsOf(issue)))
                .toList();
        List<IssueRef> selected = IssueMatcher.match(interval.getStartDate(), interval.getEndDate(), refs,
                IssueMatcher.DEFAULT_LIMIT, matchingPolicy);
        List<MatchedIssueResponse> response = new ArrayList<>(selected.size());
        for (int index = 0; index < selected.size(); index++) {
            EconomicIssue issue = issueById.get(selected.get(index).issueId());
            response.add(responseMapper.toMatched(issue, index + 1, interval.getStartDate(), interval.getEndDate()));
        }
        return List.copyOf(response);
    }

    private Map<Long, List<ResultIntervalResponse.Type>> types(List<ResultInterval> intervals) {
        if (intervals.isEmpty()) {
            return Map.of();
        }
        List<Long> ids = intervals.stream().map(ResultInterval::getId).toList();
        Map<Long, EnumSet<ResultIntervalResponse.Type>> grouped = new HashMap<>();
        for (ResultIntervalType type : intervalTypeRepository.findByIdIntervalIdIn(ids)) {
            grouped.computeIfAbsent(type.getId().getIntervalId(), ignored -> EnumSet.noneOf(ResultIntervalResponse.Type.class))
                    .add(ResultIntervalResponse.Type.valueOf(type.getType().name()));
        }
        Map<Long, List<ResultIntervalResponse.Type>> response = new HashMap<>();
        grouped.forEach((id, values) -> response.put(id, List.copyOf(values)));
        return response;
    }

    private static ResultIssuesResponse.CoverageStatus coverageStatus(
            IssueDatasetVersion dataset, ResultInterval interval) {
        if (interval.getEndDate().isBefore(dataset.getCoverageStartDate())
                || interval.getStartDate().isAfter(dataset.getCoverageEndDate())) {
            return ResultIssuesResponse.CoverageStatus.OUT_OF_RANGE;
        }
        if (!interval.getStartDate().isBefore(dataset.getCoverageStartDate())
                && !interval.getEndDate().isAfter(dataset.getCoverageEndDate())) {
            return ResultIssuesResponse.CoverageStatus.COVERED;
        }
        return ResultIssuesResponse.CoverageStatus.PARTIAL;
    }

    private ResultIssuesResponse unavailable(
            Long portfolioId, Result result, List<ResultInterval> intervals,
            Map<Long, List<ResultIntervalResponse.Type>> types) {
        List<ResultIssuesResponse.IntervalIssuesResponse> responseIntervals = intervals.stream()
                .map(interval -> new ResultIssuesResponse.IntervalIssuesResponse(
                        interval.getId(), types.getOrDefault(interval.getId(), List.of()),
                        interval.getStartDate(), interval.getEndDate(), null, List.of()))
                .toList();
        return new ResultIssuesResponse(portfolioId, result.getId(), null,
                ResultIssuesResponse.DataStatus.NOT_AVAILABLE, ResultIssuesResponse.MatchMode.DATE_OVERLAP,
                result.getMatchingPolicyVersion(), IssueMatcher.DEFAULT_LIMIT,
                new ResultIssuesResponse.CoverageResponse(null, null, false, UNAVAILABLE_NOTE), responseIntervals);
    }
}
