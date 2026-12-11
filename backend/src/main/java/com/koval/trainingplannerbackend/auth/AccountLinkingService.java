package com.koval.trainingplannerbackend.auth;

import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.function.Consumer;

@Service
public class AccountLinkingService {

    private final UserRepository userRepository;
    private final UserService userService;
    private final AliasGenerator aliasGenerator;

    public AccountLinkingService(UserRepository userRepository,
                                 UserService userService,
                                 AliasGenerator aliasGenerator) {
        this.userRepository = userRepository;
        this.userService = userService;
        this.aliasGenerator = aliasGenerator;
    }

    private void assignAliasIfMissing(User user) {
        if (user.getAlias() == null || user.getAlias().isBlank()) {
            user.setAlias(aliasGenerator.generate());
        }
    }

    public User findOrCreateFromStrava(String stravaId, String displayName, String profilePicture,
            String accessToken, String refreshToken, Long expiresAt, String email) {
        Optional<User> existing = userRepository.findByStravaId(stravaId);

        if (existing.isPresent()) {
            User user = existing.get();
            user.setStravaAccessToken(accessToken);
            user.setStravaRefreshToken(refreshToken);
            user.setStravaTokenExpiresAt(expiresAt);
            user.setLastLogin(LocalDateTime.now());
            assignAliasIfMissing(user);
            return userRepository.save(user);
        }

        // No email reconciliation for Strava: the email Strava reports is not a verified identity
        // claim, so matching on it would let anyone who controls a Strava profile with the victim's
        // address sign in to the victim's account. Existing users link Strava from their settings.
        User newUser = new User();
        newUser.setStravaId(stravaId);
        newUser.setEmailVerified(false);
        newUser.setAuthProvider(AuthProvider.STRAVA);
        newUser.setDisplayName(displayName);
        newUser.setProfilePicture(profilePicture);
        newUser.setEmail(email);
        newUser.setStravaAccessToken(accessToken);
        newUser.setStravaRefreshToken(refreshToken);
        newUser.setStravaTokenExpiresAt(expiresAt);
        newUser.setStravaLinkedAt(LocalDateTime.now());
        newUser.setRole(UserRole.ATHLETE);
        newUser.setLastLogin(LocalDateTime.now());
        newUser.setNeedsOnboarding(true);
        assignAliasIfMissing(newUser);

        return userRepository.save(newUser);
    }

    public User findOrCreateFromGoogle(String googleId, String displayName, String email, String profilePicture) {
        return findOrCreateFromGoogle(googleId, displayName, email, profilePicture, false);
    }

    public User findOrCreateFromGoogle(String googleId, String displayName, String email, String profilePicture,
            boolean emailVerified) {
        Optional<User> existing = userRepository.findByGoogleId(googleId);

        if (existing.isPresent()) {
            User user = existing.get();
            user.setDisplayName(displayName);
            user.setEmail(email);
            user.setEmailVerified(emailVerified);
            user.setProfilePicture(profilePicture);
            user.setLastLogin(LocalDateTime.now());
            assignAliasIfMissing(user);
            return userRepository.save(user);
        }

        // Reconcile by email only when both sides are provider-verified: Google must vouch for the
        // address, and the existing account's address must itself have been verified (not typed in a
        // profile form or reported unverified by another provider). Otherwise an attacker could plant
        // the victim's address on an account and capture the victim's Google sign-in, or vice versa.
        if (emailVerified && email != null && !email.isBlank()) {
            Optional<User> byEmail = userRepository.findByEmail(email)
                    .filter(u -> Boolean.TRUE.equals(u.getEmailVerified()));
            if (byEmail.isPresent()) {
                User user = byEmail.get();
                user.setGoogleId(googleId);
                user.setDisplayName(displayName);
                user.setProfilePicture(profilePicture);
                user.setLastLogin(LocalDateTime.now());
                assignAliasIfMissing(user);
                return userRepository.save(user);
            }
        }

        User newUser = new User();
        newUser.setGoogleId(googleId);
        newUser.setAuthProvider(AuthProvider.GOOGLE);
        newUser.setDisplayName(displayName);
        newUser.setEmail(email);
        newUser.setEmailVerified(emailVerified);
        newUser.setProfilePicture(profilePicture);
        newUser.setRole(UserRole.ATHLETE);
        newUser.setLastLogin(LocalDateTime.now());
        newUser.setNeedsOnboarding(true);
        assignAliasIfMissing(newUser);

        return userRepository.save(newUser);
    }

