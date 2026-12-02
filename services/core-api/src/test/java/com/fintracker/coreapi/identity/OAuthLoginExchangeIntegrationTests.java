package com.fintracker.coreapi.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import tools.jackson.databind.ObjectMapper;
import com.fintracker.coreapi.identity.dto.request.OAuthExchangeRequest;
import com.fintracker.coreapi.identity.dto.request.RegisterRequest;
import com.fintracker.coreapi.identity.entity.AppUser;
import com.fintracker.coreapi.identity.repository.AppUserRepository;
import com.fintracker.coreapi.identity.repository.UserSessionRepository;
import com.fintracker.coreapi.identity.service.OAuthLoginHandoffService;
import com.fintracker.coreapi.identity.service.RegistrationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class OAuthLoginExchangeIntegrationTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private RegistrationService registrationService;

    @Autowired
    private AppUserRepository appUserRepository;

    @Autowired
    private UserSessionRepository userSessionRepository;

    @Autowired
    private OAuthLoginHandoffService handoffService;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    private static final String EMAIL = "oauth.exchange@example.com";

    /**
     * Remove dependent rows first so each test starts with no consumed handoff
     * and no refresh session left by a previous test.
     */
    @BeforeEach
    void cleanDatabase() {
        jdbcTemplate.update("DELETE FROM oauth_login_handoffs");
        jdbcTemplate.update("DELETE FROM user_sessions");
        jdbcTemplate.update("DELETE FROM oauth_identities");
        jdbcTemplate.update("DELETE FROM user_profiles");
        jdbcTemplate.update("DELETE FROM app_users");
    }

    private String createHandoffCode() {
        registrationService.register(new RegisterRequest(
                EMAIL, "StrongPassword123!", "OAuth Exchange Test"));
        AppUser user = appUserRepository.findByEmailNormalized(EMAIL.toLowerCase()).orElseThrow();
        return handoffService.createHandoff(user);
    }

    @Test
    void shouldCreateRefreshSessionAndHttpOnlyCookieWithoutAnExistingRefreshCookie() throws Exception {
        String code = createHandoffCode();

        // Deliberately send no refresh cookie. CSRF remains mandatory.
        MvcResult result = mockMvc.perform(post("/api/v1/auth/oauth/exchange")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new OAuthExchangeRequest(code))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken").isNotEmpty())
                .andExpect(jsonPath("$.refreshToken").doesNotExist())
                .andReturn();

        String setCookie = result.getResponse().getHeader("Set-Cookie");
        assertThat(setCookie)
                .contains("fintracker_refresh=")
                .contains("HttpOnly")
                .contains("Path=/api/v1/auth");

        assertThat(userSessionRepository.count()).isEqualTo(1);
    }

    @Test
    void shouldRejectReplayingAnAlreadyConsumedHandoffCode() throws Exception {
        String code = createHandoffCode();
        String requestBody = objectMapper.writeValueAsString(new OAuthExchangeRequest(code));

        mockMvc.perform(post("/api/v1/auth/oauth/exchange")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(requestBody))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/v1/auth/oauth/exchange")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(requestBody))
                .andExpect(status().isUnauthorized());

        // A replay cannot create a second session for the same handoff.
        assertThat(userSessionRepository.count()).isEqualTo(1);
    }
}
