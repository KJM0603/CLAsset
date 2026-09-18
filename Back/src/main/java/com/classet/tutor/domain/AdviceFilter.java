package com.classet.tutor.domain;

import java.util.regex.Pattern;

/**
 * 투자 조언 요청(특정 종목 매수·매도, 비중 지정)을 LLM 에 보내기 전에 거른다.
 *
 * <p>걸린 요청은 준비된 문장으로 학습 쪽으로 돌린다. 결과를 묻는 질문("채권이 몇 % 떨어졌어요?")은
 * 걸리지 않도록 행동을 묻는 표현만 잡는다. 놓친 요청은 LLM 이 {@code ADVICE_REQUEST}로 분류하면 같은 처리를 한다.
 */
public final class AdviceFilter {

    private static final Pattern ADVICE = Pattern.compile(String.join("|",
            "사도\\s*(돼|되|될|괜찮)",
            "사야\\s*(해|하|할|돼|되)",
            "(살|팔)까",
            "팔아(도|야)",
            "(매수|매도)\\s*(해도|해야|할까|하면|타이밍|시점)",
            "(뭘|무엇을|뭐)\\s*사",
            "어떤\\s*(종목|주식|ETF|상품)(을|이|를)?\\s*(사|골라|고르|담|추천|좋)",
            "몇\\s*(%|퍼센트|프로)\\s*(를|로|정도)?\\s*(넣|담|사|두|가져|해야|하면\\s*좋)",
            "비중을?\\s*(어떻게|얼마나?|몇)\\s*\\S*\\s*(해야|하면|두면|가져가|정하|잡)",
            "추천"));

    public boolean isAdviceRequest(String message) {
        return message != null && ADVICE.matcher(message).find();
    }
}
