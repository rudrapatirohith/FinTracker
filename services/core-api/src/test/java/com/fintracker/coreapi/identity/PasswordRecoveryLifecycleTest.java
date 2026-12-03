package com.fintracker.coreapi.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fintracker.coreapi.identity.dto.request.ForgotPasswordRequest;
import com.fintracker.coreapi.identity.dto.request.ResetPasswordRequest;
import com.fintracker.coreapi.identity.entity.AppUser;
import com.fintracker.coreapi.identity.entity.PasswordResetToken;
import com.fintracker.coreapi.identity.repository.AppUserRepository;
import com.fintracker.coreapi.identity.repository.PasswordResetTokenRepository;
import com.fintracker.coreapi.identity.service.PasswordRecoveryService;
import com.fintracker.coreapi.identity.service.RefreshSessionService;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Optional;
import java.util.Properties;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.server.ResponseStatusException;

@ExtendWith(MockitoExtension.class)
class PasswordRecoveryLifecycleTest {
    @Mock private AppUserRepository users;
    @Mock private PasswordResetTokenRepository tokens;
    @Mock private PasswordEncoder passwordEncoder;
    @Mock private RefreshSessionService refreshSessions;
    @Mock private ObjectProvider<JavaMailSender> mailSenderProvider;
    @Mock private JavaMailSender mailSender;

    private PasswordRecoveryService service;
    private final Duration ttl = Duration.ofMinutes(30);

    @BeforeEach
    void setUp() {
        service = new PasswordRecoveryService(
                users, tokens, passwordEncoder, refreshSessions, mailSenderProvider,
                "smtp.example.test", "no-reply@example.test",
                "https://fintracker.example.test/auth/reset-password", ttl);
    }

    @Test
    void unknownEmailReceivesTheSameAcceptedBehaviorWithoutCreatingAToken() {
        when(mailSenderProvider.getIfAvailable()).thenReturn(mailSender);
        when(users.findByEmailNormalized("unknown@example.test")).thenReturn(Optional.empty());

        service.requestReset(new ForgotPasswordRequest("  Unknown@Example.Test  "));

        verify(tokens, never()).save(any(PasswordResetToken.class));
        verify(tokens, never()).deleteAllByUserId(any(UUID.class));
        verify(mailSender, never()).send(any(MimeMessage.class));
    }

    @Test
    void knownEmailReceivesOneTimeLinkWhileOnlyTokenDigestIsPersisted() throws Exception {
        AppUser user = new AppUser(UUID.randomUUID(), "customer@example.test", "$argon2id$hash");
        when(mailSenderProvider.getIfAvailable()).thenReturn(mailSender);
        when(users.findByEmailNormalized("customer@example.test")).thenReturn(Optional.of(user));
        when(mailSender.createMimeMessage()).thenReturn(new MimeMessage(Session.getInstance(new Properties())));

        service.requestReset(new ForgotPasswordRequest(" CUSTOMER@example.test "));

        ArgumentCaptor<PasswordResetToken> tokenCaptor = ArgumentCaptor.forClass(PasswordResetToken.class);
        verify(tokens).save(tokenCaptor.capture());
        PasswordResetToken saved = tokenCaptor.getValue();
        String storedHash = (String) ReflectionTestUtils.getField(saved, "tokenHash");
        assertThat(storedHash).hasSize(64).matches("^[0-9a-f]{64}$");
        assertThat(saved.getUserId()).isEqualTo(user.getId());
        assertThat(saved.getExpiresAt()).isAfter(Instant.now().plus(ttl).minusSeconds(5));
        assertThat(saved.getExpiresAt()).isBefore(Instant.now().plus(ttl).plusSeconds(5));

        ArgumentCaptor<MimeMessage> messageCaptor = ArgumentCaptor.forClass(MimeMessage.class);
        verify(mailSender).send(messageCaptor.capture());
        String body = messageCaptor.getValue().getContent().toString();
        String rawToken = body.substring(body.indexOf("token=") + "token=".length()).split("\\s")[0];
        assertThat(rawToken).isNotBlank();
        assertThat(rawToken).isNotEqualTo(storedHash);
        assertThat(sha256(rawToken)).isEqualTo(storedHash);
        verify(tokens).deleteAllByUserId(user.getId());
    }

