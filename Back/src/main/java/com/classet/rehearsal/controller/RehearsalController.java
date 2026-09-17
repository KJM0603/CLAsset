package com.classet.rehearsal.controller;

import com.classet.rehearsal.dto.AssetQueryRequest;
import com.classet.rehearsal.dto.AssetResponse;
import com.classet.rehearsal.dto.BacktestRequest;
import com.classet.rehearsal.service.AssetQueryService;
import com.classet.rehearsal.service.BacktestService;
import com.classet.result.dto.ExecutionResultResponse;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 리허설 API (API v6 6장). 인증은 Security 필터 체인이 {@code /api/**}에 강제하므로 여기서 다시 확인하지 않는다. */
@RestController
@RequestMapping("/api/rehearsal")
public class RehearsalController {

    private final AssetQueryService assetQueryService;
    private final BacktestService backtestService;

    public RehearsalController(AssetQueryService assetQueryService, BacktestService backtestService) {
        this.assetQueryService = assetQueryService;
        this.backtestService = backtestService;
    }

    /**
     * 6.1 투자 종목 조회. {@code type}·{@code startDate}·{@code endDate} 누락이나 형식 오류는
     * 바인딩 검증이 {@code 400 INVALID_REQUEST}로 돌려준다.
     *
     * @return 선택 가능 목록. 조건에 맞는 종목이 없으면 {@code 200}과 빈 배열
     */
    @GetMapping("/asset")
    public List<AssetResponse> selectableAssets(@Valid @ModelAttribute AssetQueryRequest query) {
        return assetQueryService.findSelectable(query);
    }

    /** 6.2 리허설 백테스트를 동기로 실행하고 저장된 최초 결과를 반환한다. */
    @PostMapping("/backtest")
    @ResponseStatus(HttpStatus.CREATED)
    public ExecutionResultResponse runBacktest(
            @AuthenticationPrincipal Long userId,
            @Valid @RequestBody BacktestRequest request) {
        return backtestService.run(userId, request);
    }
}
