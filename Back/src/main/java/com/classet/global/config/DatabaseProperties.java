package com.classet.global.config;

import jakarta.validation.constraints.NotBlank;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

@Validated
@ConfigurationProperties(prefix = "app.database")
public record DatabaseProperties(
        @NotBlank String name,
        @NotBlank String username,
        @NotBlank String password
) {
    @Override
    public String toString() {
        return "DatabaseProperties[credentials=REDACTED]";
    }
}
