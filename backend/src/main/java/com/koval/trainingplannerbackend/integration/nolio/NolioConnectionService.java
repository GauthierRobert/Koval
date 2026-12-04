package com.koval.trainingplannerbackend.integration.nolio;

import com.fasterxml.jackson.databind.JsonNode;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.integration.nolio.app.NolioAppCredentials;
import com.koval.trainingplannerbackend.integration.nolio.app.NolioCredentialsResolver;
import com.koval.trainingplannerbackend.integration.nolio.write.NolioApiClient;
import com.koval.trainingplannerbackend.integration.nolio.write.NolioOAuthService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * Links and unlinks a Koval account to Nolio (API v2 partner app). Connecting stores the
 * tokens and the {@code usr_...} id that webhooks are matched on, then converts the
 * v1 ids stored by an earlier v1 connection. Disconnecting revokes the grant on Nolio's
 * side unless Nolio itself ended the access.
 */
@Service
public class NolioConnectionService {

    private static final Logger log = LoggerFactory.getLogger(NolioConnectionService.class);
    private static final String WRITE_SCOPE = "planned:write";

    private final NolioOAuthService oauthService;
    private final NolioCredentialsResolver credentialsResolver;
    private final NolioApiClient apiClient;
    private final NolioLegacyIdMigrationService legacyIdMigration;
    private final UserService userService;
    private final UserRepository userRepository;

    public NolioConnectionService(NolioOAuthService oauthService,
                                  NolioCredentialsResolver credentialsResolver,
                                  NolioApiClient apiClient,
                                  NolioLegacyIdMigrationService legacyIdMigration,
                                  UserService userService,
                                  UserRepository userRepository) {
        this.oauthService = oauthService;
        this.credentialsResolver = credentialsResolver;
        this.apiClient = apiClient;
        this.legacyIdMigration = legacyIdMigration;
        this.userService = userService;
        this.userRepository = userRepository;
    }

    /** Authorization URL for linking {@code userId}, on their own app if they have one. */
    public String authorizationUrl(String userId, String state) {
        return oauthService.getAuthorizationUrl(state, credentialsFor(userId));
    }

    /** Completes the OAuth flow for {@code userId}, on the same app {@link #authorizationUrl} used. */
    public Connection connect(String userId, String code) {
        User user = userService.getUserById(userId);
        NolioOAuthService.NolioTokenResponse tokens = oauthService.exchangeCodeForToken(code, credentialsFor(userId));

        JsonNode me = apiClient.me(tokens.accessToken());
        String nolioUserId = me == null ? null : me.path("id").asText(null);
        if (nolioUserId == null) {
            throw new NolioApiClient.NolioApiException("Nolio me/ response carried no id", 502, null);
        }
        userRepository.findByNolioUserId(nolioUserId)
                .filter(other -> !other.getId().equals(userId))
                .ifPresent(other -> {
                    throw new ValidationException("This Nolio account is already linked to another Koval account.",
                            "NOLIO_ACCOUNT_ALREADY_LINKED");
                });

        String previousNolioUserId = user.getNolioUserId();
        oauthService.applyTokens(user, tokens);
        user.setNolioUserId(nolioUserId);
        userRepository.save(user);

        boolean canPush = tokens.grants(WRITE_SCOPE);
        if (!canPush) {
            log.warn("User {} connected Nolio without the {} scope: workout push will fail", userId, WRITE_SCOPE);
        }
        if (previousNolioUserId == null || !previousNolioUserId.startsWith("usr_")) {
            legacyIdMigration.migrateAsync(user.getId());
        }
        return new Connection(nolioUserId, canPush);
    }

    /** User-initiated disconnect: revokes the grant on Nolio, then clears it locally. */
    public User disconnect(String userId) {
        User user = userService.getUserById(userId);
        if (NolioOAuthService.isConnected(user)) {
            oauthService.deauthorize(user.getNolioAccessToken());
        }
        clear(user);
        return userRepository.save(user);
    }

    /**
     * {@code access.ended} webhook: Nolio already ended the access, only forget it here.
     * {@code ownerUserId} limits it to one Koval user (events from a personal app); null allows any.
     */
    public void onAccessEnded(String nolioUserId, String ownerUserId) {
        userRepository.findByNolioUserId(nolioUserId)
                .filter(user -> ownerUserId == null || ownerUserId.equals(user.getId()))
                .ifPresent(user -> {
                    clear(user);
                    userRepository.save(user);
                    log.info("Nolio access ended for user {}: connection cleared", user.getId());
                });
    }

    private NolioAppCredentials credentialsFor(String userId) {
        return credentialsResolver.forUser(userId).orElseThrow(() -> new ValidationException(
                "Nolio is not available: add your own Nolio API app in Connected apps.", "NOLIO_NOT_CONFIGURED"));
    }

    private static void clear(User user) {
        user.setNolioUserId(null);
        user.setNolioAccessToken(null);
        user.setNolioRefreshToken(null);
        user.setNolioTokenExpiresAt(null);
        user.setNolioApiVersion(null);
        user.setNolioLastSyncAt(null);
        user.setNolioAutoSyncWorkouts(false);
    }

    /** Result of a connect: the Nolio user id, and whether the granted scopes allow pushing workouts. */
    public record Connection(String nolioUserId, boolean canPushWorkouts) {}
}
