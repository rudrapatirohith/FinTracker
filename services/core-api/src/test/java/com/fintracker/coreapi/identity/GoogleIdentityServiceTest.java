package com.fintracker.coreapi.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fintracker.coreapi.identity.entity.AppUser;
import com.fintracker.coreapi.identity.entity.OAuthIdentity;
import com.fintracker.coreapi.identity.entity.OAuthProvider;
import com.fintracker.coreapi.identity.entity.UserProfile;
import com.fintracker.coreapi.identity.exception.InvalidOAuthIdentityException;
import com.fintracker.coreapi.identity.exception.OAuthAccountLinkRequiredException;
import com.fintracker.coreapi.identity.repository.AppUserRepository;
import com.fintracker.coreapi.identity.repository.OAuthIdentityRepository;
import com.fintracker.coreapi.identity.repository.UserProfileRepository;
import com.fintracker.coreapi.identity.service.GoogleIdentityService;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;

@ExtendWith(MockitoExtension.class)
class GoogleIdentityServiceTest {
    @Mock private AppUserRepository users;
    @Mock private OAuthIdentityRepository identities;
    @Mock private UserProfileRepository profiles;
    @Mock private OidcUser oidcUser;

    private GoogleIdentityService service;

    @BeforeEach
    void setUp() {
        service = new GoogleIdentityService(users, identities, profiles);
        lenient().when(oidcUser.getSubject()).thenReturn("google-subject-123");
        lenient().when(oidcUser.getClaimAsString("email")).thenReturn(" Customer@Example.Test ");
        lenient().when(oidcUser.getClaimAsString("name")).thenReturn("Test Customer");
        lenient().when(oidcUser.getClaim("email_verified")).thenReturn(Boolean.TRUE);
        lenient().when(identities.findByProviderAndProviderSubject(OAuthProvider.GOOGLE, "google-subject-123"))
                .thenReturn(Optional.empty());
        lenient().when(users.existsByEmailNormalized("customer@example.test")).thenReturn(false);
    }

    @Test
    void createsVerifiedGoogleOnlyUserProfileAndProviderIdentity() {
        when(users.saveAndFlush(any(AppUser.class))).thenAnswer(invocation -> invocation.getArgument(0));

        AppUser result = service.resolveGoogleUser(oidcUser);

        assertThat(result.getEmail()).isEqualTo("Customer@Example.Test");
        assertThat(result.getPasswordHash()).isNull();
        assertThat(result.getEmailVerifiedAt()).isNotNull();

        ArgumentCaptor<UserProfile> profileCaptor = ArgumentCaptor.forClass(UserProfile.class);
        verify(profiles).save(profileCaptor.capture());
        assertThat(profileCaptor.getValue().getUser().getId()).isEqualTo(result.getId());
        assertThat(profileCaptor.getValue().getFullName()).isEqualTo("Test Customer");

        ArgumentCaptor<OAuthIdentity> identityCaptor = ArgumentCaptor.forClass(OAuthIdentity.class);
        verify(identities).save(identityCaptor.capture());
        assertThat(identityCaptor.getValue().getProvider()).isEqualTo(OAuthProvider.GOOGLE);
        assertThat(identityCaptor.getValue().getProviderSubject()).isEqualTo("google-subject-123");
        assertThat(identityCaptor.getValue().getUser().getId()).isEqualTo(result.getId());
    }

    @Test
    void returnsTheExistingActiveUserForTheSameGoogleSubject() {
        AppUser existing = new AppUser(UUID.randomUUID(), "customer@example.test", null);
        OAuthIdentity identity = new OAuthIdentity(
                UUID.randomUUID(), existing, OAuthProvider.GOOGLE, "google-subject-123", "customer@example.test");
        when(identities.findByProviderAndProviderSubject(OAuthProvider.GOOGLE, "google-subject-123"))
                .thenReturn(Optional.of(identity));

        assertThat(service.resolveGoogleUser(oidcUser)).isSameAs(existing);
        verify(users, never()).saveAndFlush(any(AppUser.class));
        verify(profiles, never()).save(any(UserProfile.class));
    }

    @Test
    void refusesToSilentlyLinkAnExistingPasswordAccountByEmail() {
        when(users.existsByEmailNormalized("customer@example.test")).thenReturn(true);

        assertThatThrownBy(() -> service.resolveGoogleUser(oidcUser))
                .isInstanceOf(OAuthAccountLinkRequiredException.class);

        verify(users, never()).saveAndFlush(any(AppUser.class));
        verify(identities, never()).save(any(OAuthIdentity.class));
    }

    @Test
    void rejectsUnverifiedGoogleEmailBeforeAnyAccountLookupOrCreation() {
        when(oidcUser.getClaim("email_verified")).thenReturn(Boolean.FALSE);

        assertThatThrownBy(() -> service.resolveGoogleUser(oidcUser))
                .isInstanceOf(InvalidOAuthIdentityException.class);

        verify(identities, never()).findByProviderAndProviderSubject(any(), any());
        verify(users, never()).existsByEmailNormalized(any());
        verify(users, never()).saveAndFlush(any(AppUser.class));
    }

    @Test
    void rejectsMissingOrBlankProviderSubject() {
        when(oidcUser.getSubject()).thenReturn(" ");

        assertThatThrownBy(() -> service.resolveGoogleUser(oidcUser))
                .isInstanceOf(InvalidOAuthIdentityException.class);

        verify(identities, never()).findByProviderAndProviderSubject(eq(OAuthProvider.GOOGLE), any());
    }

    @Test
    void rejectsNullOidcPrincipal() {
        assertThatThrownBy(() -> service.resolveGoogleUser(null))
                .isInstanceOf(InvalidOAuthIdentityException.class);
    }
}
