package com.classet.interpretation.dto;

import com.classet.result.dto.AssetRatioResponse;
import com.classet.result.dto.ResultIntervalResponse;
import com.classet.result.dto.ResultVersionResponse;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/**
 * 결과 해석 묶음. 계산으로 확인한 사실, 규칙으로 고른 개념 설명과 한계, 성찰 질문을 담는다.
 *
 * <p>경제 이슈(출처로 확인한 사건)는 담지 않는다. 화면이 {@code /api/result/issues} 응답과
 * {@code eventConceptLinks}로 조립한다. 사실 문장의 숫자는 {@code {{factId}}} 자리표시자이며 화면이
 * {@code value}와 {@code unit}으로 채운다.
 *
 * @param portfolioId       해석한 원본 Portfolio ID
 * @param resultId          해석한 Result ID
 * @param ruleVersion       개념 선택 규칙 버전
 * @param catalogVersion    개념 카탈로그 버전
 * @param versions          Result에 고정된 데이터·정책 버전
 * @param overview          전체 기간 범위(scopeId {@code P})
 * @param intervals         주요 변동 구간 범위(화면 번호 순, {@code I1}~{@code I3})
 * @param concepts          개념 카드 전체
 * @param misconceptions    흔한 오해 전체
 * @param eventConceptLinks 경제 이슈 macroVariable 코드(모든 이슈는 {@code *})에서 개념 ID로 가는 매핑
 * @param capabilities      화면이 켤 수 있는 부가 기능
 */
public record ResultInterpretationResponse(
        Long portfolioId,
        Long resultId,
        String ruleVersion,
        String catalogVersion,
        ResultVersionResponse versions,
        Scope overview,
        List<Scope> intervals,
        List<Concept> concepts,
        List<Misconception> misconceptions,
        Map<String, List<String>> eventConceptLinks,
        Capabilities capabilities
) {

    /**
     * 전체 기간 또는 한 구간의 해석.
     *
     * @param scopeId          {@code P} 또는 {@code I1}~{@code I3}
     * @param intervalId       구간 ID. 전체 기간은 null
     * @param types            구간 유형. 전체 기간은 빈 목록
     * @param keyFactId        가장 먼저 크게 보여줄 사실
     * @param explanations     규칙이 고른 개념(최대 3개)
     * @param misconceptionIds 함께 보여줄 흔한 오해(최대 2개)
     * @param limits           이 범위의 해석 한계 문장
     */
    public record Scope(
            String scopeId,
            Long intervalId,
            List<ResultIntervalResponse.Type> types,
            LocalDate startDate,
            LocalDate endDate,
            String keyFactId,
            List<Fact> facts,
            List<Explanation> explanations,
            List<String> misconceptionIds,
            Question question,
            List<String> limits
    ) {
    }

    /**
     * 계산으로 확인한 사실 하나.
     *
     * @param asset 자산군 사실이면 자산군, 아니면 null
     * @param value 소수 값. 0.12는 12%, 기여도 0.03은 3%p
     * @param text  숫자 자리에 {@code {{id}}}가 들어 있는 문장
     */
    public record Fact(
            String id,
            FactKind kind,
            AssetRatioResponse.Type asset,
            BigDecimal value,
            FactUnit unit,
            String text
    ) {
    }

    /** 사실의 종류. */
    public enum FactKind {
        PORTFOLIO_RETURN,
        MAX_DRAWDOWN,
        ASSET_START_WEIGHT,
        ASSET_END_WEIGHT,
        ASSET_RETURN,
        ASSET_CONTRIBUTION,
        TOP_POSITIVE,
        TOP_NEGATIVE
    }

    /** 화면 표시 형식. RATE는 부호 있는 %, RATE_POINT는 부호 있는 %p, WEIGHT는 부호 없는 %. */
    public enum FactUnit {
        RATE,
        RATE_POINT,
        WEIGHT
    }

    /**
     * 규칙이 고른 개념과 그 근거가 된 사실.
     *
     * @param ruleId        고른 규칙(interp-rules.v1의 O1~O6, I1~I9)
     * @param reasonFactIds 이 개념을 고른 근거 사실 ID
     */
    public record Explanation(String ruleId, String conceptId, List<String> reasonFactIds) {
    }

    /** 채점하지 않는 성찰 질문. */
    public record Question(String id, String text, List<Choice> choices) {
    }

    /**
     * @param followUpConceptIds 이 선택지 뒤에 먼저 보여줄 개념 순서
     * @param easier             true면 개념의 쉬운 설명을 먼저 보여준다
     */
    public record Choice(String id, String label, List<String> followUpConceptIds, boolean easier) {
    }

    /** 검수한 개념 카드. 문장에 숫자가 없다. */
    public record Concept(
            String id,
            String title,
            String body,
            String easierBody,
            String limit,
            LearningRef learningRef,
            List<String> misconceptionIds
    ) {
    }

    /** 흔한 오해와 바로잡는 설명. */
    public record Misconception(String id, String claim, String correction, LearningRef learningRef) {
    }

    /** 다시 읽을 학습 위치. pageId가 null이면 링크 없이 라벨만 보여준다. */
    public record LearningRef(Integer chapterId, String bundleId, String pageId, String label) {
    }

    /** @param tutorAvailable AI 튜터를 켤 수 있는지 */
    public record Capabilities(boolean tutorAvailable) {
    }
}
