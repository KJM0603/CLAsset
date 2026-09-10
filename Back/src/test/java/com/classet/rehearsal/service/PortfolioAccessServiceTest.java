package com.classet.rehearsal.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.classet.global.exception.BusinessException;
import com.classet.rehearsal.entity.Portfolio;
import com.classet.rehearsal.exception.PortfolioErrorCode;
import com.classet.rehearsal.repository.PortfolioRepository;
import java.time.LocalDate;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class PortfolioAccessServiceTest {

    private static final Long PORTFOLIO_ID = 1L;
    private static final Long OWNER_ID = 7L;

    @Mock
    private PortfolioRepository portfolioRepository;

    private PortfolioAccessService portfolioAccessService;

    @BeforeEach
    void setUp() {
        portfolioAccessService = new PortfolioAccessService(portfolioRepository);
    }

    @Test
    void returnsPortfolioOwnedByAuthenticatedUser() {
        Portfolio portfolio = portfolio(OWNER_ID);
        when(portfolioRepository.findById(PORTFOLIO_ID)).thenReturn(Optional.of(portfolio));

        Portfolio result = portfolioAccessService.getOwnedPortfolio(PORTFOLIO_ID, OWNER_ID);

        assertThat(result).isSameAs(portfolio);
        verify(portfolioRepository).findById(PORTFOLIO_ID);
    }

    @Test
    void throwsNotFoundWhenPortfolioDoesNotExist() {
        when(portfolioRepository.findById(PORTFOLIO_ID)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> portfolioAccessService.getOwnedPortfolio(PORTFOLIO_ID, OWNER_ID))
                .isInstanceOf(BusinessException.class)
                .satisfies(exception -> assertThat(((BusinessException) exception).getErrorCode())
                        .isEqualTo(PortfolioErrorCode.PORTFOLIO_NOT_FOUND));

        verify(portfolioRepository).findById(PORTFOLIO_ID);
    }

    @Test
    void throwsAccessDeniedWhenPortfolioBelongsToAnotherUser() {
        Portfolio portfolio = portfolio(99L);
        when(portfolioRepository.findById(PORTFOLIO_ID)).thenReturn(Optional.of(portfolio));

        assertThatThrownBy(() -> portfolioAccessService.getOwnedPortfolio(PORTFOLIO_ID, OWNER_ID))
                .isInstanceOf(BusinessException.class)
                .satisfies(exception -> assertThat(((BusinessException) exception).getErrorCode())
                        .isEqualTo(PortfolioErrorCode.PORTFOLIO_ACCESS_DENIED));

        verify(portfolioRepository).findById(PORTFOLIO_ID);
    }

    private Portfolio portfolio(Long userId) {
        return new Portfolio(
                userId,
                10_000_000L,
                3_000_000L,
                2_000_000L,
                1_000_000L,
                LocalDate.of(2020, 1, 1),
                LocalDate.of(2024, 12, 31));
    }
}
