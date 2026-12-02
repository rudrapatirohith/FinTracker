package com.fintracker.coreapi.identity.service;

import com.fintracker.coreapi.identity.entity.AppUser;
import com.fintracker.coreapi.identity.entity.OAuthLoginHandoff;
import com.fintracker.coreapi.identity.entity.UserStatus;
import com.fintracker.coreapi.identity.exception.InvalidOAuthHandoffException;
import com.fintracker.coreapi.identity.repository.OAuthLoginHandoffRepository;
import java.time.Instant;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class OAuthLoginExchangeService {

    private final OAuthLoginHandoffRepository handoffRepository;
    private final RefreshTokenService refreshTokenService;
    private final RefreshSessionService refreshSessionService;

    public OAuthLoginExchangeService(
            OAuthLoginHandoffRepository handoffRepository,
            RefreshTokenService refreshTokenService,
            RefreshSessionService refreshSessionService) {

        this.handoffRepository = handoffRepository;
        this.refreshTokenService = refreshTokenService;
        this.refreshSessionService = refreshSessionService;
    }

    /**
     * Consumes a one-time Google handoff and creates FinTracker's durable
     * refresh session in the same database transaction.
     *
     * The code is a high-entropy, short-lived bearer credential. Only its hash
     * is stored, and a pessimistic row lock prevents concurrent replay.
     *
     * Creating the refresh session here lets the controller set its HttpOnly
     * cookie on the frontend origin through the same-origin Next.js proxy.
     */
    @Transactional
    public LoginResult exchange(String rawCode) {

        if (rawCode == null || rawCode.isBlank()) {
            throw new InvalidOAuthHandoffException();
        }

        Instant now = Instant.now();
        String codeHash = refreshTokenService.hashToken(rawCode);

        // Lock the handoff so only one concurrent request can consume it.
        OAuthLoginHandoff handoff =
                handoffRepository.findByCodeHashForUpdate(codeHash).orElseThrow(InvalidOAuthHandoffException::new);

        if (handoff.isConsumed() || handoff.isExpired(now)) {
            throw new InvalidOAuthHandoffException();
        }

        AppUser user = handoff.getUser();
        if (user == null || user.getStatus() != UserStatus.ACTIVE) {
            throw new InvalidOAuthHandoffException();
        }

        // The code consumption and refresh-session insert commit or roll back together.
        handoff.consume(now);

        // Only the token hash is persisted; the raw token goes to the controller
        // solely so it can be written into an HttpOnly cookie.
        return refreshSessionService.createSessionForAuthenticatedUser(user);
    }
}
