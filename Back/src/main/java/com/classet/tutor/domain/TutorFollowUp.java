package com.classet.tutor.domain;

import com.classet.tutor.dto.TutorTurnRequest.Prior;
import java.text.Normalizer;
import java.util.List;
import java.util.regex.Pattern;

/** Deterministic query resolution. Topic/history are untrusted search hints, never facts or permissions. */
public final class TutorFollowUp {
    private static final Pattern SHORT = Pattern.compile(
            "(?:좀|조금|조금만|더|다시|한번더|한번)*"
            + "(?:(?:쉽게|쉬운말로|쉽게풀어서|자세히|간단히|짧게)(?:다시|한번더)?(?:설명|말|풀어)?"
            + "(?:해줘|해주세요|해줄래|해줄래요|부탁해|부탁해요|해봐|해봐요)?"
            + "|왜|왜요|왜그래|왜그래요|왜그런거야|왜그런가요|왜그런건가요|왜그렇게돼요|왜그런거예요"
            + "|그게무슨뜻이야|그게무슨뜻인가요|이게뭐야|이게뭔가요|그건뭐야|그건무슨뜻이에요"
            + "|잘모르겠어요|모르겠어요|이해가안돼요|설명해줘|설명해주세요|예를들어줘|예를들어주세요)");

    private TutorFollowUp() {}

    public record Resolved(String query, boolean inherited, boolean easier) {}

    public static Resolved resolve(String message, String previousTopic, List<Prior> prior, String serverTopic) {
        String current = clean(message);
        boolean easier = current.contains("쉽") || current.contains("모르겠") || current.contains("이해가 안");
        if (!shortQuestion(current)) return new Resolved(current, false, easier);
        String topic = usable(previousTopic);
        if (topic.isBlank() && prior != null) {
            for (int index = prior.size() - 1; index >= Math.max(0, prior.size() - 2); index--) {
                Prior turn = prior.get(index);
                topic = turn == null ? "" : usable(turn.userAnswer());
                if (!topic.isBlank()) break;
            }
        }
        if (topic.isBlank()) topic = clean(serverTopic);
        return new Resolved(topic, true, easier);
    }

    private static String usable(String value) {
        String text = clean(value);
        return shortQuestion(text) || text.matches("(?:네|응|아니요|아니|음|좋아요|알겠어요)") ? "" : text;
    }

    private static boolean shortQuestion(String value) {
        String compact = value.replaceAll("[\\s\\p{Z}]+", "").replaceAll("[?？!！.,。~]+$", "");
        return !compact.isBlank() && SHORT.matcher(compact).matches();
    }

    private static String clean(String value) {
        if (value == null) return "";
        String text = Normalizer.normalize(value, Normalizer.Form.NFKC).replaceAll("\\p{Cf}", "").strip();
        return text.substring(0, Math.min(text.length(), 500));
    }
}
