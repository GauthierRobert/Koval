package com.koval.trainingplannerbackend.auth;

import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.regex.Pattern;

@Service
public class UserService {

    private final UserRepository userRepository;
    private final AliasGenerator aliasGenerator;
    private final ApplicationEventPublisher eventPublisher;

    public UserService(UserRepository userRepository, AliasGenerator aliasGenerator,
                       ApplicationEventPublisher eventPublisher) {
        this.userRepository = userRepository;
        this.aliasGenerator = aliasGenerator;
        this.eventPublisher = eventPublisher;
    }

    public User getUserById(String userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User", userId));
        return ensureAlias(user);
    }

    /**
     * Lazy backfill: any legacy user without an alias gets one assigned on first lookup
     * after this feature ships. New users already have an alias set by
     * {@link AccountLinkingService} at creation time, so this is a one-time per-user cost.
     */
    public User ensureAlias(User user) {
        if (user.getAlias() == null || user.getAlias().isBlank()) {
            user.setAlias(aliasGenerator.generate());
            return userRepository.save(user);
        }
        return user;
    }

    public Optional<User> findById(String userId) {
        return userRepository.findById(userId);
    }

    public List<User> findAllById(List<String> userIds) {
        if (userIds == null || userIds.isEmpty()) return List.of();
        return userRepository.findAllById(userIds);
    }

    public Optional<User> findByStravaId(String stravaId) {
        return userRepository.findByStravaId(stravaId);
    }

    public User setRole(String userId, UserRole role) {
        User user = getUserById(userId);
        user.setRole(role);
        return userRepository.save(user);
    }

    /** Invalidate every JWT issued so far for this user (see {@link User#getTokenVersion()}). */
    public User revokeAllTokens(String userId) {
        User user = getUserById(userId);
        user.setTokenVersion(user.getTokenVersion() + 1);
        return userRepository.save(user);
    }

    public User updateFtp(String userId, Integer ftp) {
        User user = getUserById(userId);
        Integer previousFtp = user.getFtp();
        user.setFtp(ftp);
        User saved = userRepository.save(user);
        publishIfThresholdChanged(userId, previousFtp, ftp);
        return saved;
    }

    public User updateProfile(String userId, String displayName, String email) {
        User user = getUserById(userId);
        if (displayName != null)
            user.setDisplayName(displayName);
        if (email != null && !email.equals(user.getEmail())) {
            user.setEmail(email);
            // A self-declared address is unverified and must not be matched by email reconciliation.
            user.setEmailVerified(false);
        }
        return userRepository.save(user);
    }

    public User setCustomZoneReference(String userId, String zoneSystemId, int value) {
        User user = getUserById(userId);
        user.getCustomZoneReferenceValues().put(zoneSystemId, value);
        return userRepository.save(user);
    }

