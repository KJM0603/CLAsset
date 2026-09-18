package com.classet.tutor.llm;

/**
 * LLM 이 돌려준 JSON 문자열과 토큰 사용량.
 *
 * @param content          스키마를 지킨 JSON 문자열
 * @param promptTokens     입력 토큰. 모르면 null
 * @param completionTokens 출력 토큰. 모르면 null
 * @param reasoningTokens  출력 중 추론 토큰. 모르면 null
 */
public record LlmCompletion(String content, Integer promptTokens, Integer completionTokens, Integer reasoningTokens) {
}
