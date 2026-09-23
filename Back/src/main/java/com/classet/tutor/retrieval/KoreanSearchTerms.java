package com.classet.tutor.retrieval;

import java.text.Normalizer;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Small lexical baseline: words plus Hangul bi/trigrams, not a semantic embedding model. */
final class KoreanSearchTerms {
    private static final Pattern WORD = Pattern.compile("[가-힣]+|[a-z]+|[0-9]+");
    private static final Set<String> STOP = Set.of("수", "것", "이", "그", "내", "때", "등", "중", "전",
            "왜", "어떤", "무엇", "각각", "같은", "다른", "있는", "있", "있나", "있어", "없는",
            "없", "아니", "뭔가", "이유", "설명", "알려", "주세요", "하나", "하", "한", "한다",
            "된다", "모든", "모두", "각", "공식", "자료", "정확한", "그때", "지금", "여기");
    private static final String[] SUFFIXES = {"인가요", "하나요", "되나요", "있나요", "하는", "한다",
            "인가", "나요", "에서", "으로", "처럼", "까지", "보다", "에도", "에는", "와는", "과는",
            "이란", "라는", "하고", "이면", "라도", "은", "는", "이", "가", "을", "를", "에", "도",
            "의", "과", "와", "로"};

    private KoreanSearchTerms() {
    }

    static Map<String, Integer> terms(String text) {
        String normalized = Normalizer.normalize(text, Normalizer.Form.NFKC).toLowerCase(Locale.ROOT)
                .replaceAll("[\\p{Cf}]", "")
                .replaceAll("\\bmdd\\b", "최대낙폭")
                .replaceAll("최대\\s+낙폭", "최대낙폭")
                .replace("상장지수펀드", "etf");
        Map<String, Integer> result = new HashMap<>();
        Matcher words = WORD.matcher(normalized);
        while (words.find()) {
            String word = words.group();
            if (word.matches("[0-9]+")) {
                continue;
            }
            for (String suffix : SUFFIXES) {
                if (word.length() > suffix.length() && word.endsWith(suffix)) {
                    word = word.substring(0, word.length() - suffix.length());
                    break;
                }
            }
            if (STOP.contains(word)) {
                continue;
            }
            result.merge("w:" + word, 1, Integer::sum);
            if (word.matches("[가-힣]+")) {
                for (int size = 2; size <= 3; size++) {
                    for (int start = 0; start + size <= word.length(); start++) {
                        result.merge("g" + size + ":" + word.substring(start, start + size), 1, Integer::sum);
                    }
                }
            }
        }
        return Map.copyOf(result);
    }

    static double weight(String term) {
        return term.startsWith("w:") ? 1.0 : term.startsWith("g3:") ? 0.5 : 0.25;
    }
}
