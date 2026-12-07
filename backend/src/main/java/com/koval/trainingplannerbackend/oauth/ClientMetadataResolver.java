package com.koval.trainingplannerbackend.oauth;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.URISyntaxException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

/**
 * OAuth Client ID Metadata Documents (draft-ietf-oauth-client-id-metadata-document, the MCP
 * 2025-11-25 default for client registration): a client whose {@code client_id} is an https URL
 * publishes its metadata there, so it needs no prior registration. This resolves and validates
 * that document; it is cached for {@link #CACHE_TTL} so a login does not fetch it three times.
 *
 * <p>Only public clients are accepted ({@code token_endpoint_auth_method} absent or
 * {@code none}): PKCE protects their codes. Every redirect URI must also pass
 * {@link RedirectUriPolicy}.</p>
 */
@Component
public class ClientMetadataResolver {

    static final Duration CACHE_TTL = Duration.ofMinutes(10);
    private static final Set<String> SECRET_FIELDS = Set.of("client_secret", "client_secret_expires_at");
    private static final ObjectMapper JSON = new ObjectMapper();

    private final ClientMetadataDocumentFetcher fetcher;
    private final Cache<String, ClientMetadata> cache = Caffeine.newBuilder()
            .maximumSize(500).expireAfterWrite(CACHE_TTL).build();

    public ClientMetadataResolver(ClientMetadataDocumentFetcher fetcher) {
        this.fetcher = fetcher;
    }

    /** What the authorization server needs from a client's metadata document. */
    public record ClientMetadata(String clientId, String clientName, List<String> redirectUris) {}

    /** Whether this client_id names a metadata document rather than a registered client. */
    public static boolean isMetadataDocumentUrl(String clientId) {
        return clientId != null && clientId.startsWith("https://");
    }

    /** Fetches and validates the document; throws {@link IllegalArgumentException} if unusable. */
    public ClientMetadata resolve(String clientId) {
        ClientMetadata cached = cache.getIfPresent(clientId);
        if (cached != null) return cached;
        ClientMetadata metadata = parse(clientId, fetcher.fetch(validUrl(clientId)));
        cache.put(clientId, metadata);
        return metadata;
    }

    /** URL rules of the draft: https, a path, no fragment, no credentials, no dot segments. */
    static URI validUrl(String clientId) {
        if (clientId.length() > RedirectUriPolicy.MAX_LENGTH) throw invalid("client_id URL is too long");
        URI uri;
        try {
            uri = new URI(clientId);
        } catch (URISyntaxException e) {
            throw invalid("client_id is not a valid URL");
        }
        String path = uri.getRawPath();
        if (!"https".equals(uri.getScheme()) || uri.getHost() == null || uri.getRawUserInfo() != null
                || uri.getRawFragment() != null || path == null || path.isEmpty() || "/".equals(path)) {
            throw invalid("client_id must be an https URL with a path, without fragment or credentials");
        }
        for (String segment : path.split("/")) {
            if (".".equals(segment) || "..".equals(segment)) throw invalid("client_id must not contain dot segments");
        }
        return uri;
    }

    static ClientMetadata parse(String clientId, String body) {
        JsonNode doc;
        try {
            doc = JSON.readTree(body);
        } catch (Exception e) {
            throw invalid("client metadata document is not valid JSON");
        }
        if (doc == null || !doc.isObject()) throw invalid("client metadata document is not a JSON object");
        if (!clientId.equals(doc.path("client_id").asText(null))) {
            throw invalid("client metadata document client_id does not match its URL");
        }
        for (String field : SECRET_FIELDS) {
            if (doc.has(field)) throw invalid("client metadata document must not contain " + field);
        }
        String authMethod = doc.path("token_endpoint_auth_method").asText("none");
        if (!"none".equals(authMethod)) {
            throw invalid("only public clients (token_endpoint_auth_method none) are supported");
        }
        JsonNode urisNode = doc.path("redirect_uris");
        if (!urisNode.isArray() || urisNode.isEmpty() || urisNode.size() > OAuthService.MAX_REDIRECT_URIS) {
            throw invalid("client metadata document needs 1 to " + OAuthService.MAX_REDIRECT_URIS + " redirect_uris");
        }
        List<String> redirectUris = new ArrayList<>();
        for (JsonNode uri : urisNode) {
            if (!uri.isTextual() || !RedirectUriPolicy.isAllowed(uri.asText())) {
                throw invalid("client metadata document has a redirect_uri that is not allowed");
            }
            redirectUris.add(uri.asText());
        }
        String name = doc.path("client_name").asText("").strip();
        if (name.isEmpty()) name = URI.create(clientId).getHost();
        if (name.length() > OAuthService.MAX_CLIENT_NAME_LENGTH) name = name.substring(0, OAuthService.MAX_CLIENT_NAME_LENGTH);
        return new ClientMetadata(clientId, name, List.copyOf(redirectUris));
    }

    private static IllegalArgumentException invalid(String message) {
        return new IllegalArgumentException(message);
    }
}
