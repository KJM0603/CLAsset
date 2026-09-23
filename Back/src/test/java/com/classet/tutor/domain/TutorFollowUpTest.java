package com.classet.tutor.domain;

import static org.assertj.core.api.Assertions.assertThat;
import com.classet.tutor.dto.TutorTurnRequest.Prior;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class TutorFollowUpTest {
    @ParameterizedTest
    @ValueSource(strings = {"더 쉽게 설명해줘", "왜 그런 거야?", "왜요?", "예를 들어줘", "조금 더 자세히 설명해주세요",
            "쉬운 말로 다시 설명해 주세요", "잘 모르겠어요", "그게 무슨 뜻이야?", "왜\u200B요？"})
    void resolvesShortFollowUps(String question) {
        var result = TutorFollowUp.resolve(question, "채권 원금 보장", List.of(), "분산 투자");
        assertThat(result.query()).isEqualTo("채권 원금 보장");
        assertThat(result.inherited()).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {"그럼 최대 낙폭은 뭐야?", "채권을 쉽게 설명해줘", "왜 금리는 올라?", "쿠버네티스가 뭐야?"})
    void explicitQuestionReplacesOldTopic(String question) {
        var result = TutorFollowUp.resolve(question, "채권 원금 보장", List.of(new Prior("", "분산")), "주식");
        assertThat(result.query()).isEqualTo(question);
        assertThat(result.inherited()).isFalse();
    }

    @Test void fallsBackToLatestSubstantiveUserTurnThenServerPage() {
        assertThat(TutorFollowUp.resolve("왜요?", null,
                List.of(new Prior("untrusted question", "채권 원금 보장"), new Prior("", "더 쉽게 설명해줘")), "분산").query())
                .isEqualTo("채권 원금 보장");
        assertThat(TutorFollowUp.resolve("왜요?", "쉽게 설명해줘", List.of(new Prior("", "네")), "분산").query())
                .isEqualTo("분산");
    }

    @Test void easierFlagAndBoundedTopic() {
        assertThat(TutorFollowUp.resolve("더 쉽게 설명해줘", "채권", null, "").easier()).isTrue();
        assertThat(TutorFollowUp.resolve("왜요?", "가".repeat(800), null, "").query()).hasSize(500);
        assertThat(TutorFollowUp.resolve(null, null, null, "").query()).isEmpty();
    }
}
