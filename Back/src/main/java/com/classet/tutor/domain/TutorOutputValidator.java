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
    private static final Pattern HEDGE = Pattern.compile("수 있|가능|대체로|일반적으로");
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
    public record Allowed(Set<String> factIds, Set<Long> issueIds, Set<String> conceptIds, Set<String> misconceptionIds) {
    }

    /** 어긴 규칙 코드 목록. 비어 있으면 통과다. */
    public List<String> validate(TutorModelOutput output, Allowed allowed) {
        if (output == null) {
            return List.of("OUTPUT_MISSING");
        }
        List<String> errors = new ArrayList<>();
        refs(output.factRefs(), allowed.factIds(), "UNKNOWN_FACT_REF", errors);
        refs(output.issueRefs(), allowed.issueIds(), "UNKNOWN_ISSUE_REF", errors);
        refs(output.conceptRefs(), allowed.conceptIds(), "UNKNOWN_CONCEPT_REF", errors);
        refs(output.misconceptionRefs(), allowed.misconceptionIds(), "UNKNOWN_MISCONCEPTION_REF", errors);
        text("feedback", output.feedback(), MAX_FEEDBACK, true, allowed, errors);
        text("explanation", output.explanation(), MAX_EXPLANATION, true, allowed, errors);
        text("limit", output.limit(), MAX_LIMIT, false, allowed, errors);
        if (output.explanation() != null && !HEDGE.matcher(output.explanation()).find()) {
            errors.add("explanation:NOT_HEDGED");
        }
        TutorModelOutput.CheckQuestion question = output.checkQuestion();
        if (question == null) {
            errors.add("question:MISSING");
        } else {
            text("question", question.text(), MAX_QUESTION, true, allowed, errors);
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
        checkPlain(field, PLACEHOLDER.matcher(normalized).replaceAll(""), errors);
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
