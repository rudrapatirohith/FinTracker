package com.fintracker.coreapi.identity.service;

import com.fintracker.coreapi.identity.dto.response.OAuthLoginCompletion;
import com.fintracker.coreapi.identity.entity.AppUser;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class OAuthLoginCompletionService {

    private final GoogleIdentityService googleIdentityService;
    private final OAuthLoginHandoffService handoffService;

    public OAuthLoginCompletionService(
            GoogleIdentityService googleIdentityService,
            OAuthLoginHandoffService handoffService) {

        this.googleIdentityService = googleIdentityService;
        this.handoffService = handoffService;
    }

    /**
     * Resolves Google's verified identity and creates a temporary FinTracker
     * handoff. No refresh session is created on the Render callback: a cookie
     * set there is third-party to the Vercel frontend and may be blocked.
     * The refresh session is created later by the code-exchange transaction,
     * whose response travels through the same-origin frontend proxy.
     */
    @Transactional
    public OAuthLoginCompletion completeLogin(OidcUser oidcUser) {

        if (oidcUser == null) {
            throw new IllegalArgumentException("Google identity is required.");
        }

        // Resolve an existing Google identity or create a new FinTracker user.
        AppUser user = googleIdentityService.resolveGoogleUser(oidcUser);

        // Persist only the hash; the raw one-time code is returned exactly once.
        String handoffCode = handoffService.createHandoff(user);

        return new OAuthLoginCompletion(handoffCode);
    }
}
