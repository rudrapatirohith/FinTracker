package com.fintracker.coreapi.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fintracker.coreapi.identity.dto.request.UserProfileUpdateRequest;
import com.fintracker.coreapi.identity.entity.AppUser;
import com.fintracker.coreapi.identity.entity.UserProfile;
import com.fintracker.coreapi.identity.repository.AppUserRepository;
import com.fintracker.coreapi.identity.repository.UserProfileRepository;
import com.fintracker.coreapi.identity.service.AuthenticatedUserProvider;
import com.fintracker.coreapi.identity.service.UserProfileService;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.server.ResponseStatusException;

@ExtendWith(MockitoExtension.class)
class UserProfileServiceTest {
    @Mock private UserProfileRepository profiles;
    @Mock private AppUserRepository users;

    private final AuthenticatedUserProvider authenticatedUsers = new AuthenticatedUserProvider();
    private UserProfileService service;
    private UUID userId;
    private AppUser user;

    @BeforeEach
    void setUp() {
        userId = UUID.randomUUID();
        user = new AppUser(userId, "profile@example.test", "$argon2id$test-hash");
        Jwt jwt = Jwt.withTokenValue("profile-unit-test-token")
                .header("alg", "HS256")
                .subject(userId.toString())
                .build();
        SecurityContextHolder.getContext().setAuthentication(
                new TestingAuthenticationToken(jwt, "credentials", "ROLE_USER"));
        service = new UserProfileService(profiles, users, authenticatedUsers);
        when(users.findById(userId)).thenReturn(Optional.of(user));
    }

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void getCurrentProfileReturnsOnlySafeUserAndPreferenceFields() {
        UserProfile profile = new UserProfile(user, "Profile Customer");
        when(profiles.findById(userId)).thenReturn(Optional.of(profile));

        var result = service.getCurrentProfile();

        assertThat(result.userId()).isEqualTo(userId);
        assertThat(result.email()).isEqualTo("profile@example.test");
        assertThat(result.fullName()).isEqualTo("Profile Customer");
        assertThat(result.currencyPreference()).isEqualTo("USD");
        assertThat(result.timezone()).isEqualTo("UTC");
        // The public DTO deliberately has no password-hash or session-token field.
        assertThat(result.getClass().getRecordComponents())
                .extracting(component -> component.getName())
                .doesNotContain("passwordHash", "refreshToken", "accessToken");
    }

    @Test
    void updateNormalizesNameCurrencyAndTimezoneForTheAuthenticatedUser() {
        UserProfile profile = new UserProfile(user, "Old Name");
        when(profiles.findById(userId)).thenReturn(Optional.of(profile));
        when(profiles.save(any(UserProfile.class))).thenAnswer(invocation -> invocation.getArgument(0));

        var result = service.updateCurrentProfile(
                new UserProfileUpdateRequest("  Updated Name  ", "inr", " America/New_York "));

        assertThat(result.fullName()).isEqualTo("Updated Name");
        assertThat(result.currencyPreference()).isEqualTo("INR");
        assertThat(result.timezone()).isEqualTo("America/New_York");
        verify(profiles).save(profile);
    }

    @Test
    void updateCreatesAMissingProfileWithTheSafeDefaultPreferences() {
        when(profiles.findById(userId)).thenReturn(Optional.empty());
        when(profiles.save(any(UserProfile.class))).thenAnswer(invocation -> invocation.getArgument(0));

        var result = service.updateCurrentProfile(
                new UserProfileUpdateRequest("New Profile", "INR", "Europe/Paris"));

        assertThat(result.fullName()).isEqualTo("New Profile");
        assertThat(result.currencyPreference()).isEqualTo("INR");
        assertThat(result.timezone()).isEqualTo("Europe/Paris");

        ArgumentCaptor<UserProfile> captor = ArgumentCaptor.forClass(UserProfile.class);
        verify(profiles, org.mockito.Mockito.times(2)).save(captor.capture());
        assertThat(captor.getAllValues()).allSatisfy(saved -> assertThat(saved.getUser().getId()).isEqualTo(userId));
    }

    @Test
    void missingProfileIsNotSilentlyReturnedAsAnEmptyProfile() {
        when(profiles.findById(userId)).thenReturn(Optional.empty());

        assertThatThrownBy(service::getCurrentProfile)
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(error -> assertThat(((ResponseStatusException) error).getStatusCode())
                        .isEqualTo(HttpStatus.NOT_FOUND));
        verify(profiles, never()).save(any(UserProfile.class));
    }

    @Test
    void updateRejectsCurrencyPreferencesNotSupportedByTheFrontend() {
        assertThatThrownBy(() -> service.updateCurrentProfile(
                        new UserProfileUpdateRequest("Name", "XYZ", "UTC")))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(error -> {
                    assertThat(((ResponseStatusException) error).getStatusCode())
                            .isEqualTo(HttpStatus.BAD_REQUEST);
                    assertThat(error.getMessage()).contains("currencyPreference must be USD or INR");
                });
        verify(profiles, never()).save(any(UserProfile.class));
    }

    @Test
    void missingAuthenticatedAccountCannotBeUpdated() {
        when(users.findById(userId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.updateCurrentProfile(
                        new UserProfileUpdateRequest("Name", "USD", "UTC")))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(error -> assertThat(((ResponseStatusException) error).getStatusCode())
                        .isEqualTo(HttpStatus.NOT_FOUND));
        verify(profiles, never()).save(any(UserProfile.class));
    }
}
