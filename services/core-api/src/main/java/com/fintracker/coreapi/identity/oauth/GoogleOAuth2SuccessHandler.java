package com.fintracker.coreapi.identity.oauth;

import com.fintracker.coreapi.identity.dto.response.OAuthLoginCompletion;
import com.fintracker.coreapi.identity.exception.OAuthAccountLinkRequiredException;
import com.fintracker.coreapi.identity.service.OAuthLoginCompletionService;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.io.IOException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.security.web.authentication.AuthenticationSuccessHandler;
import org.springframework.stereotype.Component;
import org.springframework.web.util.UriComponentsBuilder;

/**
 * Handles successful Google OAuth2 / OpenID Connect authentication.
 *
 * Google verifies the identity. FinTracker then creates a short-lived handoff
 * and redirects to the fixed frontend callback. The persistent refresh session
 * is created only when the browser exchanges the code through the frontend's
 * same-origin API proxy, so its HttpOnly cookie is first-party.
 */
@Component
public class GoogleOAuth2SuccessHandler implements AuthenticationSuccessHandler {

    private final OAuthLoginCompletionService completionService;

    // Fixed callback configured by the backend; never accept an arbitrary browser redirect.
    private final String frontendCallbackUrl;

    public GoogleOAuth2SuccessHandler(
            OAuthLoginCompletionService completionService,
            @Value("${fintracker.security.oauth.frontend-callback-url}") String frontendCallbackUrl) {

        this.completionService = completionService;
        this.frontendCallbackUrl = frontendCallbackUrl;
    }

    /**
     * Called by Spring Security after Google authentication, OAuth state, and
     * the configured PKCE exchange have been validated.
     */
    @Override
    public void onAuthenticationSuccess(
            HttpServletRequest request, HttpServletResponse response, Authentication authentication)
            throws IOException, ServletException {

        try {
            if (!(authentication.getPrincipal() instanceof OidcUser oidcUser)) {
                redirectWithError(response, "oauth_login_failed");
                return;
            }

            /*
             * Resolve/create the FinTracker identity and persist a hashed,
             * one-minute, single-use handoff. Do not set a refresh cookie on
             * Render: that cookie is third-party to the Vercel frontend.
             */
            OAuthLoginCompletion completion = completionService.completeLogin(oidcUser);

            String redirectUrl = UriComponentsBuilder.fromUriString(frontendCallbackUrl)
                    .queryParam("code", completion.handoffCode())
                    .build()
                    .encode()
                    .toUriString();

            // The temporary Spring OAuth session is no longer needed after authentication.
            invalidateTemporaryOAuthSession(request);
            response.sendRedirect(redirectUrl);

        } catch (OAuthAccountLinkRequiredException exception) {
            // Linking an existing account requires a separate explicit authenticated action.
            invalidateTemporaryOAuthSession(request);
            redirectWithError(response, "account_link_required");

        } catch (RuntimeException exception) {
            // Never expose internal authentication or database details in the redirect.
            invalidateTemporaryOAuthSession(request);
            redirectWithError(response, "oauth_login_failed");
        }
    }

    /** Redirect to the fixed callback with a controlled error code. */
    private void redirectWithError(HttpServletResponse response, String errorCode) throws IOException {

        String redirectUrl = UriComponentsBuilder.fromUriString(frontendCallbackUrl)
                .queryParam("error", errorCode)
                .build()
                .encode()
                .toUriString();

        response.sendRedirect(redirectUrl);
    }

    /**
     * Removes only Spring Security's temporary OAuth session. The persistent
     * FinTracker refresh session is created later during code exchange.
     */
    private void invalidateTemporaryOAuthSession(HttpServletRequest request) {

        HttpSession session = request.getSession(false);

        if (session != null) {
            session.invalidate();
        }
    }
}
