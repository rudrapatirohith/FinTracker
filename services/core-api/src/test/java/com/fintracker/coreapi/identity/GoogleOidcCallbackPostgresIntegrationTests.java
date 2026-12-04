package com.fintracker.coreapi.identity;

import static org.assertj.core.api.Assertions.assertThat;

import com.fintracker.coreapi.identity.repository.AppUserRepository;
import com.fintracker.coreapi.identity.entity.OAuthProvider;
import com.fintracker.coreapi.identity.repository.OAuthIdentityRepository;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URLDecoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.MessageDigest;
import java.security.interfaces.RSAPrivateKey;
import java.security.interfaces.RSAPublicKey;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Collectors;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * Exercises Spring Security's real authorization redirect and OIDC callback
 * against a deterministic local provider. The test verifies state, nonce,
 * PKCE, ID-token signature/issuer/audience validation, identity persistence,
 * and the fixed frontend handoff redirect without calling Google.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Testcontainers
class GoogleOidcCallbackPostgresIntegrationTests {
    private static final String CLIENT_ID = "fintracker-local-oidc-client";
    private static final String CLIENT_SECRET = "local-oidc-secret";
    private static final String SUBJECT = "local-provider-subject-001";
    private static final String EMAIL = "oidc.customer@example.test";
    private static final AtomicReference<String> NONCE = new AtomicReference<>();
    private static final AtomicReference<String> CODE_CHALLENGE = new AtomicReference<>();
    private static final AtomicReference<String> CODE_VERIFIER = new AtomicReference<>();
    private static HttpServer provider;
    private static RSAKey signingKey;
    private static String issuer;

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine")
            .withDatabaseName("fintracker_oidc_test")
            .withUsername("fintracker_test")
            .withPassword("test_password");

    @DynamicPropertySource
    static void configure(DynamicPropertyRegistry registry) throws Exception {
        startProvider();
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("spring.datasource.driver-class-name", () -> "org.postgresql.Driver");
        registry.add("spring.flyway.enabled", () -> true);
        registry.add("spring.jpa.hibernate.ddl-auto", () -> "validate");
        registry.add("spring.security.oauth2.client.registration.google.client-id", () -> CLIENT_ID);
        registry.add("spring.security.oauth2.client.registration.google.client-secret", () -> CLIENT_SECRET);
        registry.add("spring.security.oauth2.client.registration.google.scope", () -> "openid,profile,email");
        registry.add("spring.security.oauth2.client.provider.google.issuer-uri", () -> issuer);
        registry.add("fintracker.security.oauth.frontend-callback-url",
                () -> "http://localhost:3000/auth/callback");
    }

    private static synchronized void startProvider() throws Exception {
        if (provider != null) return;
        KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
        generator.initialize(2048);
        KeyPair pair = generator.generateKeyPair();
        signingKey = new RSAKey.Builder((RSAPublicKey) pair.getPublic())
                .privateKey((RSAPrivateKey) pair.getPrivate())
                .keyID("fintracker-local-oidc-key")
                .build();

        provider = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        issuer = "http://127.0.0.1:" + provider.getAddress().getPort();
        provider.createContext("/.well-known/openid-configuration", exchange -> respond(exchange, 200,
                "{\"issuer\":\"" + issuer + "\","
                        + "\"authorization_endpoint\":\"" + issuer + "/authorize\","
                        + "\"token_endpoint\":\"" + issuer + "/token\","
                        + "\"userinfo_endpoint\":\"" + issuer + "/userinfo\","
                        + "\"jwks_uri\":\"" + issuer + "/jwks\","
                        + "\"response_types_supported\":[\"code\"],"
                        + "\"subject_types_supported\":[\"public\"],"
                        + "\"id_token_signing_alg_values_supported\":[\"RS256\"],"
                        + "\"grant_types_supported\":[\"authorization_code\"],"
                        + "\"scopes_supported\":[\"openid\",\"profile\",\"email\"]}"));
        provider.createContext("/jwks", exchange -> respond(exchange, 200,
                "{\"keys\":[" + signingKey.toPublicJWK().toJSONString() + "]}"));
        provider.createContext("/authorize", exchange -> {
            Map<String, String> query = parameters(exchange.getRequestURI().getRawQuery());
            NONCE.set(query.get("nonce"));
            CODE_CHALLENGE.set(query.get("code_challenge"));
            String callback = query.get("redirect_uri") + "?code=local-authorization-code&state="
                    + query.get("state");
            exchange.getResponseHeaders().add("Location", callback);
            exchange.sendResponseHeaders(302, -1);
            exchange.close();
        });
        provider.createContext("/token", exchange -> {
            String form = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            Map<String, String> values = parameters(form);
            String verifier = values.get("code_verifier");
            CODE_VERIFIER.set(verifier);
            String challenge = pkceChallenge(verifier);
            if (!challenge.equals(CODE_CHALLENGE.get())
                    || !"local-authorization-code".equals(values.get("code"))) {
                respond(exchange, 400, "{\"error\":\"invalid_grant\"}");
                return;
            }
            String idToken = createIdToken();
            respond(exchange, 200, "{\"access_token\":\"local-access-token\","
                    + "\"token_type\":\"Bearer\",\"expires_in\":3600,"
                    + "\"id_token\":\"" + idToken + "\"}");
        });
        provider.createContext("/userinfo", exchange -> respond(exchange, 200,
                "{\"sub\":\"" + SUBJECT + "\",\"email\":\"" + EMAIL
                        + "\",\"email_verified\":true,\"name\":\"OIDC Test Customer\"}"));
        provider.start();
    }

