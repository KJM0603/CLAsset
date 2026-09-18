package com.classet.tutor;

import com.classet.interpretation.dto.ResultInterpretationResponse;
import com.classet.interpretation.dto.ResultInterpretationResponse.Choice;
import com.classet.interpretation.dto.ResultInterpretationResponse.Concept;
import com.classet.interpretation.dto.ResultInterpretationResponse.Explanation;
import com.classet.interpretation.dto.ResultInterpretationResponse.Fact;
import com.classet.interpretation.dto.ResultInterpretationResponse.FactKind;
import com.classet.interpretation.dto.ResultInterpretationResponse.FactUnit;
import com.classet.interpretation.dto.ResultInterpretationResponse.Misconception;
import com.classet.interpretation.dto.ResultInterpretationResponse.Question;
import com.classet.interpretation.dto.ResultInterpretationResponse.Scope;
import com.classet.issue.dto.PossibleImpactPathResponse;
import com.classet.result.dto.AssetRatioResponse;
import com.classet.result.dto.MatchedIssueResponse;
import com.classet.result.dto.ResultIntervalResponse;
import com.classet.result.dto.ResultIssuesResponse;
import com.classet.result.dto.ResultVersionResponse;
import com.classet.tutor.config.TutorProperties;
import com.classet.tutor.domain.TutorContext;
import com.classet.tutor.domain.TutorStage;
import java.math.BigDecimal;
import java.time.Duration;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/** 튜터 테스트가 함께 쓰는 해석 묶음·이슈·설정 예시. 수치는 테스트용이다. */
public final class TutorTestData {

    public static final LocalDate START = LocalDate.of(2023, 12, 1);
    public static final LocalDate END = LocalDate.of(2024, 12, 30);
    public static final long INTERVAL_ID = 21L;
    public static final long ISSUE_ID = 12L;

    private TutorTestData() {
    }

    public static TutorProperties properties(boolean enabled, String apiKey) {
        return new TutorProperties(enabled, "gpt-test", "minimal", "tutor-v1", 1000,
                new TutorProperties.Gms("http://127.0.0.1:1/v1", apiKey, Duration.ofSeconds(1), Duration.ofSeconds(2)),
                new TutorProperties.Limits(20, 200, 3));
    }

    public static ResultInterpretationResponse pack() {
        Scope overview = new Scope("P", null, List.of(), START, END, "P.RETURN",
                List.of(fact("P.RETURN", FactKind.PORTFOLIO_RETURN, null, "0.108", FactUnit.RATE,
                                "전체 기간 수익률은 {{P.RETURN}}예요."),
                        fact("P.MDD", FactKind.MAX_DRAWDOWN, null, "-0.15", FactUnit.RATE,
                                "기간 중 최대 낙폭은 {{P.MDD}}예요.")),
                List.of(new Explanation("O1", "C.RETURN_VS_MDD", List.of("P.RETURN", "P.MDD"))),
                List.of(), question("이 전략의 전체 결과는 예상했던 것과 비슷했나요?", "C.RETURN_VS_MDD"),
                List.of("과거 결과는 미래를 예측하거나 보장하지 않아요."));
        Scope interval = new Scope("I1", INTERVAL_ID, List.of(ResultIntervalResponse.Type.MDD),
                LocalDate.of(2024, 11, 25), LocalDate.of(2024, 12, 9), "I1.RETURN",
                List.of(fact("I1.RETURN", FactKind.PORTFOLIO_RETURN, null, "-0.1", FactUnit.RATE,
                                "이 구간의 포트폴리오 수익률은 {{I1.RETURN}}예요."),
                        fact("I1.ASSET.BOND.RETURN", FactKind.ASSET_RETURN, AssetRatioResponse.Type.BOND, "-0.04",
                                FactUnit.RATE, "이 구간 채권 자체의 수익률은 {{I1.ASSET.BOND.RETURN}}였어요.")),
                List.of(new Explanation("I1", "C.MDD_DEFINITION", List.of("I1.RETURN")),
                        new Explanation("I5", "C.RATE_BOND_PRICE", List.of("I1.ASSET.BOND.RETURN"))),
                List.of("M.BOND_SAFE_PRINCIPAL"),
                question("이 구간의 결과는 예상했던 것과 비슷했나요?", "C.MDD_DEFINITION"),
                List.of("이 구간에서 관측된 결과예요. 다음 하락에서도 같은 자산이 버틴다는 뜻은 아니에요."));
        return new ResultInterpretationResponse(1L, 11L, "interp-rules.v1", "concept-catalog.v1",
                new ResultVersionResponse("krx-test.v1", "calc-policy-v1.1", "issues-test"),
                overview, List.of(interval), concepts(), misconceptions(),
                Map.of("*", List.of("C.DATE_OVERLAP_NOT_CAUSE"), "INTEREST_RATE", List.of("C.RATE_BOND_PRICE")),
                new ResultInterpretationResponse.Capabilities(true));
    }

