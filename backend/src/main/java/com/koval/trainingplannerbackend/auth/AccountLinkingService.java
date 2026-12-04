package com.koval.trainingplannerbackend.auth;

import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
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

    // ── Linking ──────────────────────────────────────────────────────────

    public User linkStrava(String userId, String stravaId, String accessToken,
                           String refreshToken, Long expiresAt) {
        // Ensure stravaId is not already used by another user
        userRepository.findByStravaId(stravaId).ifPresent(other -> {
            if (!other.getId().equals(userId)) {
                throw new IllegalStateException("This Strava account is already linked to another user");
            }
        });
        User user = userService.getUserById(userId);
        user.setStravaId(stravaId);
        user.setStravaAccessToken(accessToken);
        user.setStravaRefreshToken(refreshToken);
        user.setStravaTokenExpiresAt(expiresAt);
        user.setStravaLinkedAt(LocalDateTime.now());
        return userRepository.save(user);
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
        userRepository.findByGarminUserId(garminUserId).ifPresent(other -> {
            if (!other.getId().equals(userId)) {
                throw new IllegalStateException("This Garmin account is already linked to another user");
            }
        });
        User user = userService.getUserById(userId);
        user.setGarminUserId(garminUserId);
        user.setGarminAccessToken(accessToken);
        user.setGarminAccessTokenSecret(null);
        user.setGarminRefreshToken(refreshToken);
        user.setGarminTokenExpiresAt(expiresAt);
        return userRepository.save(user);
    }

    public User unlinkGarmin(String userId) {
        return userRepository.save(clearGarmin(userService.getUserById(userId)));
    }

    /** Clears every Garmin field on {@code user} (not saved). Used by unlink and by Garmin deregistrations. */
    public static User clearGarmin(User user) {
        user.setGarminUserId(null);
        user.setGarminAccessToken(null);
        user.setGarminAccessTokenSecret(null);
        user.setGarminRefreshToken(null);
        user.setGarminTokenExpiresAt(null);
        user.setGarminLastSyncAt(null);
        user.setGarminAutoPushWorkouts(false);
        return user;
    }

    public User linkCoros(String userId, String corosOpenId, String accessToken,
                          String refreshToken, Long expiresAt) {
        userRepository.findByCorosOpenId(corosOpenId).ifPresent(other -> {
            if (!other.getId().equals(userId)) {
                throw new IllegalStateException("This COROS account is already linked to another user");
            }
        });
        User user = userService.getUserById(userId);
        user.setCorosOpenId(corosOpenId);
        user.setCorosAccessToken(accessToken);
        user.setCorosRefreshToken(refreshToken);
        user.setCorosTokenExpiresAt(expiresAt);
        return userRepository.save(user);
    }

    public User unlinkCoros(String userId) {
        return userRepository.save(clearCoros(userService.getUserById(userId)));
    }

    /** Clears every COROS field on {@code user} (not saved). */
    public static User clearCoros(User user) {
        user.setCorosOpenId(null);
        user.setCorosAccessToken(null);
        user.setCorosRefreshToken(null);
        user.setCorosTokenExpiresAt(null);
        user.setCorosLastSyncAt(null);
        return user;
    }

    public User linkPolar(String userId, String polarUserId, String accessToken,
                          String refreshToken, Long expiresAt) {
        userRepository.findByPolarUserId(polarUserId).ifPresent(other -> {
            if (!other.getId().equals(userId)) {
                throw new IllegalStateException("This Polar account is already linked to another user");
            }
        });
        User user = userService.getUserById(userId);
        user.setPolarUserId(polarUserId);
        user.setPolarAccessToken(accessToken);
        user.setPolarRefreshToken(refreshToken);
        user.setPolarTokenExpiresAt(expiresAt);
        return userRepository.save(user);
    }

    public User unlinkPolar(String userId) {
        User user = userService.getUserById(userId);
        user.setPolarUserId(null);
        user.setPolarAccessToken(null);
        user.setPolarRefreshToken(null);
        user.setPolarTokenExpiresAt(null);
        user.setPolarLastSyncAt(null);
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

    public User linkSuunto(String userId, String suuntoUserId, String accessToken,
                           String refreshToken, Long expiresAt) {
        userRepository.findBySuuntoUserId(suuntoUserId).ifPresent(other -> {
            if (!other.getId().equals(userId)) {
                throw new IllegalStateException("This Suunto account is already linked to another user");
            }
        });
        User user = userService.getUserById(userId);
        user.setSuuntoUserId(suuntoUserId);
        user.setSuuntoAccessToken(accessToken);
        user.setSuuntoRefreshToken(refreshToken);
        user.setSuuntoTokenExpiresAt(expiresAt);
        return userRepository.save(user);
    }

    public User unlinkSuunto(String userId) {
        User user = userService.getUserById(userId);
        user.setSuuntoUserId(null);
        user.setSuuntoAccessToken(null);
        user.setSuuntoRefreshToken(null);
        user.setSuuntoTokenExpiresAt(null);
        user.setSuuntoLastSyncAt(null);
        user.setSuuntoAutoPushWorkouts(false);
        return userRepository.save(user);
    }

    public User linkZwift(String userId, String zwiftUserId, String accessToken, String refreshToken) {
        userRepository.findByZwiftUserId(zwiftUserId).ifPresent(other -> {
            if (!other.getId().equals(userId)) {
                throw new IllegalStateException("This Zwift account is already linked to another user");
            }
        });
        User user = userService.getUserById(userId);
        user.setZwiftUserId(zwiftUserId);
        user.setZwiftAccessToken(accessToken);
        user.setZwiftRefreshToken(refreshToken);
        return userRepository.save(user);
    }

    public User unlinkZwift(String userId) {
        User user = userService.getUserById(userId);
        user.setZwiftUserId(null);
        user.setZwiftAccessToken(null);
        user.setZwiftRefreshToken(null);
        user.setZwiftLastSyncAt(null);
        return userRepository.save(user);
    }

    // ── Unlinking (existing) ────────────────────────────────────────────

    public User unlinkStrava(String userId) {
        User user = userService.getUserById(userId);
        if (user.getGoogleId() == null) {
            throw new IllegalStateException("Cannot unlink Strava — it's your only login method");
        }
        user.setStravaId(null);
        user.setStravaAccessToken(null);
        user.setStravaRefreshToken(null);
        user.setStravaTokenExpiresAt(null);
        user.setStravaLastSyncAt(null);
        user.setStravaLinkedAt(null);
        user.setStravaOldestImportedAt(null);
        if (user.getAuthProvider() == AuthProvider.STRAVA) {
            user.setAuthProvider(AuthProvider.GOOGLE);
        }
        return userRepository.save(user);
    }

    public User unlinkGoogle(String userId) {
        User user = userService.getUserById(userId);
        if (user.getStravaId() == null) {
            throw new IllegalStateException("Cannot unlink Google — it's your only login method");
        }
        user.setGoogleId(null);
        if (user.getAuthProvider() == AuthProvider.GOOGLE) {
            user.setAuthProvider(AuthProvider.STRAVA);
        }
        return userRepository.save(user);
    }
}