    /**
     * Sign-in with Nolio: finds the account linked to {@code nolioUserId} or creates one.
     * {@code applyTokens} stores the provider tokens on the user before the single save.
     * Never reconciles by email (Nolio does not report a verified one).
     */
    public User findOrCreateFromNolio(String nolioUserId, String displayName, Consumer<User> applyTokens) {
        Optional<User> existing = userRepository.findByNolioUserId(nolioUserId);

        if (existing.isPresent()) {
            User user = existing.get();
            applyTokens.accept(user);
            user.setLastLogin(LocalDateTime.now());
            assignAliasIfMissing(user);
            return userRepository.save(user);
        }

        User newUser = new User();
        newUser.setNolioUserId(nolioUserId);
        newUser.setAuthProvider(AuthProvider.NOLIO);
        newUser.setDisplayName(displayName != null && !displayName.isBlank() ? displayName : "Nolio athlete");
        applyTokens.accept(newUser);
        newUser.setRole(UserRole.ATHLETE);
        newUser.setLastLogin(LocalDateTime.now());
        newUser.setNeedsOnboarding(true);
        assignAliasIfMissing(newUser);

        return userRepository.save(newUser);
    }

    public User findOrCreateFromPolar(String polarUserId, String displayName,
                                      String accessToken, String refreshToken, Long expiresAt) {
        Optional<User> existing = userRepository.findByPolarUserId(polarUserId);

        if (existing.isPresent()) {
            User user = existing.get();
            user.setPolarAccessToken(accessToken);
            if (refreshToken != null) user.setPolarRefreshToken(refreshToken);
            if (expiresAt != null) user.setPolarTokenExpiresAt(expiresAt);
            user.setLastLogin(LocalDateTime.now());
            assignAliasIfMissing(user);
            return userRepository.save(user);
        }

        User newUser = new User();
        newUser.setPolarUserId(polarUserId);
        newUser.setAuthProvider(AuthProvider.POLAR);
        newUser.setDisplayName(displayName != null && !displayName.isBlank() ? displayName : "Polar athlete");
        newUser.setPolarAccessToken(accessToken);
        newUser.setPolarRefreshToken(refreshToken);
        newUser.setPolarTokenExpiresAt(expiresAt);
        newUser.setRole(UserRole.ATHLETE);
        newUser.setLastLogin(LocalDateTime.now());
        newUser.setNeedsOnboarding(true);
        assignAliasIfMissing(newUser);

        return userRepository.save(newUser);
    }

    /**
     * Sign-in with Garmin (OAuth 2.0): finds the account linked to {@code garminUserId} or creates
     * one. Garmin shares no profile or email, so it never reconciles with another account.
     */
    public User findOrCreateFromGarmin(String garminUserId, String accessToken,
                                       String refreshToken, Long expiresAt) {
        Optional<User> existing = userRepository.findByGarminUserId(garminUserId);
        User user = existing.orElseGet(() -> {
            User newUser = new User();
            newUser.setGarminUserId(garminUserId);
            newUser.setAuthProvider(AuthProvider.GARMIN);
            newUser.setDisplayName("Garmin athlete");
            newUser.setRole(UserRole.ATHLETE);
            newUser.setNeedsOnboarding(true);
            return newUser;
        });
        user.setGarminAccessToken(accessToken);
        user.setGarminAccessTokenSecret(null);
        if (refreshToken != null) user.setGarminRefreshToken(refreshToken);
        if (expiresAt != null) user.setGarminTokenExpiresAt(expiresAt);
        user.setLastLogin(LocalDateTime.now());
        assignAliasIfMissing(user);
        return userRepository.save(user);
    }

    public User findOrCreateFromSuunto(String suuntoUserId, String displayName,
                                       String accessToken, String refreshToken, Long expiresAt) {
        Optional<User> existing = userRepository.findBySuuntoUserId(suuntoUserId);

        if (existing.isPresent()) {
            User user = existing.get();
            user.setSuuntoAccessToken(accessToken);
            if (refreshToken != null) user.setSuuntoRefreshToken(refreshToken);
            if (expiresAt != null) user.setSuuntoTokenExpiresAt(expiresAt);
            user.setLastLogin(LocalDateTime.now());
            assignAliasIfMissing(user);
            return userRepository.save(user);
        }

        User newUser = new User();
        newUser.setSuuntoUserId(suuntoUserId);
        newUser.setAuthProvider(AuthProvider.SUUNTO);
        newUser.setDisplayName(displayName != null && !displayName.isBlank() ? displayName : "Suunto athlete");
        newUser.setSuuntoAccessToken(accessToken);
        newUser.setSuuntoRefreshToken(refreshToken);
        newUser.setSuuntoTokenExpiresAt(expiresAt);
        newUser.setRole(UserRole.ATHLETE);
        newUser.setLastLogin(LocalDateTime.now());
        newUser.setNeedsOnboarding(true);
        assignAliasIfMissing(newUser);

        return userRepository.save(newUser);
    }

