package com.classet.tutor.domain;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * LLM 답을 화면에 내보내기 전의 마지막 검사. 하나라도 어기면 준비된 설명으로 대신한다.
 *
 * <p>구조로 먼저 막는다: 숫자는 {@code {{factId}}}로만, 사실·사건·개념은 이번 묶음에 있는 ID로만 쓸 수 있다.
 * 금지 표현은 데이터 파이프라인 {@code validation.py}의 세 규칙에 튜터용 규칙을 더했다. 정규식은 마지막
 * 방어선일 뿐 문장이 옳다는 보장이 아니며, 설명의 질은 평가로 잰다.
 */
public final class TutorOutputValidator {

    static final int MAX_FEEDBACK = 200;
    static final int MAX_EXPLANATION = 350;
    static final int MAX_LIMIT = 150;
    static final int MAX_QUESTION = 120;
    static final int MAX_CHIPS = 3;
    static final int MAX_CHIP = 24;
    static final String DONT_KNOW_CHIP = "잘 모르겠어요";

    private static final Pattern PLACEHOLDER = Pattern.compile("\\{\\{([^{}]*)}}");
    /** NFKC 정규화 뒤에 검사하므로 전각·동그라미·위첨자 숫자도 여기서 걸린다. */
    private static final Pattern DIGIT = Pattern.compile("[\\p{Nd}%]");
    /** 폭 없는 공백·조이너 같은 보이지 않는 서식 문자. 금지 표현을 쪼개 숨기는 데 쓰일 수 있어 아예 받지 않는다. */
    private static final Pattern INVISIBLE = Pattern.compile("\\p{Cf}");
    private static final Pattern MARKUP = Pattern.compile("(https?://|www\\.|<\\s*/?\\s*[a-zA-Z]|\\{\\{|}})");
    /**
     * 자리표시자 밖에 드러난 내부 ID (C.·M.·Q.·P.·I1~I3.). 화면에 나가면 사용자에게 뜻 없는 기호다.
     * 점 뒤 대문자 세 글자 이상만 본다. "P.E" 같은 약어까지 막으면 멀쩡한 답을 버리게 된다.
     */
    private static final Pattern INTERNAL_ID = Pattern.compile("(?<![A-Za-z0-9])(?:[CMQP]|I[1-3])\\.[A-Z][A-Z0-9_]{2,}");
    private static final Pattern HEDGE = Pattern.compile("수(?:는|도)?\\s*(?:있|없)|가능|대체로|일반적으로");
    private static final Pattern SCOPE_LIMIT = Pattern.compile(
            "(?:해석|단정|보장|확인|계산|예측|반영)(?:하지|되지) 않|(?:자료|근거|계산값|가격 경로)(?:이|가|은|는)? 없"
                    + "|(?:정의|계산|자료|설명) 범위 (?:안에서만|내에서만)|(?:정의|계산|자료|설명)(?:에|으로) 한정");
    private static final Pattern VOLATILITY_NEGATIVE_INFERENCE = Pattern.compile(
            "최대 낙폭이 작다고 변동성도 작다고 (?:바로 )?(?:볼|말할) 수(?:는|도)? 없어요\\.");
    private static final Pattern VOLATILITY_UNAVAILABLE = Pattern.compile(
            "변동성(?:의)? (?:크기|수치|순위)(?:나 미래 움직임)?[을를] (?:말할|확인할|비교할|알|판단할|단정할) 수(?:는|도)? 없어요\\.");
    private static final Pattern CONCEPT_QUESTION = Pattern.compile("뜻|의미|차이|구분|무엇|개념");
    private static final Pattern METRIC_COMPARISON = Pattern.compile("작|크|낮|높|순위|수치|숫자|얼마|가장|적[은다을]|많|심하|안정|큰");
    // Shared with the model payload: only these reviewed definitions bypass the metric-word guard.
    static final List<String> VOLATILITY_DEFINITIONS = List.of(
            "최대 낙폭과 변동성은 다른 개념이에요.",
            "최대 낙폭은 평가 기간의 이전 최고점에서 이후 저점까지 가장 크게 하락한 폭이에요.",
            "변동성은 가격의 오르내림을 설명하는 다른 개념이에요.",
            "최대 낙폭이 작다고 변동성도 작다고 볼 수는 없어요.",
            "이 결과에는 변동성을 비교할 계산값이 없어요.");
    private static final List<Rule> FORBIDDEN = List.of(
            rule("DETERMINISTIC_CAUSALITY", "(유일한 원인|직접적인 원인이다|때문에 (?:반드시 )?(?:상승|하락)했다|caused the market to)"),
            rule("INVESTMENT_RECOMMENDATION", "(매수하라|매도하라|투자해야 한다|수익을 보장|guaranteed return|you should (?:buy|sell))"),
            rule("FUTURE_RETURN_CLAIM", "((?:반드시|확실히) (?:오를|내릴) 것이다|will definitely (?:rise|fall))"),
            rule("CAUSAL_ASSERTION", "(때문에\\s*\\S*\\s*(떨어졌|하락했|손실|올랐|상승했)|원인이\\s*(확인|분명|맞))"),
            rule("ALLOCATION_ADVICE", "((비중|배분)[을를]?\\s*(늘리|줄이|바꾸|높이|낮추)(세요|는\\s*게\\s*좋|시길|는\\s*편이\\s*좋)"
                    + "|(정답|최적|추천)\\s*(비중|배분))"),
            rule("GRADING", "(정확합니다|정답|맞습니다|적중|틀렸|정확(히|하게)\\s*(연결|짚|맞))"),
            rule("UNCOMPUTED_METRIC", "변동성"),
            rule("HINDSIGHT", "(어야\\s*했|더라면)"),
            rule("GENERALIZATION", "다음에도\\s*\\S*\\s*(버틸|버텨|오를|내릴|반복)"),
            rule("SUITABILITY_LABEL", "(안정|성장|공격|적극|초보자)형"));