    private static String createIdToken() {
        try {
            Instant now = Instant.now();
            JWTClaimsSet claims = new JWTClaimsSet.Builder()
                    .issuer(issuer)
                    .subject(SUBJECT)
                    .audience(CLIENT_ID)
                    .issueTime(Date.from(now))
                    .expirationTime(Date.from(now.plusSeconds(300)))
                    .claim("nonce", NONCE.get())
                    .claim("email", EMAIL)
                    .claim("email_verified", true)
                    .claim("name", "OIDC Test Customer")
                    .build();
            SignedJWT jwt = new SignedJWT(
                    new JWSHeader.Builder(JWSAlgorithm.RS256).keyID(signingKey.getKeyID()).build(), claims);
            jwt.sign(new RSASSASigner(signingKey));
            return jwt.serialize();
        } catch (Exception exception) {
            throw new IllegalStateException("Could not sign the local OIDC test token.", exception);
        }
    }

    private static String pkceChallenge(String verifier) {
        try {
            return Base64.getUrlEncoder().withoutPadding().encodeToString(
                    MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII)));
        } catch (Exception exception) {
            throw new IllegalStateException("Could not calculate the local PKCE challenge.", exception);
        }
    }

    private static Map<String, String> parameters(String raw) {
        return java.util.Arrays.stream(raw.split("&"))
                .map(pair -> pair.split("=", 2))
                .collect(Collectors.toMap(
                        pair -> URLDecoder.decode(pair[0], StandardCharsets.UTF_8),
                        pair -> URLDecoder.decode(pair.length == 2 ? pair[1] : "", StandardCharsets.UTF_8)));
    }

    private static void respond(HttpExchange exchange, int status, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().add("Content-Type", "application/json");
        exchange.sendResponseHeaders(status, bytes.length);
        exchange.getResponseBody().write(bytes);
        exchange.close();
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private AppUserRepository users;
    @Autowired private OAuthIdentityRepository identities;

    @BeforeEach
    void cleanDatabase() {
        jdbc.update("DELETE FROM oauth_login_handoffs");
        jdbc.update("DELETE FROM user_sessions");
        jdbc.update("DELETE FROM oauth_identities");
        jdbc.update("DELETE FROM user_profiles");
        jdbc.update("DELETE FROM app_users");
        NONCE.set(null);
        CODE_CHALLENGE.set(null);
        CODE_VERIFIER.set(null);
    }

    @AfterAll
    static void stopProvider() {
        if (provider != null) provider.stop(0);
    }

    @Test
    void authorizationRedirectAndOidcCallbackCreateIdentityAndFixedFrontendHandoff() throws Exception {
        MvcResult authorization = mockMvc.perform(
                        org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                                .get("/oauth2/authorization/google"))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().is3xxRedirection())
                .andReturn();

        String authorizationLocation = authorization.getResponse().getHeader("Location");
        assertThat(authorizationLocation).startsWith(issuer + "/authorize");
        MockHttpSession session = (MockHttpSession) authorization.getRequest().getSession(false);
        assertThat(session).isNotNull();

        HttpResponse<Void> providerRedirect = HttpClient.newHttpClient().send(
                HttpRequest.newBuilder(URI.create(authorizationLocation)).GET().build(),
                HttpResponse.BodyHandlers.discarding());
        assertThat(providerRedirect.statusCode()).isEqualTo(302);
        String callbackLocation = providerRedirect.headers().firstValue("Location").orElseThrow();
        URI callback = URI.create(callbackLocation);

        MvcResult callbackResult = mockMvc.perform(
                        org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                                .get(callback.getRawPath() + "?" + callback.getRawQuery())
                                .session(session))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().is3xxRedirection())
                .andReturn();

        String frontendRedirect = callbackResult.getResponse().getHeader("Location");
        assertThat(frontendRedirect).startsWith("http://localhost:3000/auth/callback?code=");
        assertThat(frontendRedirect).doesNotContain("access_token", "refresh_token", "error=");
        assertThat(NONCE.get()).isNotBlank();
        assertThat(CODE_CHALLENGE.get()).isNotBlank();
        assertThat(CODE_VERIFIER.get()).isNotBlank();
        assertThat(users.findByEmailNormalized(EMAIL)).isPresent();
        assertThat(identities.findAll()).anySatisfy(identity -> {
            assertThat(identity.getProvider()).isEqualTo(OAuthProvider.GOOGLE);
            assertThat(identity.getProviderSubject()).isEqualTo(SUBJECT);
        });
        assertThat(jdbc.queryForObject(
                "SELECT COUNT(*) FROM oauth_login_handoffs WHERE consumed_at IS NULL", Integer.class))
                .isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM user_sessions", Integer.class)).isZero();
    }
}
