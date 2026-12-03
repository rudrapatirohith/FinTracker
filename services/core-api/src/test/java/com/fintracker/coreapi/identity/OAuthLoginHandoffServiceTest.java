package com.fintracker.coreapi.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.when;

import com.fintracker.coreapi.identity.entity.AppUser;
import com.fintracker.coreapi.identity.entity.OAuthLoginHandoff;
import com.fintracker.coreapi.identity.repository.OAuthLoginHandoffRepository;
import com.fintracker.coreapi.identity.service.OAuthLoginHandoffService;
import com.fintracker.coreapi.identity.service.RefreshTokenService;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class OAuthLoginHandoffServiceTest {
    @Mock private OAuthLoginHandoffRepository handoffs;
    @Mock private RefreshTokenService tokens;

    private OAuthLoginHandoffService service;
    private final Duration ttl = Duration.ofMinutes(1);

    @BeforeEach
    void setUp() {
        service = new OAuthLoginHandoffService(handoffs, tokens, ttl);
        lenient().when(tokens.generateToken()).thenReturn("high-entropy-raw-handoff-code");
        lenient().when(tokens.hashToken("high-entropy-raw-handoff-code")).thenReturn("a".repeat(64));
        lenient().when(handoffs.save(any(OAuthLoginHandoff.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));
    }

    @Test
    void returnsRawOneTimeCodeButPersistsOnlyItsHashAndConfiguredExpiry() {
        AppUser user = new AppUser(UUID.randomUUID(), "oauth@example.test", null);

        String rawCode = service.createHandoff(user);

        assertThat(rawCode).isEqualTo("high-entropy-raw-handoff-code");
        ArgumentCaptor<OAuthLoginHandoff> captor = ArgumentCaptor.forClass(OAuthLoginHandoff.class);
        verify(handoffs).save(captor.capture());
        OAuthLoginHandoff saved = captor.getValue();
        assertThat(saved.getCodeHash()).isEqualTo("a".repeat(64));
        assertThat(saved.getCodeHash()).isNotEqualTo(rawCode);
        assertThat(saved.getUser()).isSameAs(user);
        assertThat(Duration.between(saved.getCreatedAt(), saved.getExpiresAt())).isEqualTo(ttl);
        assertThat(saved.isConsumed()).isFalse();
        assertThat(saved.isExpired(Instant.now())).isFalse();
    }

    @Test
    void refusesToCreateAHandoffWithoutAnAuthenticatedUser() {
        assertThatThrownBy(() -> service.createHandoff(null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("authenticated user is required");
    }
}
