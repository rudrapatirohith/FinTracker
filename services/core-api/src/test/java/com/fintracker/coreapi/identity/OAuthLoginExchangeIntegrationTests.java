package com.fintracker.coreapi.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import tools.jackson.databind.ObjectMapper;
import jakarta.servlet.ServletException;
import com.fintracker.coreapi.identity.dto.request.OAuthExchangeRequest;
import com.fintracker.coreapi.identity.dto.request.RegisterRequest;
import com.fintracker.coreapi.identity.entity.AppUser;
import com.fintracker.coreapi.identity.repository.AppUserRepository;
import com.fintracker.coreapi.identity.repository.UserSessionRepository;
import com.fintracker.coreapi.identity.service.OAuthLoginHandoffService;
import com.fintracker.coreapi.identity.service.RefreshSessionService;
import com.fintracker.coreapi.identity.service.RegistrationService;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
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

    @MockitoSpyBean
    private RefreshSessionService refreshSessionService;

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
    void concurrentExchangeRequestsCanConsumeOneHandoffOnlyOnce() throws Exception {
        String code = createHandoffCode();
        String requestBody = objectMapper.writeValueAsString(new OAuthExchangeRequest(code));
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(2);

        try {
            var request = (java.util.concurrent.Callable<Integer>) () -> {
                ready.countDown();
                if (!start.await(10, TimeUnit.SECONDS)) {
                    throw new IllegalStateException("Timed out waiting for concurrent exchange start.");
                }
                return mockMvc.perform(post("/api/v1/auth/oauth/exchange")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(requestBody))
                        .andReturn()
                        .getResponse()
                        .getStatus();
            };

            Future<Integer> first = executor.submit(request);
            Future<Integer> second = executor.submit(request);
            assertThat(ready.await(10, TimeUnit.SECONDS))
                    .as("both requests should reach the exchange barrier")
                    .isTrue();
            start.countDown();

            List<Integer> statuses = List.of(
                    first.get(15, TimeUnit.SECONDS),
                    second.get(15, TimeUnit.SECONDS));
            assertThat(statuses).containsExactlyInAnyOrder(200, 401);
            assertThat(userSessionRepository.count()).isEqualTo(1);
        } finally {
            start.countDown();
            executor.shutdownNow();
        }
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

    @Test
    void failedRefreshSessionCreationRollsBackHandoffConsumption() throws Exception {
        String code = createHandoffCode();

        // The handoff is consumed before the refresh session is created.
        // Force that second operation to fail and verify both writes roll back.
        doThrow(new IllegalStateException("Injected refresh-session persistence failure"))
                .when(refreshSessionService).createSessionForAuthenticatedUser(any(AppUser.class));

        assertThrows(ServletException.class, () -> mockMvc.perform(post("/api/v1/auth/oauth/exchange")
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new OAuthExchangeRequest(code)))));

        assertThat(userSessionRepository.count()).isZero();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM oauth_login_handoffs WHERE consumed_at IS NOT NULL",
                Integer.class)).isZero();
    }
}