    /** 이번 턴에서 참조할 수 있는 ID. */
    public record Allowed(Set<String> factIds, Set<Long> issueIds, Set<String> conceptIds, Set<String> misconceptionIds,
                          Set<String> knowledgeIds, boolean ragEnabled) {
        public Allowed(Set<String> factIds, Set<Long> issueIds, Set<String> conceptIds, Set<String> misconceptionIds) {
            this(factIds, issueIds, conceptIds, misconceptionIds, Set.of(), false);
        }
    }

    /** 어긴 규칙 코드 목록. 비어 있으면 통과다. */
    public List<String> validate(TutorModelOutput output, Allowed allowed) {
        if (output == null) {
            return List.of("OUTPUT_MISSING");
        }
        List<String> errors = new ArrayList<>();
        boolean volatilityDefinition = allowed.ragEnabled() && allowed.knowledgeIds().contains("N09")
                && output.knowledgeRefs() != null && output.knowledgeRefs().contains("N09");
        if (allowed.ragEnabled()) {
            if (!"ANSWER".equals(output.intent())) {
                errors.add("INVALID_ANSWER_INTENT");
            }
            refs(output.knowledgeRefs(), allowed.knowledgeIds(), "UNKNOWN_KNOWLEDGE_REF", errors);
            if (!"SUFFICIENT".equals(output.evidenceStatus())) {
                errors.add("EVIDENCE_NOT_SUFFICIENT");
            }
            if (output.knowledgeRefs() == null || output.knowledgeRefs().isEmpty()) {
                errors.add("KNOWLEDGE_REF_REQUIRED");
            }
        }
        refs(output.factRefs(), allowed.factIds(), "UNKNOWN_FACT_REF", errors);
        refs(output.issueRefs(), allowed.issueIds(), "UNKNOWN_ISSUE_REF", errors);
        refs(output.conceptRefs(), allowed.conceptIds(), "UNKNOWN_CONCEPT_REF", errors);
        refs(output.misconceptionRefs(), allowed.misconceptionIds(), "UNKNOWN_MISCONCEPTION_REF", errors);
        text("feedback", output.feedback(), MAX_FEEDBACK, true, allowed, false, errors);
        text("explanation", output.explanation(), MAX_EXPLANATION, true, allowed, volatilityDefinition, errors);
        text("limit", output.limit(), MAX_LIMIT, false, allowed, volatilityDefinition, errors);
        if (output.explanation() != null && !HEDGE.matcher(output.explanation()).find()
                && !(volatilityDefinition && onlyReviewedDefinitions(output.explanation()))
                && !(allowed.ragEnabled() && hasScopeLimit(output.limit()))) {
            errors.add("explanation:NOT_HEDGED");
        }
        TutorModelOutput.CheckQuestion question = output.checkQuestion();
        if (question == null) {
            errors.add("question:MISSING");
        } else {
            text("question", question.text(), MAX_QUESTION, true, allowed, volatilityDefinition, errors);
            chips(question.chips(), errors);
        }
        return List.copyOf(errors);
    }

    private static <T> void refs(Collection<T> refs, Set<T> allowed, String code, List<String> errors) {
        if (refs == null || !allowed.containsAll(refs)) {
            errors.add(code);
        }
    }

