package com.koval.trainingplannerbackend.oauth;

import com.koval.trainingplannerbackend.auth.AuthPrincipalService;
import com.koval.trainingplannerbackend.auth.JwtService;

import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.auth.User;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;

@Service
public class OAuthService {

    private final OAuthClientRepository clientRepository;
    private final AuthorizationCodeRepository codeRepository;
    private final UserService userService;
    private final MongoTemplate mongoTemplate;
    private final JwtService jwtService;
    private final AuthPrincipalService principalService;
    private final ClientMetadataResolver metadataResolver;

    @Value("${oauth.code-ttl:300}")
    private int codeTtlSeconds;

    public OAuthService(OAuthClientRepository clientRepository,
                        AuthorizationCodeRepository codeRepository,
                        UserService userService,
                        MongoTemplate mongoTemplate,
                        JwtService jwtService,
                        AuthPrincipalService principalService,
                        ClientMetadataResolver metadataResolver) {
        this.clientRepository = clientRepository;
        this.codeRepository = codeRepository;
        this.userService = userService;
        this.mongoTemplate = mongoTemplate;
        this.jwtService = jwtService;
        this.principalService = principalService;
        this.metadataResolver = metadataResolver;
    }

    static final int MAX_REDIRECT_URIS = 10;
    static final int MAX_CLIENT_NAME_LENGTH = 100;

    // --- Client Registration ---

    public record ClientRegistrationResult(String clientId, String clientSecret, String clientName, List<String> redirectUris) {}

    public ClientRegistrationResult registerClient(String clientName, List<String> redirectUris) {
        if (redirectUris == null || redirectUris.isEmpty() || redirectUris.size() > MAX_REDIRECT_URIS) {
            throw new IllegalArgumentException("Between 1 and " + MAX_REDIRECT_URIS + " redirect_uris are required");
        }
        for (String uri : redirectUris) {
            if (!RedirectUriPolicy.isAllowed(uri)) {
                throw new IllegalArgumentException("redirect_uri not allowed: use https, a loopback http address or a native app scheme");
            }
        }
        if (clientName != null && clientName.length() > MAX_CLIENT_NAME_LENGTH) {
            clientName = clientName.substring(0, MAX_CLIENT_NAME_LENGTH);
        }
        String clientId = UUID.randomUUID().toString();
        String clientSecret = generateRandomHex(40);

        OAuthClient client = new OAuthClient();
        client.setClientId(clientId);
        client.setClientSecretHash(sha256(clientSecret));
        client.setClientName(clientName);
        client.setRedirectUris(redirectUris);
        client.setCreatedAt(Instant.now());
        clientRepository.save(client);

        return new ClientRegistrationResult(clientId, clientSecret, clientName, redirectUris);
    }

    /** Human-readable name of a client, for the consent screen; empty when it is unknown or unusable. */
    public java.util.Optional<String> clientName(String clientId) {
        if (ClientMetadataResolver.isMetadataDocumentUrl(clientId)) {
            try {
                return java.util.Optional.of(metadataResolver.resolve(clientId).clientName());
            } catch (IllegalArgumentException e) {
                return java.util.Optional.empty();
            }
        }
        return clientRepository.findByClientId(clientId)
                .filter(c -> c.getMetadataUrl() == null)
                .map(OAuthClient::getClientName);
    }

    // --- Authorization ---

    public String authorize(String clientId, String redirectUri, String codeChallenge, String codeChallengeMethod, String userId) {
        boolean metadataClient = ClientMetadataResolver.isMetadataDocumentUrl(clientId);
        List<String> allowedRedirects = metadataClient
                ? metadataResolver.resolve(clientId).redirectUris()
                : registeredClient(clientId).getRedirectUris();

        // Re-check the policy here too: clients registered before it existed may hold unsafe URIs.
        if (!allowedRedirects.contains(redirectUri) || !RedirectUriPolicy.isAllowed(redirectUri)) {
            throw new IllegalArgumentException("Invalid redirect_uri");
        }
        // OAuth 2.1 / MCP: PKCE is mandatory and only S256 is supported (as advertised in metadata).
        if (codeChallenge == null || codeChallenge.isBlank()) {
            throw new IllegalArgumentException("code_challenge is required (PKCE)");
        }
        if (!"S256".equals(codeChallengeMethod)) {
            throw new IllegalArgumentException("Unsupported code_challenge_method: only S256 is allowed");
        }

        String grantClientId = null;
        if (metadataClient) {
            grantClientId = metadataGrant(clientId, userId).getClientId();
        } else {
            OAuthClient client = registeredClient(clientId);
            if (client.getUserId() == null) {
                client.setUserId(userId);
                clientRepository.save(client);
            }
        }

        String code = generateRandomHex(40);

        AuthorizationCode authCode = new AuthorizationCode();
        authCode.setCodeHash(sha256(code));
        authCode.setClientId(clientId);
        authCode.setGrantClientId(grantClientId);
        authCode.setUserId(userId);
        authCode.setRedirectUri(redirectUri);
        authCode.setCodeChallenge(codeChallenge);
        authCode.setCodeChallengeMethod(codeChallengeMethod);
        authCode.setExpiresAt(Instant.now().plusSeconds(codeTtlSeconds));
        authCode.setUsed(false);
        codeRepository.save(authCode);

        return code;
    }

    // --- Token Exchange ---

    public record TokenResult(String accessToken, String tokenType, long expiresIn) {}

