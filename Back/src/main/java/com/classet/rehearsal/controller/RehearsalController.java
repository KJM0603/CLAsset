package com.classet.rehearsal.controller;

import com.classet.rehearsal.dto.AssetQueryRequest;
import com.classet.rehearsal.dto.AssetResponse;
import com.classet.rehearsal.service.AssetQueryService;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 리허설 API (API v6 6장). 인증은 Security 필터 체인이 {@code /api/**}에 강제하므로 여기서 다시 확인하지 않는다.
 *
 * <p>6.2 백테스트 실행은 실행·영속화 서비스와 함께 후속 티켓에서 이 컨트롤러에 추가한다.
 */
@RestController
@RequestMapping("/api/rehearsal")
public class RehearsalController {

    private final AssetQueryService assetQueryService;

    public RehearsalController(AssetQueryService assetQueryService) {
        this.assetQueryService = assetQueryService;
    }

    /**
     * 6.1 투자 종목 조회. {@code type}·{@code startDate} 누락이나 형식 오류는 바인딩 검증이 {@code 400 INVALID_REQUEST}로 돌려준다.
     *
     * @return 선택 가능 목록. 조건에 맞는 종목이 없으면 {@code 200}과 빈 배열
     */
    @GetMapping("/asset")
    public List<AssetResponse> selectableAssets(@Valid @ModelAttribute AssetQueryRequest query) {
        return assetQueryService.findSelectable(query);
    }
}
