package com.koval.trainingplannerbackend.integration.oauth;

import com.koval.trainingplannerbackend.auth.ConnectedAccount;
import com.koval.trainingplannerbackend.auth.IntegrationProvider;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Consumer;
import java.util.function.Function;

/**
 * The "return a usable access token, refreshing it when it is about to expire" logic shared by
 * the connected apps' OAuth services (Polar, Suunto, Garmin, COROS, Wahoo, Nolio).
 *
 * <p>Refreshes are serialized per (provider, user) and the user is re-read before refreshing:
 * most providers rotate the refresh token on every refresh, so two parallel refreshes (webhook
 * import + manual sync) would make one of them use an already-consumed token. After a refresh the
 * new tokens are saved and copied onto the caller's {@link User} instance.
 *
 * <p>The tokens are the provider's {@link ConnectedAccount} on the user.
 */
@Component
public class OAuthTokenRefresher {

    private static final Logger log = LoggerFactory.getLogger(OAuthTokenRefresher.class);

    private final UserRepository userRepository;
    private final Map<String, Object> refreshLocks = new ConcurrentHashMap<>();

    public OAuthTokenRefresher(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    /**
     * Returns {@code user}'s access token for {@code provider}, refreshing it first when it
     * expires within {@code buffer} (or its expiry is unknown).
     *
     * @param refresher        calls the provider's token endpoint with the stored refresh token and
     *                         writes the new tokens onto the given user (not saved)
     * @param noRefreshToken   what to do when a refresh is due but no refresh token is stored:
     *                         return a token to use anyway, or throw
     */
    public String ensureValidToken(User user, IntegrationProvider provider, Duration buffer,
                                   Consumer<User> refresher, Function<User, String> noRefreshToken) {
        if (isFresh(user, provider, buffer)) return accessToken(user, provider);
        if (isBlank(refreshToken(user, provider))) return noRefreshToken.apply(user);

        String lockKey = provider + ":" + user.getId();
        synchronized (refreshLocks.computeIfAbsent(lockKey, k -> new Object())) {
            // Another thread may have rotated the tokens while we waited: the refresh token we
            // hold may already be consumed, so reload before refreshing.
            User current = user.getId() == null ? user : userRepository.findById(user.getId()).orElse(user);
            if (isFresh(current, provider, buffer)) {
                if (current != user) copyTokens(current, user, provider);
                return accessToken(current, provider);
            }
            if (isBlank(refreshToken(current, provider))) return noRefreshToken.apply(current);

            log.info("Refreshing {} token for user {}", provider, user.getId());
            refresher.accept(current);
            userRepository.save(current);
            if (current != user) copyTokens(current, user, provider);
            return accessToken(current, provider);
        }
    }

    static boolean isFresh(User user, IntegrationProvider provider, Duration buffer) {
        ConnectedAccount account = user.connectedAccount(provider);
        Long expiresAt = account == null ? null : account.getExpiresAt();
        return accessToken(user, provider) != null
                && expiresAt != null
                && expiresAt > Instant.now().plus(buffer).getEpochSecond();
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }

    private static String accessToken(User user, IntegrationProvider provider) {
        ConnectedAccount account = user.connectedAccount(provider);
        return account == null ? null : account.getAccessToken();
    }

    private static String refreshToken(User user, IntegrationProvider provider) {
        ConnectedAccount account = user.connectedAccount(provider);
        return account == null ? null : account.getRefreshToken();
    }

    /** Copies {@code provider}'s tokens (as stored) from {@code from} onto {@code to}. */
    private static void copyTokens(User from, User to, IntegrationProvider provider) {
        ConnectedAccount stored = from.connectedAccount(provider);
        ConnectedAccount source = stored != null ? stored : new ConnectedAccount();
        to.updateConnectedAccount(provider, account -> {
            account.copyTokensFrom(source);
            if (source.getExternalId() != null) account.setExternalId(source.getExternalId());
        });
    }
}
