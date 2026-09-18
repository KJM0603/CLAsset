package com.classet.tutor.llm;

import java.util.Map;

/** JSON 스키마를 지키는 답을 돌려주는 LLM 호출. 실패는 {@link LlmCallException}으로 알린다. */
public interface TutorLlmClient {

    LlmCompletion complete(String developerPrompt, String userPayload, Map<String, Object> outputSchema);
}
