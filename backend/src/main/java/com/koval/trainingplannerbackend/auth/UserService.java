package com.koval.trainingplannerbackend.auth;

import com.koval.trainingplannerbackend.auth.threshold.ThresholdHistoryService;
import com.koval.trainingplannerbackend.auth.threshold.ThresholdSource;
import com.koval.trainingplannerbackend.auth.threshold.ThresholdType;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Service
public class UserService {

    /** Thresholds session load is computed from: a change triggers the TSS backfill. */
    private static final Set<ThresholdType> LOAD_THRESHOLDS = EnumSet.of(ThresholdType.FTP,
            ThresholdType.THRESHOLD_PACE, ThresholdType.CSS, ThresholdType.LTHR,
            ThresholdType.MAX_HR, ThresholdType.RESTING_HR);

    private final UserRepository userRepository;
    private final AliasGenerator aliasGenerator;
    private final ApplicationEventPublisher eventPublisher;
    private final ThresholdHistoryService thresholdHistoryService;

    public UserService(UserRepository userRepository, AliasGenerator aliasGenerator,
                       ApplicationEventPublisher eventPublisher,
                       ThresholdHistoryService thresholdHistoryService) {
        this.userRepository = userRepository;
        this.aliasGenerator = aliasGenerator;
        this.eventPublisher = eventPublisher;
        this.thresholdHistoryService = thresholdHistoryService;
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

    /**
     * Alias of each of the given users that has one (users without an alias are left out), read
     * with a projection on {@code alias} only.
     */
    public Map<String, String> findAliasesById(Collection<String> userIds) {
        if (userIds == null || userIds.isEmpty()) return Map.of();
        return userRepository.findAliasesByIdIn(userIds).stream()
                .filter(u -> u.getAlias() != null)
                .collect(Collectors.toMap(User::getId, User::getAlias, (a, b) -> a));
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
        Map<ThresholdType, Integer> before = ThresholdType.snapshotOf(user);
        user.setFtp(ftp);
        return saveRecordingThresholds(user, before, ThresholdSource.ATHLETE);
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
        Map<ThresholdType, Integer> before = ThresholdType.snapshotOf(user);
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
        saveRecordingThresholds(user, before, ThresholdSource.TEST);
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
        User current = getUserById(userId);
        return updateSettings(userId, ftp, weightKg, functionalThresholdPace, criticalSwimSpeed,
                pace5k, pace10k, paceHalfMarathon, paceMarathon, vo2maxPower, vo2maxPace,
                power3MinW, power12MinW,
                new HeartRateReferences(current.getMaxHr(), current.getLthr(), current.getRestingHr()),
                customZoneReferenceValues, aiPrePrompt, aiPrePromptEnabled);
    }

    /** Heart-rate references in bpm; {@code null} clears a value. */
    public record HeartRateReferences(Integer maxHr, Integer lthr, Integer restingHr) {}

    /**
     * Replaces the athlete's reference values (null clears a value), heart-rate references
     * included. Every threshold that changes is appended to the threshold history.
     */
    public User updateSettings(String userId, Integer ftp, Integer weightKg, Integer functionalThresholdPace,
            Integer criticalSwimSpeed, Integer pace5k, Integer pace10k,
            Integer paceHalfMarathon, Integer paceMarathon,
            Integer vo2maxPower, Integer vo2maxPace,
            Integer power3MinW, Integer power12MinW,
            HeartRateReferences heartRate,
            Map<String, Integer> customZoneReferenceValues,
            String aiPrePrompt, Boolean aiPrePromptEnabled) {
        User user = getUserById(userId);
        validateHeartRate(heartRate);
        Map<ThresholdType, Integer> before = ThresholdType.snapshotOf(user);
        // Always set all fields — null means "clear this value"
        user.setMaxHr(heartRate.maxHr());
        user.setLthr(heartRate.lthr());
        user.setRestingHr(heartRate.restingHr());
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
        return saveRecordingThresholds(user, before, ThresholdSource.ATHLETE);
    }

    /** Rejects heart-rate references outside a physiological range or in the wrong order. */
    private static void validateHeartRate(HeartRateReferences hr) {
        for (Integer bpm : new Integer[]{hr.maxHr(), hr.lthr(), hr.restingHr()}) {
            if (bpm != null && (bpm < 25 || bpm > 250)) {
                throw new ValidationException("Heart rate values must be between 25 and 250 bpm",
                        "HEART_RATE_OUT_OF_RANGE");
            }
        }
        if (hr.maxHr() != null && hr.lthr() != null && hr.lthr() > hr.maxHr()) {
            throw new ValidationException("Threshold heart rate cannot exceed max heart rate",
                    "LTHR_ABOVE_MAX_HR");
        }
        if (hr.restingHr() != null && hr.lthr() != null && hr.restingHr() >= hr.lthr()) {
            throw new ValidationException("Resting heart rate must be below threshold heart rate",
                    "RESTING_HR_ABOVE_LTHR");
        }
        if (hr.restingHr() != null && hr.maxHr() != null && hr.restingHr() >= hr.maxHr()) {
            throw new ValidationException("Resting heart rate must be below max heart rate",
                    "RESTING_HR_ABOVE_MAX_HR");
        }
    }

    public User completeOnboarding(String userId, UserRole role, Integer ftp, Integer weightKg,
            Integer criticalSwimSpeed, Integer functionalThresholdPace, Boolean cguAccepted) {
        User user = getUserById(userId);
        Map<ThresholdType, Integer> before = ThresholdType.snapshotOf(user);
        if (role != null) user.setRole(role);
        if (ftp != null) user.setFtp(ftp);
        if (weightKg != null) user.setWeightKg(weightKg);
        if (criticalSwimSpeed != null) user.setCriticalSwimSpeed(criticalSwimSpeed);
        if (functionalThresholdPace != null) user.setFunctionalThresholdPace(functionalThresholdPace);
        requireAthleteThresholds(user);
        if (Boolean.TRUE.equals(cguAccepted)) {
            user.setCguAcceptedAt(LocalDateTime.now());
            user.setCguVersion(CguConstants.CURRENT_VERSION);
        }
        user.setNeedsOnboarding(false);
        return saveRecordingThresholds(user, before, ThresholdSource.ONBOARDING);
    }

    /**
     * An athlete finishes onboarding only with the three thresholds every workout target, zone and
     * load depends on (bike FTP, run threshold pace, swim CSS). Coaches may leave them empty.
     */
    private static void requireAthleteThresholds(User user) {
        if (user.getRole() == UserRole.COACH) return;
        if (isUnset(user.getFtp()) || isUnset(user.getFunctionalThresholdPace())
                || isUnset(user.getCriticalSwimSpeed())) {
            throw new ValidationException(
                    "Athletes must set their FTP, threshold run pace and critical swim speed",
                    "ONBOARDING_THRESHOLDS_REQUIRED");
        }
    }

    private static boolean isUnset(Integer value) {
        return value == null || value <= 0;
    }

    public User acceptCgu(String userId) {
        User user = getUserById(userId);
        user.setCguAcceptedAt(LocalDateTime.now());
        user.setCguVersion(CguConstants.CURRENT_VERSION);
        return userRepository.save(user);
    }

    /**
     * Saves the user, appends every changed threshold to the history (before notifying, so the
     * listeners resolve thresholds by date against it) and, when a load threshold changed, notifies
     * listeners (e.g. the session TSS backfill).
     */
    private User saveRecordingThresholds(User user, Map<ThresholdType, Integer> before, ThresholdSource source) {
        User saved = userRepository.save(user);
        Set<ThresholdType> changed = thresholdHistoryService.recordChanges(saved, before, source, currentActorOr(saved.getId()));
        if (changed.stream().anyMatch(LOAD_THRESHOLDS::contains)) {
            eventPublisher.publishEvent(new ThresholdReferenceChangedEvent(saved.getId()));
        }
        return saved;
    }

    /** The authenticated caller (a coach recording a test, the athlete), or the fallback. */
    private static String currentActorOr(String fallback) {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return auth != null && auth.getPrincipal() instanceof String id ? id : fallback;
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
