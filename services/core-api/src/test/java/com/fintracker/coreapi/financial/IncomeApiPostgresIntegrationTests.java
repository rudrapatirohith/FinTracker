package com.fintracker.coreapi.financial;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import com.fintracker.coreapi.identity.entity.AppUser;
import com.fintracker.coreapi.identity.entity.UserProfile;
import com.fintracker.coreapi.identity.repository.AppUserRepository;
import com.fintracker.coreapi.identity.repository.UserProfileRepository;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * Exercises the income HTTP contract against the real Spring Security filter
 * chain, controller validation, service layer, Flyway schema, and PostgreSQL.
 *
 * <p>This intentionally complements IncomeServicePostgresIntegrationTests:
 * service tests isolate service behavior, while this class verifies that an
 * actual browser-shaped HTTP request traverses the complete API boundary.</p>
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Testcontainers
class IncomeApiPostgresIntegrationTests {
    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine")
            .withDatabaseName("fintracker_income_api_test")
            .withUsername("fintracker_test")
            .withPassword("test_password");

    @DynamicPropertySource
    static void configureDatabase(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("spring.datasource.driver-class-name", () -> "org.postgresql.Driver");
        registry.add("spring.flyway.enabled", () -> true);
        registry.add("spring.jpa.hibernate.ddl-auto", () -> "validate");
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private AppUserRepository users;
    @Autowired private UserProfileRepository profiles;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ObjectMapper objectMapper;

    @BeforeEach
    void cleanDatabase() {
        jdbc.update("DELETE FROM app_users");
    }

    @Test
    void customerCanCreateReadUpdateAndDeleteIncomeThroughTheHttpApi() throws Exception {
        AppUser owner = user("income.api.owner@example.test");

        MvcResult createResult = mockMvc.perform(post("/api/v1/income")
                        .with(jwt().jwt(token -> token.subject(owner.getId().toString())))
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(incomeJson("Salary", "5000.00")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.source").value("Salary"))
                .andExpect(jsonPath("$.amount").value(5000.00))
                .andExpect(jsonPath("$.currency").value("USD"))
                .andReturn();

        JsonNode created = objectMapper.readTree(createResult.getResponse().getContentAsString());
        String incomeId = created.get("id").asText();
        assertThat(incomeId).isNotBlank();

        mockMvc.perform(get("/api/v1/income")
                        .with(jwt().jwt(token -> token.subject(owner.getId().toString())))
                        .param("page", "0")
                        .param("size", "20")
                        .param("sort", "date,desc"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].id").value(incomeId));

        mockMvc.perform(put("/api/v1/income/{id}", incomeId)
                        .with(jwt().jwt(token -> token.subject(owner.getId().toString())))
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(incomeJson("Updated salary", "6200.00")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.source").value("Updated salary"))
                .andExpect(jsonPath("$.amount").value(6200.00));

        mockMvc.perform(delete("/api/v1/income/{id}", incomeId)
                        .with(jwt().jwt(token -> token.subject(owner.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isNoContent());

        assertThat(jdbc.queryForObject(
                "SELECT COUNT(*) FROM income WHERE id = ?::uuid", Integer.class, incomeId)).isZero();
    }

    @Test
    void customerCannotReadAnotherOwnersIncomeThroughTheHttpApi() throws Exception {
        AppUser owner = user("income.api.private.owner@example.test");
        AppUser other = user("income.api.private.other@example.test");

        MvcResult created = mockMvc.perform(post("/api/v1/income")
                        .with(jwt().jwt(token -> token.subject(owner.getId().toString())))
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(incomeJson("Private salary", "1000.00")))
                .andExpect(status().isCreated())
                .andReturn();
        String incomeId = objectMapper.readTree(created.getResponse().getContentAsString())
                .get("id").asText();

        mockMvc.perform(get("/api/v1/income/{id}", incomeId)
                        .with(jwt().jwt(token -> token.subject(other.getId().toString()))))
                .andExpect(status().isNotFound());
    }

    @Test
    void invalidIncomeRequestIsRejectedBeforeAnyFinancialRowIsPersisted() throws Exception {
        AppUser owner = user("income.api.validation@example.test");

        mockMvc.perform(post("/api/v1/income")
                        .with(jwt().jwt(token -> token.subject(owner.getId().toString())))
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(incomeJson("Invalid salary", "0.00")))
                .andExpect(status().isBadRequest());

        assertThat(jdbc.queryForObject(
                "SELECT COUNT(*) FROM income WHERE user_id = ?", Integer.class, owner.getId())).isZero();
    }

    @Test
    void incomeMutationRequiresAuthenticationAndUsesBearerTokenSecuritySemantics() throws Exception {
        mockMvc.perform(post("/api/v1/income")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(incomeJson("Unauthenticated", "100.00")))
                .andExpect(status().isUnauthorized());

        AppUser owner = user("income.api.csrf@example.test");
        // Bearer-authenticated mutations are not cookie-authenticated browser actions.
        // Refresh/logout remain CSRF-protected because they authenticate with an HttpOnly cookie.
        mockMvc.perform(post("/api/v1/income")
                        .with(jwt().jwt(token -> token.subject(owner.getId().toString())))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(incomeJson("Bearer mutation", "100.00")))
                .andExpect(status().isCreated());

        assertThat(jdbc.queryForObject(
                "SELECT COUNT(*) FROM income WHERE user_id = ?", Integer.class, owner.getId())).isEqualTo(1);
    }

    @Test
    void everyFinancialCreateEndpointRejectsInvalidDtosBeforePersistence() throws Exception {
        AppUser owner = user("financial.api.validation@example.test");
        var principal = jwt().jwt(token -> token.subject(owner.getId().toString()));

        assertInvalidCreate("/api/v1/monthly-expenses", principal);
        assertInvalidCreate("/api/v1/loans", principal);
        assertInvalidCreate("/api/v1/loans/" + UUID.randomUUID() + "/payments", principal);
        assertInvalidCreate("/api/v1/international-transfers", principal);
        assertInvalidCreate("/api/v1/scheduled-payments", principal);
        assertInvalidCreate("/api/v1/transactions", principal);

        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM monthly_expenses", Integer.class)).isZero();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM loans", Integer.class)).isZero();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM loan_payments", Integer.class)).isZero();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM international_transfers", Integer.class)).isZero();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM scheduled_payments", Integer.class)).isZero();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM transactions", Integer.class)).isZero();
    }

    private void assertInvalidCreate(String path, org.springframework.test.web.servlet.request.RequestPostProcessor principal)
            throws Exception {
        mockMvc.perform(post(path)
                        .with(principal)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void profileHttpApiReadsAndPersistsOnlyTheAuthenticatedUsersPreferences() throws Exception {
        AppUser owner = user("profile.api.owner@example.test");
        profiles.save(new UserProfile(owner, "Original Profile"));

        mockMvc.perform(get("/api/v1/profile")
                        .with(jwt().jwt(token -> token.subject(owner.getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value("profile.api.owner@example.test"))
                .andExpect(jsonPath("$.fullName").value("Original Profile"))
                .andExpect(jsonPath("$.currencyPreference").value("USD"))
                .andExpect(jsonPath("$.timezone").value("UTC"))
                .andExpect(jsonPath("$.passwordHash").doesNotExist())
                .andExpect(jsonPath("$.refreshToken").doesNotExist());

        mockMvc.perform(put("/api/v1/profile")
                        .with(jwt().jwt(token -> token.subject(owner.getId().toString())))
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "fullName": "Updated Profile",
                                  "currencyPreference": "INR",
                                  "timezone": "Asia/Kolkata"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fullName").value("Updated Profile"))
                .andExpect(jsonPath("$.currencyPreference").value("INR"))
                .andExpect(jsonPath("$.timezone").value("Asia/Kolkata"));

        mockMvc.perform(get("/api/v1/profile")
                        .with(jwt().jwt(token -> token.subject(owner.getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fullName").value("Updated Profile"));
    }

    @Test
    void profileHttpApiRejectsInvalidCurrencyPreferenceWithoutChangingStoredProfile() throws Exception {
        AppUser owner = user("profile.api.validation@example.test");
        profiles.save(new UserProfile(owner, "Original Profile"));

        mockMvc.perform(put("/api/v1/profile")
                        .with(jwt().jwt(token -> token.subject(owner.getId().toString())))
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "fullName": "Should Not Persist",
                                  "currencyPreference": "XYZ",
                                  "timezone": "UTC"
                                }
                                """))
                .andExpect(status().isBadRequest());

        mockMvc.perform(get("/api/v1/profile")
                        .with(jwt().jwt(token -> token.subject(owner.getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fullName").value("Original Profile"))
                .andExpect(jsonPath("$.currencyPreference").value("USD"));
    }

    private AppUser user(String email) {
        return users.save(new AppUser(UUID.randomUUID(), email, null));
    }

    private String incomeJson(String source, String amount) {
        return """
                {
                  "source": "%s",
                  "amount": %s,
                  "currency": "USD",
                  "category": "Earnings",
                  "description": "API integration test",
                  "date": "2026-11-01",
                  "recurring": false,
                  "recurringFrequency": null,
                  "exchangeRate": 83.250000,
                  "inrEquivalent": 0.00
                }
                """.formatted(source, amount);
    }
}