    public TokenResult exchangeCode(String code, String redirectUri, String clientId, String clientSecret, String codeVerifier) {
        // Metadata-document clients are public: the code is bound to them by PKCE, not a secret.
        boolean metadataClient = ClientMetadataResolver.isMetadataDocumentUrl(clientId);
        if (!metadataClient) {
            OAuthClient client = registeredClient(clientId);
            if (clientSecret == null || !MessageDigest.isEqual(
                    client.getClientSecretHash().getBytes(StandardCharsets.US_ASCII),
                    sha256(clientSecret).getBytes(StandardCharsets.US_ASCII))) {
                throw new IllegalArgumentException("Invalid client_secret");
            }
        }

        AuthorizationCode authCode = codeRepository.findByCodeHash(sha256(code))
                .orElseThrow(() -> new IllegalArgumentException("Invalid authorization code"));

        if (Boolean.TRUE.equals(authCode.getUsed())) {
            throw new IllegalArgumentException("Authorization code already used");
        }

        if (authCode.getExpiresAt().isBefore(Instant.now())) {
            throw new IllegalArgumentException("Authorization code expired");
        }

        if (!authCode.getClientId().equals(clientId)) {
            throw new IllegalArgumentException("Client mismatch");
        }

        if (!authCode.getRedirectUri().equals(redirectUri)) {
            throw new IllegalArgumentException("Redirect URI mismatch");
        }

        // PKCE is mandatory: codes issued before that (no challenge) are not redeemable, and a code
        // is never redeemable without its verifier, so an intercepted code is useless on its own.
        if (authCode.getCodeChallenge() == null || codeVerifier == null || codeVerifier.isBlank()) {
            throw new IllegalArgumentException("code_verifier is required");
        }
        String computedChallenge = base64UrlEncode(sha256Bytes(codeVerifier));
        if (!MessageDigest.isEqual(computedChallenge.getBytes(StandardCharsets.US_ASCII),
                authCode.getCodeChallenge().getBytes(StandardCharsets.US_ASCII))) {
            throw new IllegalArgumentException("PKCE verification failed");
        }

        // Atomic single-use redemption: only one concurrent exchange can flip used=false→true.
        if (!markCodeUsed(authCode.getId())) {
            throw new IllegalArgumentException("Authorization code already used");
        }

        // The token carries the id of the record whose deletion revokes it: the registered client,
        // or the user's grant to a metadata-document client.
        String tokenClientId = metadataClient ? authCode.getGrantClientId() : clientId;
        OAuthClient tokenClient = clientRepository.findByClientId(tokenClientId)
                .orElseThrow(() -> new IllegalArgumentException("Client access was revoked"));
        tokenClient.setLastUsedAt(Instant.now());
        clientRepository.save(tokenClient);

        User user = userService.getUserById(authCode.getUserId());
        String jwt = jwtService.issueMcpToken(user, tokenClientId);

        return new TokenResult(jwt, "Bearer", jwtService.expiresInSeconds());
    }

    /** A client registered through /oauth/register (never a metadata-document grant record). */
    private OAuthClient registeredClient(String clientId) {
        return clientRepository.findByClientId(clientId)
                .filter(c -> c.getMetadataUrl() == null && c.getClientSecretHash() != null)
                .orElseThrow(() -> new IllegalArgumentException("Unknown client_id"));
    }

    /**
     * The user's grant to a metadata-document client, created on first consent. It shows in the
     * user's connected apps like a registered client, and deleting it revokes the client's tokens.
     */
    private OAuthClient metadataGrant(String metadataUrl, String userId) {
        String name = metadataResolver.resolve(metadataUrl).clientName();
        OAuthClient grant = clientRepository.findFirstByUserIdAndMetadataUrl(userId, metadataUrl)
                .orElseGet(() -> {
                    OAuthClient created = new OAuthClient();
                    created.setClientId("cimd-" + UUID.randomUUID());
                    created.setMetadataUrl(metadataUrl);
                    created.setUserId(userId);
                    created.setCreatedAt(Instant.now());
                    return created;
                });
        grant.setClientName(name);
        return clientRepository.save(grant);
    }

    private boolean markCodeUsed(String authCodeId) {
        Query query = new Query(Criteria.where("_id").is(authCodeId).and("used").ne(true));
        return mongoTemplate.updateFirst(query, Update.update("used", true), AuthorizationCode.class)
                .getModifiedCount() == 1;
    }

    // --- Client Management ---

    public record ClientSummary(String id, String clientName, String clientIdPrefix, Instant createdAt, Instant lastUsedAt) {}

    public List<ClientSummary> listClients(String userId) {
        return clientRepository.findByUserId(userId).stream()
                .map(c -> new ClientSummary(
                        c.getId(),
                        c.getClientName(),
                        c.getClientId().substring(0, Math.min(8, c.getClientId().length())),
                        c.getCreatedAt(),
                        c.getLastUsedAt()))
                .toList();
    }

    /** Delete the caller's client. Tokens it obtained stop working (see JwtAuthenticationFilter). */
    public void deleteClient(String id, String userId) {
        clientRepository.findById(id)
                .filter(c -> userId.equals(c.getUserId()))
                .ifPresent(c -> {
                    clientRepository.delete(c);
                    principalService.evictClient(c.getClientId());
                });
    }

    // --- Internal helpers ---

    static String sha256(String input) {
        return HexFormat.of().formatHex(sha256Bytes(input));
    }

    private static byte[] sha256Bytes(String input) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return digest.digest(input.getBytes(StandardCharsets.UTF_8));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 not available", e);
        }
    }

    private static String base64UrlEncode(byte[] bytes) {
        return java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String generateRandomHex(int length) {
        byte[] bytes = new byte[length / 2];
        new SecureRandom().nextBytes(bytes);
        return HexFormat.of().formatHex(bytes);
    }
}
