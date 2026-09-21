package com.classet.tutor.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * AI 결과 해석 튜터 설정 ({@code classet.tutor}).
 *
 * <p>운영에서는 {@code TUTOR_LLM_ENABLED}(킬 스위치)와 {@code GMS_API_KEY}만 .env 로 받고, 모델·시간 제한·
 * 호출 한도는 application.yml 상수로 둔다. 스위치가 켜져 있어도 키가 비어 있으면 튜터는 꺼진 것으로 본다.
 *
 * @param llmEnabled          킬 스위치. true 일 때만 GMS 를 부른다
 * @param model               GMS(OpenAI 호환) 모델 이름
 * @param reasoningEffort     추론 강도. 비우면 요청에 넣지 않는다
 * @param promptVersion       {@code classpath:tutor/prompt/<버전>.md}
 * @param maxCompletionTokens 응답 토큰 상한
 */
@ConfigurationProperties(prefix = "classet.tutor")
public record TutorProperties(
        boolean llmEnabled,
        String model,
        String reasoningEffort,
        String promptVersion,
        int maxCompletionTokens,
        Gms gms,
        Limits limits
) {

    /** 스위치가 켜져 있고 키가 있을 때만 튜터를 쓴다. */
    public boolean available() {
        return llmEnabled && gms != null && gms.apiKey() != null && !gms.apiKey().isBlank();
    }

    /**
     * @param baseUrl        OpenAI 호환 기본 주소. {@code /chat/completions}를 붙여 부른다
     * @param apiKey         GMS API 키. 로그·toString 에 내보내지 않는다
     * @param connectTimeout 연결 제한 시간
     * @param readTimeout    응답 제한 시간
     */
    public record Gms(String baseUrl, String apiKey, Duration connectTimeout, Duration readTimeout) {

        @Override
        public String toString() {
            return "Gms[baseUrl=" + baseUrl + ", apiKey=" + (apiKey == null || apiKey.isBlank() ? "(없음)" : "(설정됨)")
                    + ", connectTimeout=" + connectTimeout + ", readTimeout=" + readTimeout + "]";
        }
    }

    /**
     * 메모리 기반 호출 한도. 백엔드 한 대를 전제로 한다.
     *
     * @param userDaily     사용자당 하루(한국 시간) LLM 호출 수
     * @param globalDaily   전체 하루 LLM 호출 수
     * @param maxConcurrent 동시에 기다리는 LLM 호출 수
     */
    public record Limits(int userDaily, int globalDaily, int maxConcurrent) {
    }
}