    public static Scope interval() {
        return pack().intervals().getFirst();
    }

    public static MatchedIssueResponse issue() {
        return new MatchedIssueResponse(1, 3L, ISSUE_ID, "기준금리 변경 발표", "MONETARY_POLICY",
                LocalDate.of(2024, 11, 28), LocalDate.of(2024, 11, 28), "DAILY",
                List.of("중앙은행이 기준금리를 바꿨다고 발표했다."), List.of(), List.of("INTEREST_RATE"), List.of(),
                List.of("BOND"),
                List.of(new PossibleImpactPathResponse("BOND", "금리 변화는 채권 가격과 수익률에 영향을 줄 수 있습니다.")),
                List.of("다른 요인도 함께 작용했을 수 있다."), null);
    }

    public static ResultIssuesResponse issues() {
        return new ResultIssuesResponse(1L, 11L, "issues-test", ResultIssuesResponse.DataStatus.AVAILABLE,
                ResultIssuesResponse.MatchMode.DATE_OVERLAP, "DATE_OVERLAP_V1", 3,
                new ResultIssuesResponse.CoverageResponse(LocalDate.of(2024, 11, 25), LocalDate.of(2024, 12, 8),
                        false, "안내"),
                List.of(new ResultIssuesResponse.IntervalIssuesResponse(INTERVAL_ID,
                        List.of(ResultIntervalResponse.Type.MDD), LocalDate.of(2024, 11, 25),
                        LocalDate.of(2024, 12, 9), ResultIssuesResponse.CoverageStatus.COVERED, List.of(issue()))));
    }

    public static TutorContext context(TutorStage stage, Scope scope, List<MatchedIssueResponse> events,
                                       String choiceLabel, boolean easier, String message) {
        ResultInterpretationResponse pack = pack();
        return new TutorContext(stage, scope, pack.concepts(), pack.misconceptions(), pack.eventConceptLinks(),
                events, scope.question().text(), choiceLabel, easier, message, List.of());
    }

    public static Fact fact(String id, FactKind kind, AssetRatioResponse.Type asset, String value, FactUnit unit,
                            String text) {
        return new Fact(id, kind, asset, new BigDecimal(value), unit, text);
    }

    private static Question question(String text, String firstConcept) {
        return new Question("Q.EXPECTATION", text, List.of(
                new Choice("EXPECTED", "예상했던 결과예요", List.of(firstConcept), false),
                new Choice("UNEXPECTED", "예상과 달랐어요", List.of(firstConcept), false),
                new Choice("DONT_KNOW", "잘 모르겠어요", List.of(firstConcept), true)));
    }

    private static List<Concept> concepts() {
        return List.of(
                concept("C.RETURN_VS_MDD", "수익률과 최대 낙폭은 함께 읽어요"),
                concept("C.MDD_DEFINITION", "최대 낙폭은 이전 최고점에서 가장 크게 떨어진 폭이에요"),
                concept("C.RATE_BOND_PRICE", "시장금리와 기존 채권 가격은 대체로 반대로 움직여요"),
                concept("C.DATE_OVERLAP_NOT_CAUSE", "날짜가 겹친 사건은 원인으로 확인된 것이 아니에요"),
                concept("C.GOLD_ROLE", "금은 이자 대신 시장가격으로 결과가 정해져요"));
    }

    private static Concept concept(String id, String title) {
        return new Concept(id, title, title + " 본문이에요. 다른 요인도 함께 작용할 수 있어요.",
                title + " 쉬운 설명이에요.", title + " 한계예요.", null, List.of());
    }

    private static List<Misconception> misconceptions() {
        return List.of(
                new Misconception("M.BOND_SAFE_PRINCIPAL", "채권은 원금이 보장된다", "채권에도 가격 변동 위험이 있어요.", null),
                new Misconception("M.SMALL_MDD_LOW_VOLATILITY", "최대 낙폭이 작았으니 오르내림이 적은 전략이다",
                        "최대 낙폭은 가장 크게 떨어진 폭 하나만 보여줘요.", null));
    }
}