    // ── Linking ──────────────────────────────────────────────────────────

    public User linkStrava(String userId, String stravaId, String accessToken,
                           String refreshToken, Long expiresAt) {
        return link(userId, IntegrationProvider.STRAVA, "Strava", stravaId, account -> {
            account.setAccessToken(accessToken);
            account.setRefreshToken(refreshToken);
            account.setExpiresAt(expiresAt);
        });
    }

    public User linkGoogle(String userId, String googleId, String email) {
        return linkGoogle(userId, googleId, email, false);
    }

    public User linkGoogle(String userId, String googleId, String email, boolean emailVerified) {
        userRepository.findByGoogleId(googleId).ifPresent(other -> {
            if (!other.getId().equals(userId)) {
                throw new IllegalStateException("This Google account is already linked to another user");
            }
        });
        User user = userService.getUserById(userId);
        user.setGoogleId(googleId);
        user.setEmail(email);
        user.setEmailVerified(emailVerified);
        return userRepository.save(user);
    }

    /** Links Garmin (OAuth 2.0). Clears any OAuth 1.0a token secret left by the retired flow. */
    public User linkGarmin(String userId, String garminUserId, String accessToken,
                           String refreshToken, Long expiresAt) {
        return link(userId, IntegrationProvider.GARMIN, "Garmin", garminUserId, account -> {
            account.setAccessToken(accessToken);
            account.setTokenSecret(null);
            account.setRefreshToken(refreshToken);
            account.setExpiresAt(expiresAt);
        });
    }

    public User linkCoros(String userId, String corosOpenId, String accessToken,
                          String refreshToken, Long expiresAt) {
        return link(userId, IntegrationProvider.COROS, "COROS", corosOpenId, account -> {
            account.setAccessToken(accessToken);
            account.setRefreshToken(refreshToken);
            account.setExpiresAt(expiresAt);
        });
    }

    public User linkWahoo(String userId, String wahooUserId, String accessToken,
                          String refreshToken, Long expiresAt) {
        return link(userId, IntegrationProvider.WAHOO, "Wahoo", wahooUserId, account -> {
            account.setAccessToken(accessToken);
            account.setRefreshToken(refreshToken);
            account.setExpiresAt(expiresAt);
        });
    }

    public User linkPolar(String userId, String polarUserId, String accessToken,
                          String refreshToken, Long expiresAt) {
        return link(userId, IntegrationProvider.POLAR, "Polar", polarUserId, account -> {
            account.setAccessToken(accessToken);
            account.setRefreshToken(refreshToken);
            account.setExpiresAt(expiresAt);
        });
    }

    public User linkSuunto(String userId, String suuntoUserId, String accessToken,
                           String refreshToken, Long expiresAt) {
        return link(userId, IntegrationProvider.SUUNTO, "Suunto", suuntoUserId, account -> {
            account.setAccessToken(accessToken);
            account.setRefreshToken(refreshToken);
            account.setExpiresAt(expiresAt);
        });
    }

    public User linkZwift(String userId, String zwiftUserId, String accessToken, String refreshToken) {
        return link(userId, IntegrationProvider.ZWIFT, "Zwift", zwiftUserId, account -> {
            account.setAccessToken(accessToken);
            account.setRefreshToken(refreshToken);
        });
    }

    /**
     * Attaches {@code provider}'s account {@code externalId} to {@code userId}, refusing an id
     * already linked to another user. {@code tokens} writes the provider's tokens.
     */
    private User link(String userId, IntegrationProvider provider, String label, String externalId,
                      Consumer<ConnectedAccount> tokens) {
        findByExternalId(provider, externalId).ifPresent(other -> {
            if (!other.getId().equals(userId)) {
                throw new IllegalStateException("This " + label + " account is already linked to another user");
            }
        });
        User user = userService.getUserById(userId);
        user.updateConnectedAccount(provider, account -> {
            account.setExternalId(externalId);
            account.setConnectedAt(LocalDateTime.now());
            tokens.accept(account);
        });
        return userRepository.save(user);
    }

