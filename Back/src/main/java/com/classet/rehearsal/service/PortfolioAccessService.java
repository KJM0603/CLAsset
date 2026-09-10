package com.classet.rehearsal.service;

import com.classet.global.exception.BusinessException;
import com.classet.rehearsal.entity.Portfolio;
import com.classet.rehearsal.exception.PortfolioErrorCode;
import com.classet.rehearsal.repository.PortfolioRepository;
import java.util.Objects;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Portfolio 존재 여부와 로그인 사용자의 소유권을 공통으로 검증한다.
 */
@Service
@Transactional(readOnly = true)
public class PortfolioAccessService {

    private final PortfolioRepository portfolioRepository;

    public PortfolioAccessService(PortfolioRepository portfolioRepository) {
        this.portfolioRepository = portfolioRepository;
    }

    /**
     * Portfolio를 먼저 조회한 뒤 로그인 사용자의 소유인지 확인한다.
     *
     * @param portfolioId 조회할 Portfolio ID
     * @param userId JWT 인증으로 식별한 사용자 ID
     * @return 접근이 허용된 Portfolio
     * @throws BusinessException Portfolio가 없거나 다른 사용자 소유인 경우
     */
    public Portfolio getOwnedPortfolio(Long portfolioId, Long userId) {
        Portfolio portfolio = portfolioRepository.findById(portfolioId)
                .orElseThrow(() -> new BusinessException(
                        PortfolioErrorCode.PORTFOLIO_NOT_FOUND));

        if (!Objects.equals(portfolio.getUserId(), userId)) {
            throw new BusinessException(PortfolioErrorCode.PORTFOLIO_ACCESS_DENIED);
        }

        return portfolio;
    }
}
