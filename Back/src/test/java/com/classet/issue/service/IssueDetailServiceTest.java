package com.classet.issue.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

import com.classet.global.exception.BusinessException;
import com.classet.issue.entity.EconomicIssue;
import com.classet.issue.entity.EconomicIssueId;
import com.classet.issue.entity.IssueDatasetVersion;
import com.classet.issue.exception.IssueErrorCode;
import com.classet.issue.repository.EconomicIssueRepository;
import com.classet.issue.repository.IssueDatasetVersionRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

@ExtendWith(MockitoExtension.class)
class IssueDetailServiceTest {
    @Mock IssueDatasetVersionRepository versions;
    @Mock EconomicIssueRepository issues;

    @Test
    void returnsOnlyPublishedIssueFromRequestedVersion() {
        IssueDatasetVersion version = version();
        EconomicIssue issue = issue();
        when(versions.findByDatasetKindAndDatasetVersion(IssueDatasetVersion.KIND_ECONOMIC_ISSUES, "issues-v1"))
                .thenReturn(Optional.of(version));
        when(issues.findByIdDatasetVersionIdAndIdIssueIdAndPublicationStatus(3L, 9L, "PUBLISHED"))
                .thenReturn(Optional.of(issue));
        IssueDetailService service = new IssueDetailService(versions, issues,
                new EconomicIssueResponseMapper(new ObjectMapper()));

        var response = service.get(9L, "issues-v1");

        assertThat(response.issueDataVersion()).isEqualTo("issues-v1");
        assertThat(response.issueId()).isEqualTo(9L);
        assertThat(response.confirmedFacts()).containsExactly("확인 사실");
        assertThat(response.factSourceLinks()).singleElement().satisfies(link -> {
            assertThat(link.factIndex()).isZero();
            assertThat(link.sources()).singleElement().satisfies(source -> {
                assertThat(source.url()).isEqualTo("https://www.bok.or.kr/news");
                assertThat(source.sourceType()).isEqualTo("OFFICIAL");
            });
        });
    }

    @Test
    void distinguishesMissingVersionFromMissingIssue() {
        IssueDetailService service = new IssueDetailService(versions, issues,
                new EconomicIssueResponseMapper(new ObjectMapper()));
        when(versions.findByDatasetKindAndDatasetVersion(IssueDatasetVersion.KIND_ECONOMIC_ISSUES, "missing"))
                .thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.get(9L, "missing"))
                .isInstanceOfSatisfying(BusinessException.class, error ->
                        assertThat(error.getErrorCode()).isEqualTo(IssueErrorCode.ISSUE_DATA_VERSION_NOT_FOUND));

        IssueDatasetVersion version = version();
        when(versions.findByDatasetKindAndDatasetVersion(IssueDatasetVersion.KIND_ECONOMIC_ISSUES, "issues-v1"))
                .thenReturn(Optional.of(version));
        when(issues.findByIdDatasetVersionIdAndIdIssueIdAndPublicationStatus(3L, 99L, "PUBLISHED"))
                .thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.get(99L, "issues-v1"))
                .isInstanceOfSatisfying(BusinessException.class, error ->
                        assertThat(error.getErrorCode()).isEqualTo(IssueErrorCode.ISSUE_NOT_FOUND));
    }

    private static IssueDatasetVersion version() {
        IssueDatasetVersion version = new IssueDatasetVersion(IssueDatasetVersion.KIND_ECONOMIC_ISSUES, "issues-v1",
                "schema", Instant.now(), LocalDate.of(2020, 1, 1), LocalDate.of(2020, 12, 31), false,
                "GDELT", false, 1, "a".repeat(64), "b".repeat(64), "policy", "{}", Instant.now());
        ReflectionTestUtils.setField(version, "id", 3L);
        return version;
    }

    private static EconomicIssue issue() {
        return new EconomicIssue(new EconomicIssueId(3L, 9L), "이슈", "MONETARY_POLICY",
                LocalDate.of(2020, 2, 1), LocalDate.of(2020, 2, 1), "DAILY", BigDecimal.ONE,
                "PUBLISHED", "v2.8", true, "AUTOMATED_EVIDENCE_CHECK",
                "[{\"text\":\"확인 사실\",\"sourceIds\":[\"S1\"]}]",
                "[{\"sourceId\":\"S1\",\"publisher\":\"한국은행\",\"title\":\"금리 발표\",\"url\":\"https://www.bok.or.kr/news\",\"publishedAt\":\"2020-02-01T00:00:00Z\",\"sourceType\":\"OFFICIAL\"}]",
                "[]", "[]", "[]", "[]", "[]");
    }
}