    @Test
    void mailFailureRemovesTheNewlyCreatedResetToken() throws Exception {
        AppUser user = new AppUser(UUID.randomUUID(), "mail-failure@example.test", "$argon2id$hash");
        when(mailSenderProvider.getIfAvailable()).thenReturn(mailSender);
        when(users.findByEmailNormalized("mail-failure@example.test")).thenReturn(Optional.of(user));
        when(mailSender.createMimeMessage()).thenReturn(new MimeMessage(Session.getInstance(new Properties())));
        doThrow(new MailSendException("provider error")).when(mailSender).send(any(MimeMessage.class));

        service.requestReset(new ForgotPasswordRequest("mail-failure@example.test"));

        verify(tokens).save(any(PasswordResetToken.class));
        verify(tokens, org.mockito.Mockito.times(2)).deleteAllByUserId(user.getId());
    }

    @Test
    void successfulResetChangesPasswordRevokesSessionsAndConsumesAllResetTokens() {
        String rawToken = "one-time-reset-token";
        AppUser user = new AppUser(UUID.randomUUID(), "reset@example.test", "$argon2id$old");
        PasswordResetToken token = new PasswordResetToken(user.getId(), sha256(rawToken), Instant.now().plus(ttl));
        when(tokens.findByTokenHashForUpdate(sha256(rawToken))).thenReturn(Optional.of(token));
        when(users.findById(user.getId())).thenReturn(Optional.of(user));
        when(passwordEncoder.encode("NewSecurePassword123!")).thenReturn("$argon2id$new-password-hash");

        service.resetPassword(new ResetPasswordRequest(rawToken, "NewSecurePassword123!"));

        assertThat(user.getPasswordHash()).isEqualTo("$argon2id$new-password-hash");
        verify(users).save(user);
        verify(refreshSessions).revokeAllSessionsForUser(user.getId());
        verify(tokens).deleteAllByUserId(user.getId());
    }

    @Test
    void expiredResetTokenIsDeletedAndCannotChangeThePassword() {
        String rawToken = "expired-reset-token";
        UUID userId = UUID.randomUUID();
        PasswordResetToken token = new PasswordResetToken(userId, sha256(rawToken), Instant.now().minusSeconds(1));
        when(tokens.findByTokenHashForUpdate(sha256(rawToken))).thenReturn(Optional.of(token));

        assertThatThrownBy(() -> service.resetPassword(
                        new ResetPasswordRequest(rawToken, "NewSecurePassword123!")))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(error -> assertThat(((ResponseStatusException) error).getStatusCode())
                        .isEqualTo(HttpStatus.BAD_REQUEST));

        verify(tokens).deleteAllByUserId(userId);
        verify(users, never()).save(any(AppUser.class));
        verify(refreshSessions, never()).revokeAllSessionsForUser(any(UUID.class));
    }

    @Test
    void unknownResetTokenDoesNotTouchAccountsOrSessions() {
        String rawToken = "unknown-reset-token";
        when(tokens.findByTokenHashForUpdate(sha256(rawToken))).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.resetPassword(
                        new ResetPasswordRequest(rawToken, "NewSecurePassword123!")))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(error -> assertThat(((ResponseStatusException) error).getStatusCode())
                        .isEqualTo(HttpStatus.BAD_REQUEST));

        verify(users, never()).save(any(AppUser.class));
        verify(refreshSessions, never()).revokeAllSessionsForUser(any(UUID.class));
        verify(tokens, never()).deleteAllByUserId(any(UUID.class));
    }

    private static String sha256(String value) {
        try {
            return HexFormat.of().formatHex(
                    MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception exception) {
            throw new IllegalStateException(exception);
        }
    }
}
