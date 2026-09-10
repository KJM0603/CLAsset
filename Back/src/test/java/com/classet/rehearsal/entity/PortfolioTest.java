package com.classet.rehearsal.entity;

import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PortfolioTest {

    @Test
    void archiveStateChangesOnTheSamePortfolio() {
        Portfolio portfolio = portfolio();
        Instant firstSavedAt = Instant.parse("2026-09-09T02:00:00Z");

        assertThat(portfolio.isSaved()).isFalse();
        portfolio.saveToArchive("첫 이름", firstSavedAt);
        assertThat(portfolio.isSaved()).isTrue();
        assertThat(portfolio.getTitle()).isEqualTo("첫 이름");
        assertThat(portfolio.getSavedAt()).isEqualTo(firstSavedAt);

        portfolio.removeFromArchive();
        assertThat(portfolio.isSaved()).isFalse();
        assertThat(portfolio.getTitle()).isEqualTo("첫 이름");
        assertThat(portfolio.getSavedAt()).isEqualTo(firstSavedAt);

        Instant secondSavedAt = Instant.parse("2026-09-09T03:00:00Z");
        portfolio.saveToArchive("다시 저장한 이름", secondSavedAt);
        assertThat(portfolio.isSaved()).isTrue();
        assertThat(portfolio.getTitle()).isEqualTo("다시 저장한 이름");
        assertThat(portfolio.getSavedAt()).isEqualTo(secondSavedAt);
    }

    @Test
    void comparisonPortfolioCannotBeSavedToArchive() {
        Portfolio comparison = Portfolio.comparison(
                1L, 1_000_000L, 200_000L, 200_000L, 200_000L,
                LocalDate.of(2020, 1, 1), LocalDate.of(2025, 1, 1),
                10L, ComparisonType.MAX_RETURN);

        assertThatThrownBy(() -> comparison.saveToArchive(
                "저장 불가", Instant.parse("2026-09-09T02:00:00Z")))
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    void savedComparisonTypeCannotCreateAComparisonChild() {
        assertThatThrownBy(() -> Portfolio.comparison(
                1L, 1_000_000L, 200_000L, 200_000L, 200_000L,
                LocalDate.of(2020, 1, 1), LocalDate.of(2025, 1, 1),
                10L, ComparisonType.SAVED))
                .isInstanceOf(IllegalArgumentException.class);
    }

    private Portfolio portfolio() {
        return new Portfolio(
                1L, 1_000_000L, 0L, 0L, 1_000_000L,
                LocalDate.of(2020, 1, 1), LocalDate.of(2025, 1, 1));
    }
}
