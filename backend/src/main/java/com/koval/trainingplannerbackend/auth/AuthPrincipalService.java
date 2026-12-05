package com.koval.trainingplannerbackend.auth;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.koval.trainingplannerbackend.oauth.OAuthClientRepository;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.Optional;

/**
 * Resolves the live authorization state behind a JWT: the user's current role and token version,
 * and whether an MCP token's OAuth client still exists. Results are cached briefly so the auth
 * filter costs at most one Mongo read per user (and per client) every {@link #TTL}; call
 * {@link #evictUser} after changing a user's role or token version to apply it immediately on this
 * instance (other instances pick it up within the TTL).
 */
@Service
public class AuthPrincipalService {

    static final Duration TTL = Duration.ofSeconds(30);

    /** What the filter needs to know about a user to authenticate a request. */
    public record Principal(UserRole role, int tokenVersion) {}

    private final UserRepository userRepository;
    private final OAuthClientRepository clientRepository;

    private final Cache<String, Optional<Principal>> users = Caffeine.newBuilder()
            .maximumSize(20_000).expireAfterWrite(TTL).build();
    private final Cache<String, Boolean> clients = Caffeine.newBuilder()
            .maximumSize(5_000).expireAfterWrite(TTL).build();

    public AuthPrincipalService(UserRepository userRepository, OAuthClientRepository clientRepository) {
        this.userRepository = userRepository;
        this.clientRepository = clientRepository;
    }

    public Optional<Principal> findPrincipal(String userId) {
        if (userId == null) return Optional.empty();
        return users.get(userId, id -> userRepository.findAuthFieldsById(id)
                .map(u -> new Principal(u.getRole() != null ? u.getRole() : UserRole.ATHLETE, u.getTokenVersion())));
    }

    public boolean clientExists(String clientId) {
        if (clientId == null) return false;
        return clients.get(clientId, id -> clientRepository.findByClientId(id).isPresent());
    }

    public void evictUser(String userId) {
        if (userId != null) users.invalidate(userId);
    }

    public void evictClient(String clientId) {
        if (clientId != null) clients.invalidate(clientId);
    }
}
