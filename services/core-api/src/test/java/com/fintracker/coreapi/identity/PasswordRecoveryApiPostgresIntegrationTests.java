package com.fintracker.coreapi.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fintracker.coreapi.identity.entity.AppUser;
import com.fintracker.coreapi.identity.repository.AppUserRepository;
import com.fintracker.coreapi.identity.service.RefreshSessionService;
import jakarta.mail.Session;
import jakarta.servlet.ServletException;
import jakarta.mail.internet.MimeMessage;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Properties;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * Verifies password recovery through HTTP, the real PostgreSQL token table,
 * and a mocked mail transport. No real SMTP service or recovery email is used.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Testcontainers
class PasswordRecoveryApiPostgresIntegrationTests {
    private static final String NEW_PASSWORD = "NewSecurePassword123!";

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine")
            .withDatabaseName("fintracker_password_recovery_test")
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
        registry.add("spring.mail.host", () -> "smtp.test.invalid");
        registry.add("management.health.mail.enabled", () -> false);
        registry.add("fintracker.mail.from", () -> "no-reply@example.test");
        registry.add("fintracker.security.password-reset.frontend-url",
                () -> "https://fintracker.example.test/auth/reset-password");
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private AppUserRepository users;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private PasswordEncoder passwordEncoder;

    @MockitoBean private JavaMailSender mailSender;
    @MockitoSpyBean private RefreshSessionService refreshSessionService;

    @BeforeEach
    void cleanDatabaseAndPrepareMailTransport() throws Exception {
        jdbc.update("DELETE FROM app_users");
        reset(mailSender);
        when(mailSender.createMimeMessage())
                .thenReturn(new MimeMessage(Session.getInstance(new Properties())));
    }

    @Test
    void forgotAndResetPasswordUseHashedSingleUseTokenAndPersistNewPassword() throws Exception {
        AppUser user = createUser("recovery.lifecycle@example.test");

        mockMvc.perform(post("/api/v1/auth/password/forgot")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(forgotJson("recovery.lifecycle@example.test")))
                .andExpect(status().isAccepted());

        assertThat(jdbc.queryForObject(
                "SELECT COUNT(*) FROM password_reset_tokens WHERE user_id = ?",
                Integer.class, user.getId())).isEqualTo(1);

        ArgumentCaptor<MimeMessage> messageCaptor = ArgumentCaptor.forClass(MimeMessage.class);
        org.mockito.Mockito.verify(mailSender).send(messageCaptor.capture());
        String messageBody = messageCaptor.getValue().getContent().toString();
        String rawToken = extractRawToken(messageBody);
        String tokenHash = sha256(rawToken);

        String persistedHash = jdbc.queryForObject(
                "SELECT token_hash FROM password_reset_tokens WHERE user_id = ?",
                String.class, user.getId());
        assertThat(persistedHash).isEqualTo(tokenHash);
        assertThat(persistedHash).isNotEqualTo(rawToken);

        mockMvc.perform(post("/api/v1/auth/password/reset")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(resetJson(rawToken)))
                .andExpect(status().isNoContent());

        AppUser updated = users.findById(user.getId()).orElseThrow();
        assertThat(updated.getPasswordHash()).isNotEqualTo("$argon2id$old-hash");
        assertThat(passwordEncoder.matches(NEW_PASSWORD, updated.getPasswordHash())).isTrue();
        assertThat(jdbc.queryForObject(
                "SELECT COUNT(*) FROM password_reset_tokens WHERE user_id = ?",
                Integer.class, user.getId())).isZero();

        mockMvc.perform(post("/api/v1/auth/password/reset")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(resetJson(rawToken)))
                .andExpect(status().isBadRequest());
    }

    @Test
    void unknownEmailReturnsAcceptedWithoutCreatingATokenOrSendingMail() throws Exception {
        mockMvc.perform(post("/api/v1/auth/password/forgot")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(forgotJson("not-registered@example.test")))
                .andExpect(status().isAccepted());

        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM password_reset_tokens", Integer.class)).isZero();
        org.mockito.Mockito.verifyNoInteractions(mailSender);
    }

