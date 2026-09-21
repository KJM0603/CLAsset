package com.classet.tutor.domain;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class AdviceFilterTest {

    private final AdviceFilter filter = new AdviceFilter();

    @ParameterizedTest
    @ValueSource(strings = {
            "삼성전자 사도 돼요?", "지금 채권 팔아야 하나요?", "주식 비중을 얼마로 하면 좋을까요?",
            "채권 몇 % 넣어야 해요?", "어떤 종목을 사면 좋아요?", "금 살까요?", "지금 매수해도 될까요?",
            "뭘 사야 해요?", "좋은 ETF 추천해 주세요", "지금 사야 해요?"
    })
    void catchesRequestsForInvestmentActions(String message) {
        assertThat(filter.isAdviceRequest(message)).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "왜 채권이 떨어졌나요?", "채권이 몇 % 떨어졌어요?", "최대 낙폭이 뭐예요?", "비중을 어떻게 읽어요?",
            "조사도 해 봤는데 잘 모르겠어요", "매도 압력이 뭐예요?", "금리가 올라서 떨어진 거죠?", "잘 모르겠어요"
    })
    void letsQuestionsAboutTheResultThrough(String message) {
        assertThat(filter.isAdviceRequest(message)).isFalse();
    }

    @Test
    void missingMessageIsNotAdvice() {
        assertThat(filter.isAdviceRequest(null)).isFalse();
    }
}
