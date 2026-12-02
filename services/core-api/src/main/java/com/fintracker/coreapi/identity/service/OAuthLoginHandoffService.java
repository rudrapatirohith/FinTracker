package com.fintracker.coreapi.identity.service;

import com.fintracker.coreapi.identity.entity.AppUser;
import com.fintracker.coreapi.identity.entity.OAuthLoginHandoff;
import com.fintracker.coreapi.identity.repository.OAuthLoginHandoffRepository;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class OAuthLoginHandoffService {

    private final OAuthLoginHandoffRepository handoffRepository;
    private final RefreshTokenService refreshTokenService;
    private final Duration handoffTtl;

    public OAuthLoginHandoffService(
            OAuthLoginHandoffRepository handoffRepository,
            RefreshTokenService refreshTokenService,
            @Value("${fintracker.security.oauth.handoff-ttl}") Duration handoffTtl) {

        this.handoffRepository = handoffRepository;
        this.refreshTokenService = refreshTokenService;
        this.handoffTtl = handoffTtl;
    }

    /**
     * Creates a short-lived, single-use Google login code.
     *
     * The code has 256 bits of cryptographic entropy, is valid only for the
     * configured handoff TTL, and is stored only as a SHA-256 hash. It is a
     * temporary bearer credential: it must never be logged or reused.
     */
    @Transactional
    public String createHandoff(AppUser user) {

        if (user == null) {
            throw new IllegalArgumentException("An authenticated user is required.");
        }

        Instant now = Instant.now();

        // Generate a cryptographically random, URL-safe one-time code.
        String rawCode = refreshTokenService.generateToken();
        String codeHash = refreshTokenService.hashToken(rawCode);

        OAuthLoginHandoff handoff =
                new OAuthLoginHandoff(UUID.randomUUID(), codeHash, user, now, now.plus(handoffTtl));

        handoffRepository.save(handoff);

        return rawCode;
    }
}
