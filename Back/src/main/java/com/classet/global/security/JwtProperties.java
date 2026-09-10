package com.classet.global.security;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
import lombok.Getter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

@Getter
@Validated
@ConfigurationProperties(prefix = "classet.jwt")
public class JwtProperties {

    @NotBlank
    private final String secret;

    @Positive
    private final Long accessSeconds;

    public JwtProperties(String secret, Long accessSeconds) {
        this.secret = secret;
        this.accessSeconds = accessSeconds;
    }

    public long getAccessSeconds() {
        return accessSeconds == null ? 1800L : accessSeconds;
    }
}