    @Test
    void expiredTokenIsRejectedAndRemovedFromPostgreSql() throws Exception {
        AppUser user = createUser("recovery.expired@example.test");
        String rawToken = requestResetAndReadToken("recovery.expired@example.test");
        jdbc.update(
                "UPDATE password_reset_tokens SET expires_at = CURRENT_TIMESTAMP - INTERVAL '1 second' WHERE user_id = ?",
                user.getId());

        mockMvc.perform(post("/api/v1/auth/password/reset")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(resetJson(rawToken)))
                .andExpect(status().isBadRequest());

        assertThat(jdbc.queryForObject(
                "SELECT COUNT(*) FROM password_reset_tokens WHERE user_id = ?",
                Integer.class, user.getId())).isZero();
        AppUser unchanged = users.findById(user.getId()).orElseThrow();
        assertThat(unchanged.getPasswordHash()).isEqualTo("$argon2id$old-hash");
    }

    @Test
    void smtpFailureDoesNotLeaveAnUnusableResetTokenBehind() throws Exception {
        createUser("recovery.mail-failure@example.test");
        doThrow(new MailSendException("SMTP unavailable"))
                .when(mailSender).send(any(MimeMessage.class));

        mockMvc.perform(post("/api/v1/auth/password/forgot")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(forgotJson("recovery.mail-failure@example.test")))
                .andExpect(status().isAccepted());

        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM password_reset_tokens", Integer.class)).isZero();
    }

    private AppUser createUser(String email) {
        return users.save(new AppUser(UUID.randomUUID(), email, "$argon2id$old-hash"));
    }

    private String requestResetAndReadToken(String email) throws Exception {
        mockMvc.perform(post("/api/v1/auth/password/forgot")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(forgotJson(email)))
                .andExpect(status().isAccepted());

        ArgumentCaptor<MimeMessage> messageCaptor = ArgumentCaptor.forClass(MimeMessage.class);
        org.mockito.Mockito.verify(mailSender).send(messageCaptor.capture());
        return extractRawToken(messageCaptor.getValue().getContent().toString());
    }

    private String extractRawToken(String messageBody) {
        Matcher matcher = Pattern.compile("token=([A-Za-z0-9_-]+)").matcher(messageBody);
        assertThat(matcher.find()).isTrue();
        return matcher.group(1);
    }

    private String forgotJson(String email) {
        return """
                {"email":"%s"}
                """.formatted(email);
    }

    private String resetJson(String token) {
        return """
                {"token":"%s","newPassword":"%s"}
                """.formatted(token, NEW_PASSWORD);
    }

    private static String sha256(String value) throws Exception {
        return HexFormat.of().formatHex(
                MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
    }

    @Test
    void sessionRevocationFailureRollsBackPasswordAndResetTokenChanges() throws Exception {
        AppUser user = createUser("recovery.rollback@example.test");
        refreshSessionService.createSessionForAuthenticatedUser(user);
        String rawToken = requestResetAndReadToken("recovery.rollback@example.test");

        Integer activeSessionsBefore = jdbc.queryForObject(
                "SELECT COUNT(*) FROM user_sessions WHERE user_id = ? AND revoked_at IS NULL",
                Integer.class, user.getId());
        assertThat(activeSessionsBefore).isEqualTo(1);

        // Password update, session revocation, and reset-token deletion share
        // one transaction. A failure during revocation must undo the earlier
        // password write and keep the one-time token available for a safe retry.
        doThrow(new IllegalStateException("Injected session revocation failure"))
                .when(refreshSessionService).revokeAllSessionsForUser(user.getId());

        assertThrows(ServletException.class, () -> mockMvc.perform(post("/api/v1/auth/password/reset")
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(resetJson(rawToken))));

        AppUser unchanged = users.findById(user.getId()).orElseThrow();
        assertThat(unchanged.getPasswordHash()).isEqualTo("$argon2id$old-hash");
        assertThat(jdbc.queryForObject(
                "SELECT COUNT(*) FROM password_reset_tokens WHERE user_id = ?",
                Integer.class, user.getId())).isEqualTo(1);
        assertThat(jdbc.queryForObject(
                "SELECT COUNT(*) FROM user_sessions WHERE user_id = ? AND revoked_at IS NULL",
                Integer.class, user.getId())).isEqualTo(1);
    }
}