    private static void text(String field, String value, int max, boolean required, Allowed allowed,
                             boolean volatilityDefinition,
                             List<String> errors) {
        if (value == null || value.isBlank()) {
            if (required) {
                errors.add(field + ":EMPTY");
            }
            return;
        }
        if (value.length() > max) {
            errors.add(field + ":TOO_LONG");
        }
        if (INVISIBLE.matcher(value).find()) {
            errors.add(field + ":INVISIBLE");
        }
        String normalized = normalize(value);
        Matcher placeholder = PLACEHOLDER.matcher(normalized);
        while (placeholder.find()) {
            if (!allowed.factIds().contains(placeholder.group(1))) {
                errors.add(field + ":UNKNOWN_PLACEHOLDER");
            }
        }
        String plain = PLACEHOLDER.matcher(normalized).replaceAll("");
        // Only reviewed definition sentences are exempt, never comparative/numerical volatility claims.
        if (volatilityDefinition) {
            // A question about meaning is not a claim about an uncomputed portfolio metric.
            // Comparison questions and all other guards (numbers/advice/causality) still apply.
            if ("question".equals(field) && CONCEPT_QUESTION.matcher(plain).find()
                    && !METRIC_COMPARISON.matcher(plain).find() && plain.strip().endsWith("?")) {
                plain = plain.replace("변동성", "");
            }
            plain = VOLATILITY_NEGATIVE_INFERENCE.matcher(plain).replaceAll("");
            plain = VOLATILITY_UNAVAILABLE.matcher(plain).replaceAll("");
            for (String sentence : VOLATILITY_DEFINITIONS) {
                plain = plain.replace(sentence, "");
            }
        }
        checkPlain(field, plain, errors);
    }

    private static boolean onlyReviewedDefinitions(String text) {
        return !text.isBlank() && java.util.Arrays.stream(normalize(text).strip().split("(?<=[.!?])\\s+"))
                .allMatch(VOLATILITY_DEFINITIONS::contains);
    }

    // A sourced definition need not be phrased as speculation when its applicability is limited explicitly.
    // Causality, advice, invented numbers and metric claims are still checked in every field above.
    private static boolean hasScopeLimit(String limit) {
        return limit != null && (HEDGE.matcher(limit).find() || SCOPE_LIMIT.matcher(limit).find());
    }

    /**
     * 답 예시는 누르기 편하라고 주는 것이라, 규칙을 어긴 것만 버리고 앞에서 {@value #MAX_CHIPS}개까지 쓴다.
     * 모델이 개수를 자주 넘겨서 그 하나로 답 전체를 버리지 않으려는 것이다. 쓸 게 없으면 "잘 모르겠어요"만 둔다.
     */
    public TutorModelOutput withUsableChips(TutorModelOutput output) {
        if (output == null || output.checkQuestion() == null) {
            return output;
        }
        List<String> chips = output.checkQuestion().chips() == null ? List.of() : output.checkQuestion().chips();
        List<String> usable = chips.stream()
                .filter(chip -> chipErrors(chip).isEmpty())
                .distinct()
                .limit(MAX_CHIPS)
                .toList();
        return output.withChips(usable.isEmpty() ? List.of(DONT_KNOW_CHIP) : usable);
    }

    private static void chips(List<String> chips, List<String> errors) {
        if (chips == null || chips.size() > MAX_CHIPS) {
            errors.add("chips:COUNT");
            return;
        }
        chips.forEach(chip -> errors.addAll(chipErrors(chip)));
    }

    private static List<String> chipErrors(String chip) {
        if (chip == null || chip.isBlank() || chip.length() > MAX_CHIP) {
            return List.of("chips:LENGTH");
        }
        List<String> errors = new ArrayList<>();
        if (INVISIBLE.matcher(chip).find()) {
            errors.add("chips:INVISIBLE");
        }
        checkPlain("chips", normalize(chip), errors);
        return errors;
    }

    /** 호환 문자(전각·동그라미 숫자 등)를 기본 문자로 바꿔 우회를 막는다. */
    private static String normalize(String text) {
        return Normalizer.normalize(text, Normalizer.Form.NFKC);
    }

    /** 자리표시자를 뺀 문장 검사. 칩에는 자리표시자를 쓸 수 없으므로 그대로 검사한다. */
    private static void checkPlain(String field, String text, List<String> errors) {
        if (DIGIT.matcher(text).find()) {
            errors.add(field + ":DIGIT");
        }
        if (MARKUP.matcher(text).find()) {
            errors.add(field + ":MARKUP");
        }
        if (INTERNAL_ID.matcher(text).find()) {
            errors.add(field + ":INTERNAL_ID");
        }
        for (Rule rule : FORBIDDEN) {
            if (rule.pattern().matcher(text).find()) {
                errors.add(field + ":" + rule.code());
            }
        }
    }

    private static Rule rule(String code, String regex) {
        return new Rule(code, Pattern.compile(regex, Pattern.CASE_INSENSITIVE));
    }

    private record Rule(String code, Pattern pattern) {
    }
}
