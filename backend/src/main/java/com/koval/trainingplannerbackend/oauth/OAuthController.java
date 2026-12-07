package com.koval.trainingplannerbackend.oauth;

import com.koval.trainingplannerbackend.config.RequestRateLimiter;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Duration;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.koval.trainingplannerbackend.auth.SecurityUtils;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
public class OAuthController {

    private static final int REGISTRATIONS_PER_HOUR_PER_IP = 20;
    /** client-info may fetch a client's metadata document: bound how often one address can ask. */
    private static final int CLIENT_INFO_PER_MINUTE_PER_IP = 30;

    private final OAuthService oAuthService;
    private final RequestRateLimiter rateLimiter;

    @Value("${oauth.issuer:http://localhost:8080}")
    private String issuer;

    /** Frontend origin hosting the consent page. Empty = derived from the issuer (legacy behaviour). */
    @Value("${oauth.frontend-url:}")
    private String frontendUrl;

    public OAuthController(OAuthService oAuthService, RequestRateLimiter rateLimiter) {
        this.oAuthService = oAuthService;
        this.rateLimiter = rateLimiter;
    }

    /**
     * OAuth 2.0 Protected Resource Metadata (RFC 9728 / MCP OAuth 2.1).
     * Tells MCP clients which authorization server protects this resource.
     * Must be public (no auth required).
     */
    @GetMapping({"/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/**"})
    public Map<String, Object> protectedResourceMetadata() {
        Map<String, Object> meta = new LinkedHashMap<>();
        meta.put("resource", issuer);
        meta.put("authorization_servers", List.of(issuer));
        meta.put("scopes_supported", List.of("mcp"));
        meta.put("bearer_methods_supported", List.of("header"));
        return meta;
    }

    @GetMapping("/.well-known/oauth-authorization-server")
    public Map<String, Object> metadata() {
        Map<String, Object> meta = new LinkedHashMap<>();
        meta.put("issuer", issuer);
        meta.put("authorization_endpoint", issuer + "/oauth/authorize");
        meta.put("token_endpoint", issuer + "/oauth/token");
        meta.put("registration_endpoint", issuer + "/oauth/register");
        meta.put("response_types_supported", List.of("code"));
        meta.put("grant_types_supported", List.of("authorization_code"));
        meta.put("code_challenge_methods_supported", List.of("S256"));
        // client_secret_post: clients registered at registration_endpoint (RFC 7591).
        // none: public clients whose client_id is a Client ID Metadata Document URL (MCP 2025-11-25).
        meta.put("token_endpoint_auth_methods_supported", List.of("client_secret_post", "none"));
        meta.put("client_id_metadata_document_supported", true);
        meta.put("scopes_supported", List.of("mcp"));
        return meta;
    }

