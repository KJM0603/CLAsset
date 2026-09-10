package com.classet.global.config;

import static org.assertj.core.api.Assertions.assertThat;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.junit.jupiter.api.Test;

class OpenApiConfigTest {

    private final OpenAPI openApi = new OpenApiConfig().classetOpenApi();

    @Test
    void registersHttpBearerJwtSchemeForSwaggerAuthorize() {
        SecurityScheme scheme = openApi.getComponents().getSecuritySchemes()
                .get(OpenApiConfig.BEARER_AUTH_SCHEME);

        assertThat(scheme.getType()).isEqualTo(SecurityScheme.Type.HTTP);
        assertThat(scheme.getScheme()).isEqualTo("bearer");
        assertThat(scheme.getBearerFormat()).isEqualTo("JWT");
    }

    @Test
    void doesNotApplyAuthenticationRequirementGlobally() {
        assertThat(openApi.getSecurity()).isNullOrEmpty();
    }
}
