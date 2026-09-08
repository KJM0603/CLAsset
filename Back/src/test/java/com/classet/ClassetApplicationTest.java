package com.classet;

import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.MountableFile;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ActiveProfiles("prod")
@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
class ClassetApplicationTest {

    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:17")
            .withDatabaseName("classet_test")
            .withUsername("bootstrap_admin")
            .withPassword("ephemeral-admin-password")
            .withEnv("APP_DB_USER", "classet_app")
            .withEnv("APP_DB_PASSWORD", "ephemeral-app-password")
            .withCopyFileToContainer(
                    MountableFile.forHostPath(Path.of("..", "Infra", "db", "init", "01-app-role.sh"), 0744),
                    "/docker-entrypoint-initdb.d/01-app-role.sh");

    @DynamicPropertySource
    static void databaseProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("app.database.name", postgres::getDatabaseName);
        registry.add("app.database.username", () -> "classet_app");
        registry.add("app.database.password", () -> "ephemeral-app-password");
    }

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private MockMvc mvc;

    @Test
    void connectsToPostgresql17UsingNonSuperuserAppAccount() {
        Integer version = jdbcTemplate.queryForObject("SHOW server_version_num", Integer.class);
        assertThat(version).isBetween(170000, 179999);
        assertThat(jdbcTemplate.queryForObject("SELECT current_user", String.class)).isEqualTo("classet_app");
        assertThat(jdbcTemplate.queryForObject(
                "SELECT rolsuper FROM pg_roles WHERE rolname = current_user", Boolean.class)).isFalse();
        assertThat(jdbcTemplate.queryForObject("SELECT 1", Integer.class)).isEqualTo(1);
    }

    @Test
    void databaseHealthIsUpAndDetailsAreHidden() throws Exception {
        mvc.perform(get("/actuator/health"))
                .andExpect(status().isOk())
                .andExpect(content().json("{\"status\":\"UP\"}"))
                .andExpect(jsonPath("$.components").doesNotExist());
    }

    @Test
    void productionDoesNotEnableDevelopmentCors() throws Exception {
        mvc.perform(get("/api/does-not-exist").header("Origin", "http://localhost:5173"))
                .andExpect(status().isNotFound())
                .andExpect(header().doesNotExist("Access-Control-Allow-Origin"));
    }
}