    @PostMapping("/oauth/register")
    public ResponseEntity<Map<String, Object>> register(@RequestBody Map<String, Object> request,
                                                        HttpServletRequest httpRequest) {
        // Open endpoint (RFC 7591 dynamic registration): bound how fast one address can create clients.
        rateLimiter.check("oauth-register", clientIp(httpRequest), REGISTRATIONS_PER_HOUR_PER_IP, Duration.ofHours(1));
        Object redirectUrisObj = request.get("redirect_uris");
        if (!(redirectUrisObj instanceof List<?> rawList) || rawList.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "invalid_redirect_uri",
                    "error_description", "redirect_uris is required"));
        }
        List<String> redirectUris = rawList.stream().map(String::valueOf).toList();

        String clientName = request.get("client_name") instanceof String s && !s.isBlank() ? s : "MCP Client";

        OAuthService.ClientRegistrationResult result;
        try {
            result = oAuthService.registerClient(clientName, redirectUris);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", "invalid_redirect_uri",
                    "error_description", e.getMessage()));
        }

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("client_id", result.clientId());
        response.put("client_secret", result.clientSecret());
        response.put("client_id_issued_at", java.time.Instant.now().getEpochSecond());
        response.put("client_secret_expires_at", 0);
        response.put("client_name", result.clientName());
        response.put("redirect_uris", result.redirectUris());
        response.put("grant_types", List.of("authorization_code"));
        response.put("response_types", List.of("code"));
        response.put("token_endpoint_auth_method", "client_secret_post");
        if (request.get("scope") instanceof String scope && !scope.isBlank()) {
            response.put("scope", scope);
        } else {
            response.put("scope", "mcp");
        }
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    /**
     * Public lookup so the frontend consent page can show which application is requesting
     * access. Returns only the human-readable client name — no secrets.
     */
    @GetMapping("/oauth/client-info")
    public ResponseEntity<Map<String, Object>> clientInfo(@RequestParam("client_id") String clientId,
                                                          HttpServletRequest httpRequest) {
        rateLimiter.check("oauth-client-info", clientIp(httpRequest), CLIENT_INFO_PER_MINUTE_PER_IP, Duration.ofMinutes(1));
        return oAuthService.clientName(clientId)
                .map(name -> ResponseEntity.ok(Map.<String, Object>of("clientName", name)))
                .orElseGet(() -> ResponseEntity.status(HttpStatus.NOT_FOUND)
                        .body(Map.of("error", "unknown_client")));
    }

    /**
     * Entry point of the authorization-code flow (top-level browser navigation from the MCP
     * client). Always hands off to the frontend consent page, which handles the logged-in and
     * logged-out cases and then calls {@link #approveConsent} with the user's JWT in the
     * {@code Authorization} header. The JWT is never accepted as a query parameter, so it does not
     * end up in server/proxy logs or browser history.
     */
    @GetMapping("/oauth/authorize")
    public ResponseEntity<Void> authorize(
            @RequestParam("client_id") String clientId,
            @RequestParam("redirect_uri") String redirectUri,
            @RequestParam("response_type") String responseType,
            @RequestParam(value = "code_challenge", required = false) String codeChallenge,
            @RequestParam(value = "code_challenge_method", required = false) String codeChallengeMethod,
            @RequestParam(value = "state", required = false) String state) {

        if (!"code".equals(responseType)) {
            return ResponseEntity.badRequest().build();
        }

        String consentUrl = frontendBaseUrl() + "/oauth/authorize"
                + "?client_id=" + encode(clientId)
                + "&redirect_uri=" + encode(redirectUri)
                + "&response_type=code"
                + (codeChallenge != null ? "&code_challenge=" + encode(codeChallenge) : "")
                + (codeChallengeMethod != null ? "&code_challenge_method=" + encode(codeChallengeMethod) : "")
                + (state != null ? "&state=" + encode(state) : "");

        return ResponseEntity.status(HttpStatus.FOUND)
                .header("Location", consentUrl)
                .build();
    }

    /**
     * Consent approval from the frontend. Authenticated by the regular JWT filter (Bearer header).
     * Issues an authorization code and returns the client redirect URL for the browser to follow.
     */
    @PostMapping("/oauth/authorize/consent")
    public ResponseEntity<ConsentResponse> approveConsent(@Valid @RequestBody ConsentRequest request) {
        if (!"code".equals(request.responseType())) {
            throw new IllegalArgumentException("Unsupported response_type");
        }
        String userId = SecurityUtils.getCurrentUserId();
        String code = oAuthService.authorize(request.clientId(), request.redirectUri(),
                request.codeChallenge(), request.codeChallengeMethod(), userId);

        String redirectUrl = request.redirectUri()
                + (request.redirectUri().contains("?") ? "&" : "?")
                + "code=" + encode(code)
                + (request.state() != null ? "&state=" + encode(request.state()) : "");
        return ResponseEntity.ok(new ConsentResponse(redirectUrl));
    }

    /** Consent approval payload; field names mirror the OAuth query parameters. */
    public record ConsentRequest(
            @NotBlank @JsonProperty("client_id") String clientId,
            @NotBlank @JsonProperty("redirect_uri") String redirectUri,
            @NotBlank @JsonProperty("response_type") String responseType,
            @JsonProperty("code_challenge") String codeChallenge,
            @JsonProperty("code_challenge_method") String codeChallengeMethod,
            String state) {}

    public record ConsentResponse(String redirectUrl) {}

    @PostMapping("/oauth/token")
    public ResponseEntity<Map<String, Object>> token(
            @RequestParam("grant_type") String grantType,
            @RequestParam("code") String code,
            @RequestParam("redirect_uri") String redirectUri,
            @RequestParam("client_id") String clientId,
            @RequestParam(value = "client_secret", required = false) String clientSecret,
            @RequestParam(value = "code_verifier", required = false) String codeVerifier) {

        if (!"authorization_code".equals(grantType)) {
            return ResponseEntity.badRequest().body(Map.of("error", "unsupported_grant_type"));
        }

        try {
            var result = oAuthService.exchangeCode(code, redirectUri, clientId, clientSecret, codeVerifier);

            Map<String, Object> response = new LinkedHashMap<>();
            response.put("access_token", result.accessToken());
            response.put("token_type", result.tokenType());
            response.put("expires_in", result.expiresIn());
            return ResponseEntity.ok(response);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", "invalid_grant", "error_description", e.getMessage()));
        }
    }

    private String frontendBaseUrl() {
        if (frontendUrl != null && !frontendUrl.isBlank()) {
            return frontendUrl.endsWith("/") ? frontendUrl.substring(0, frontendUrl.length() - 1) : frontendUrl;
        }
        return issuer.replace("api.", "").replace(":8080", ":4200");
    }

    /**
     * Client address for rate limiting. Behind Cloud Run's front end the address it observed is the
     * last X-Forwarded-For entry (earlier entries are client-supplied and spoofable).
     */
    private static String clientIp(HttpServletRequest request) {
        String xff = request.getHeader("X-Forwarded-For");
        if (xff != null && !xff.isBlank()) {
            String[] parts = xff.split(",");
            return parts[parts.length - 1].trim();
        }
        return request.getRemoteAddr();
    }

    private static String encode(String value) {
        return java.net.URLEncoder.encode(value, StandardCharsets.UTF_8);
    }
}
