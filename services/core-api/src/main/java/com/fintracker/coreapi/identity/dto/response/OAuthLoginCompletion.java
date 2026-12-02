package com.fintracker.coreapi.identity.dto.response;

/**
 * Temporary result passed from the OAuth completion service to the HTTP
 * success handler. Only the short-lived handoff code crosses the redirect;
 * the refresh session is created when the browser exchanges it via the
 * same-origin frontend API proxy.
 */
public record OAuthLoginCompletion(String handoffCode) {}