    private Optional<User> findByExternalId(IntegrationProvider provider, String externalId) {
        return switch (provider) {
            case STRAVA -> userRepository.findByStravaId(externalId);
            case GARMIN -> userRepository.findByGarminUserId(externalId);
            case POLAR -> userRepository.findByPolarUserId(externalId);
            case SUUNTO -> userRepository.findBySuuntoUserId(externalId);
            case COROS -> userRepository.findByCorosOpenId(externalId);
            case WAHOO -> userRepository.findByWahooUserId(externalId);
            case ZWIFT -> userRepository.findByZwiftUserId(externalId);
            case NOLIO -> userRepository.findByNolioUserId(externalId);
        };
    }

    // ── Unlinking ────────────────────────────────────────────────────────
    // Provider-side revocation (Garmin deregistration, COROS/Nolio deauthorize) lives in the
    // provider's connection service; these only forget the connection locally.

    /** Forgets {@code provider}'s connection (tokens, id, sync state, switches) and saves. */
    public User unlink(String userId, IntegrationProvider provider) {
        User user = userService.getUserById(userId);
        AuthProvider signIn = signInMethod(provider);
        if (signIn != null) requireAnotherSignInMethod(user, signIn);
        user.disconnect(provider);
        if (signIn != null) switchAuthProviderIfRemoved(user, signIn);
        return userRepository.save(user);
    }

    /**
     * Refuses to remove {@code provider} when it is the account's only sign-in method (Strava,
     * Google or Garmin), which would lock the athlete out. Other providers always pass.
     *
     * @throws IllegalStateException when {@code provider} is the last sign-in method
     */
    public void requireAnotherSignInMethod(User user, IntegrationProvider provider) {
        AuthProvider signIn = signInMethod(provider);
        if (signIn != null) requireAnotherSignInMethod(user, signIn);
    }

    private static void requireAnotherSignInMethod(User user, AuthProvider removed) {
        boolean another = linkedSignInMethods(user).stream().anyMatch(m -> m != removed);
        if (!another) {
            throw new IllegalStateException("Cannot unlink " + label(removed) + " — it's your only login method");
        }
    }

    private static void switchAuthProviderIfRemoved(User user, AuthProvider removed) {
        if (user.getAuthProvider() == removed) {
            linkedSignInMethods(user).stream().findFirst().ifPresent(user::setAuthProvider);
        }
    }

    private static List<AuthProvider> linkedSignInMethods(User user) {
        List<AuthProvider> methods = new ArrayList<>(3);
        if (user.getStravaId() != null) methods.add(AuthProvider.STRAVA);
        if (user.getGoogleId() != null) methods.add(AuthProvider.GOOGLE);
        if (user.getGarminUserId() != null) methods.add(AuthProvider.GARMIN);
        return methods;
    }

    private static AuthProvider signInMethod(IntegrationProvider provider) {
        return switch (provider) {
            case STRAVA -> AuthProvider.STRAVA;
            case GARMIN -> AuthProvider.GARMIN;
            default -> null;
        };
    }

    private static String label(AuthProvider method) {
        return switch (method) {
            case STRAVA -> "Strava";
            case GOOGLE -> "Google";
            case GARMIN -> "Garmin";
            default -> method.name();
        };
    }

    public User unlinkGarmin(String userId) {
        return unlink(userId, IntegrationProvider.GARMIN);
    }

    /** Clears every Garmin field on {@code user} (not saved). Used by Garmin deregistrations. */
    public static User clearGarmin(User user) {
        user.disconnect(IntegrationProvider.GARMIN);
        return user;
    }

    public User unlinkCoros(String userId) {
        return unlink(userId, IntegrationProvider.COROS);
    }

    public User unlinkWahoo(String userId) {
        return unlink(userId, IntegrationProvider.WAHOO);
    }

    public User unlinkPolar(String userId) {
        return unlink(userId, IntegrationProvider.POLAR);
    }

    public User unlinkSuunto(String userId) {
        return unlink(userId, IntegrationProvider.SUUNTO);
    }

    public User unlinkZwift(String userId) {
        return unlink(userId, IntegrationProvider.ZWIFT);
    }

    public User unlinkStrava(String userId) {
        return unlink(userId, IntegrationProvider.STRAVA);
    }

    public User unlinkGoogle(String userId) {
        User user = userService.getUserById(userId);
        requireAnotherSignInMethod(user, AuthProvider.GOOGLE);
        user.setGoogleId(null);
        switchAuthProviderIfRemoved(user, AuthProvider.GOOGLE);
        return userRepository.save(user);
    }
}