    /**
     * Single-field reference value update used by club tests. Does not touch unrelated reference values.
     * Returns the previous value (for audit logging) and persists the new value. When the target is
     * {@code POWER_3MIN} or {@code POWER_12MIN}, re-runs the critical-power model so derived
     * {@code criticalPower}/{@code wPrimeJ} stay consistent.
     *
     * @param target the User reference field to update
     * @param customKey for {@code CUSTOM} target only — the key inside {@code customZoneReferenceValues}
     * @param newValue the new integer value (callers responsible for rounding)
     * @return the previous value before the update (null if unset)
     */
    public Integer applyTestReferenceUpdate(String userId,
                                             com.koval.trainingplannerbackend.club.test.ReferenceTarget target,
                                             String customKey,
                                             Integer newValue) {
        User user = getUserById(userId);
        Integer previous = switch (target) {
            case FTP -> user.getFtp();
            case CRITICAL_SWIM_SPEED -> user.getCriticalSwimSpeed();
            case FUNCTIONAL_THRESHOLD_PACE -> user.getFunctionalThresholdPace();
            case PACE_5K -> user.getPace5k();
            case PACE_10K -> user.getPace10k();
            case PACE_HALF_MARATHON -> user.getPaceHalfMarathon();
            case PACE_MARATHON -> user.getPaceMarathon();
            case VO2MAX_POWER -> user.getVo2maxPower();
            case VO2MAX_PACE -> user.getVo2maxPace();
            case POWER_3MIN -> user.getPower3MinW();
            case POWER_12MIN -> user.getPower12MinW();
            case WEIGHT_KG -> user.getWeightKg();
            case CUSTOM -> {
                if (customKey == null || customKey.isBlank()) {
                    throw new IllegalArgumentException("customKey is required for CUSTOM reference target");
                }
                yield user.getCustomZoneReferenceValues().get(customKey);
            }
        };
        switch (target) {
            case FTP -> user.setFtp(newValue);
            case CRITICAL_SWIM_SPEED -> user.setCriticalSwimSpeed(newValue);
            case FUNCTIONAL_THRESHOLD_PACE -> user.setFunctionalThresholdPace(newValue);
            case PACE_5K -> user.setPace5k(newValue);
            case PACE_10K -> user.setPace10k(newValue);
            case PACE_HALF_MARATHON -> user.setPaceHalfMarathon(newValue);
            case PACE_MARATHON -> user.setPaceMarathon(newValue);
            case VO2MAX_POWER -> user.setVo2maxPower(newValue);
            case VO2MAX_PACE -> user.setVo2maxPace(newValue);
            case POWER_3MIN -> {
                user.setPower3MinW(newValue);
                applyCriticalPowerModel(user, user.getPower3MinW(), user.getPower12MinW());
            }
            case POWER_12MIN -> {
                user.setPower12MinW(newValue);
                applyCriticalPowerModel(user, user.getPower3MinW(), user.getPower12MinW());
            }
            case WEIGHT_KG -> user.setWeightKg(newValue);
            case CUSTOM -> {
                if (newValue == null) {
                    user.getCustomZoneReferenceValues().remove(customKey);
                } else {
                    user.getCustomZoneReferenceValues().put(customKey, newValue);
                }
            }
        }
        userRepository.save(user);
        switch (target) {
            case FTP, FUNCTIONAL_THRESHOLD_PACE, CRITICAL_SWIM_SPEED ->
                    publishIfThresholdChanged(userId, previous, newValue);
            default -> { }
        }
        return previous;
    }

    /** Mongo map keys must not contain '.' or start with '$'; zone system ids never do. */
    private static final Pattern CUSTOM_REFERENCE_KEY =
            Pattern.compile("[A-Za-z0-9_-]{1,64}");

    /**
     * Merges custom zone reference values into the user's: a {@code null} value clears that
     * entry, a positive value sets it. Keys are zone system ids.
     *
     * @throws ValidationException on an unsafe key or a value that is not positive
     */
    private static void mergeCustomZoneReferences(User user, Map<String, Integer> values) {
        values.forEach((key, value) -> {
            if (key == null || !CUSTOM_REFERENCE_KEY.matcher(key).matches()) {
                throw new ValidationException("Invalid custom zone reference key", "CUSTOM_REFERENCE_KEY_INVALID");
            }
            if (value != null && value <= 0) {
                throw new ValidationException("Custom zone reference values must be positive",
                        "CUSTOM_REFERENCE_VALUE_INVALID");
            }
        });
        values.forEach((key, value) -> {
            if (value == null) user.getCustomZoneReferenceValues().remove(key);
            else user.getCustomZoneReferenceValues().put(key, value);
        });
    }

    public User updateSettings(String userId, Integer ftp, Integer weightKg, Integer functionalThresholdPace,
            Integer criticalSwimSpeed, Integer pace5k, Integer pace10k,
            Integer paceHalfMarathon, Integer paceMarathon,
            Integer vo2maxPower, Integer vo2maxPace,
            Integer power3MinW, Integer power12MinW,
            Map<String, Integer> customZoneReferenceValues,
            String aiPrePrompt, Boolean aiPrePromptEnabled) {
        User user = getUserById(userId);
        boolean thresholdChanged = !Objects.equals(user.getFtp(), ftp)
                || !Objects.equals(user.getFunctionalThresholdPace(), functionalThresholdPace)
                || !Objects.equals(user.getCriticalSwimSpeed(), criticalSwimSpeed);
        // Always set all fields — null means "clear this value"
        user.setFtp(ftp);
        user.setWeightKg(weightKg);
        user.setFunctionalThresholdPace(functionalThresholdPace);
        user.setCriticalSwimSpeed(criticalSwimSpeed);
        user.setPace5k(pace5k);
        user.setPace10k(pace10k);
        user.setPaceHalfMarathon(paceHalfMarathon);
        user.setPaceMarathon(paceMarathon);
        user.setVo2maxPower(vo2maxPower);
        user.setVo2maxPace(vo2maxPace);
        user.setPower3MinW(power3MinW);
        user.setPower12MinW(power12MinW);
        applyCriticalPowerModel(user, power3MinW, power12MinW);
        if (customZoneReferenceValues != null) {
            mergeCustomZoneReferences(user, customZoneReferenceValues);
        }
        user.setAiPrePrompt(aiPrePrompt);
        if (aiPrePromptEnabled != null) {
            user.setAiPrePromptEnabled(aiPrePromptEnabled);
        }
        User saved = userRepository.save(user);
        if (thresholdChanged) {
            eventPublisher.publishEvent(new ThresholdReferenceChangedEvent(userId));
        }
        return saved;
    }

    public User completeOnboarding(String userId, UserRole role, Integer ftp, Integer weightKg,
            Integer criticalSwimSpeed, Integer functionalThresholdPace, Boolean cguAccepted) {
        User user = getUserById(userId);
        boolean thresholdChanged = (ftp != null && !Objects.equals(user.getFtp(), ftp))
                || (criticalSwimSpeed != null && !Objects.equals(user.getCriticalSwimSpeed(), criticalSwimSpeed))
                || (functionalThresholdPace != null
                        && !Objects.equals(user.getFunctionalThresholdPace(), functionalThresholdPace));
        if (role != null) user.setRole(role);
        if (ftp != null) user.setFtp(ftp);
        if (weightKg != null) user.setWeightKg(weightKg);
        if (criticalSwimSpeed != null) user.setCriticalSwimSpeed(criticalSwimSpeed);
        if (functionalThresholdPace != null) user.setFunctionalThresholdPace(functionalThresholdPace);
        if (Boolean.TRUE.equals(cguAccepted)) {
            user.setCguAcceptedAt(LocalDateTime.now());
            user.setCguVersion(CguConstants.CURRENT_VERSION);
        }
        user.setNeedsOnboarding(false);
        User saved = userRepository.save(user);
        if (thresholdChanged) {
            eventPublisher.publishEvent(new ThresholdReferenceChangedEvent(userId));
        }
        return saved;
    }

    public User acceptCgu(String userId) {
        User user = getUserById(userId);
        user.setCguAcceptedAt(LocalDateTime.now());
        user.setCguVersion(CguConstants.CURRENT_VERSION);
        return userRepository.save(user);
    }

    /**
     * Notifies listeners (e.g. session TSS backfill) that a threshold reference value
     * (FTP, functional threshold pace, critical swim speed) actually changed.
     */
    private void publishIfThresholdChanged(String userId, Integer previous, Integer updated) {
        if (!Objects.equals(previous, updated)) {
            eventPublisher.publishEvent(new ThresholdReferenceChangedEvent(userId));
        }
    }

    /**
     * Derives critical power (CP) and W' (anaerobic work capacity) from 3-min and 12-min all-out
     * power tests using the two-parameter Monod–Scherrer / Skiba linear model:
     *   P = CP + W'/t  →  CP = (4·P12 − P3) / 3,  W' = (P3 − CP) · 180s.
     * Clears both values if either input is missing or the model is invalid (requires P3 > P12 > 0).
     */
    private static void applyCriticalPowerModel(User user, Integer power3MinW, Integer power12MinW) {
        if (power3MinW != null && power12MinW != null
                && power3MinW > 0 && power12MinW > 0
                && power3MinW > power12MinW) {
            int cp = Math.round((4f * power12MinW - power3MinW) / 3f);
            user.setCriticalPower(cp);
            user.setWPrimeJ(Math.round((power3MinW - cp) * 180f));
        } else {
            user.setCriticalPower(null);
            user.setWPrimeJ(null);
        }
    }
}
