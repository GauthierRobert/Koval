package com.koval.trainingplannerbackend.integration.activity;

import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.Optional;

/**
 * Folds an activity arriving from one connected app onto the session another app already
 * imported for the same workout (a ride recorded on a Garmin and also synced to Strava, ...),
 * instead of storing it twice.
 *
 * <p>Two activities are the same workout when, for the same athlete:
 * <ul>
 *   <li>their start times ({@code completedAt}) are within {@link #START_WINDOW};</li>
 *   <li>their sports match (when both are known);</li>
 *   <li>their durations differ by at most {@link #MIN_DURATION_TOLERANCE_SECONDS} or
 *       {@link #DURATION_TOLERANCE_RATIO} of the longer one (when both are known);</li>
 *   <li>the existing session came from another app and has no id from the incoming one yet
 *       (two activities of the same app are never merged).</li>
 * </ul>
 * Sessions recorded in Koval or added by hand are never merge targets. Merging stores the incoming
 * provider id on the existing session (the unique indexes still guarantee one session per provider
 * activity) and fills in metrics the existing session lacks; it publishes no completion event.
 */
@Service
public class CrossProviderDeduplicationService {

    private static final Logger log = LoggerFactory.getLogger(CrossProviderDeduplicationService.class);
    static final Duration START_WINDOW = Duration.ofMinutes(2);
    static final int MIN_DURATION_TOLERANCE_SECONDS = 120;
    static final double DURATION_TOLERANCE_RATIO = 0.10;

    private final CompletedSessionRepository sessionRepository;

    public CrossProviderDeduplicationService(CompletedSessionRepository sessionRepository) {
        this.sessionRepository = sessionRepository;
    }

    /** The existing session of {@code userId} that {@code candidate} (from {@code source}) duplicates, if any. */
    public Optional<CompletedSession> findDuplicate(String userId, CompletedSession candidate, ActivityProvider source) {
        LocalDateTime start = candidate.getCompletedAt();
        if (userId == null || start == null) return Optional.empty();
        return sessionRepository.findByUserIdAndCompletedAtBetween(
                        userId, start.minus(START_WINDOW), start.plus(START_WINDOW)).stream()
                .filter(existing -> isSameActivity(existing, candidate, source))
                .min(Comparator.comparing(existing -> Duration.between(existing.getCompletedAt(), start).abs()));
    }

    /**
     * When {@code candidate} duplicates an existing session, attaches {@code source}'s activity id
     * to that session, saves it and returns it: the caller must not save {@code candidate}.
     * Returns empty when there is no duplicate.
     */
    public Optional<CompletedSession> mergeIfDuplicate(String userId, CompletedSession candidate, ActivityProvider source) {
        return findMergeTarget(userId, candidate, source).map(existing -> mergeInto(userId, existing, candidate, source));
    }

    /**
     * The session {@link #mergeIfDuplicate} would merge {@code candidate} into, without merging:
     * lets a caller skip work the merge makes useless before calling {@link #mergeInto}.
     */
    public Optional<CompletedSession> findMergeTarget(String userId, CompletedSession candidate, ActivityProvider source) {
        if (source.idOf(candidate) == null) return Optional.empty();
        return findDuplicate(userId, candidate, source);
    }

    /**
     * Attaches {@code source}'s activity id of {@code candidate} to {@code existing} (a target from
     * {@link #findMergeTarget}), fills in its missing metrics, saves and returns it.
     */
    public CompletedSession mergeInto(String userId, CompletedSession existing, CompletedSession candidate,
                                      ActivityProvider source) {
        String activityId = source.idOf(candidate);
        source.setId(existing, activityId);
        enrichMissing(existing, candidate);
        CompletedSession saved = sessionRepository.save(existing);
        log.info("Merged {} activity {} into existing session {} for user {}",
                source, activityId, saved.getId(), userId);
        return saved;
    }

    static boolean isSameActivity(CompletedSession existing, CompletedSession candidate, ActivityProvider source) {
        if (existing.getCompletedAt() == null || source.idOf(existing) != null) return false;
        if (!ActivityProvider.hasAnyProviderId(existing)) return false;
        if (existing.getSportType() != null && candidate.getSportType() != null
                && !existing.getSportType().equals(candidate.getSportType())) {
            return false;
        }
        return similarDuration(existing.getTotalDurationSeconds(), candidate.getTotalDurationSeconds());
    }

    static boolean similarDuration(int a, int b) {
        if (a <= 0 || b <= 0) return true;
        double tolerance = Math.max(MIN_DURATION_TOLERANCE_SECONDS, Math.max(a, b) * DURATION_TOLERANCE_RATIO);
        return Math.abs(a - b) <= tolerance;
    }

    /** Fills in metrics the existing session lacks; never overwrites a known value. */
    static void enrichMissing(CompletedSession target, CompletedSession from) {
        if (target.getAvgPower() == 0 && from.getAvgPower() > 0) target.setAvgPower(from.getAvgPower());
        if (target.getAvgCadence() == 0 && from.getAvgCadence() > 0) target.setAvgCadence(from.getAvgCadence());
        if (target.getAvgHR() == 0 && from.getAvgHR() > 0) target.setAvgHR(from.getAvgHR());
        if (target.getAvgSpeed() == 0 && from.getAvgSpeed() > 0) target.setAvgSpeed(from.getAvgSpeed());
        if (target.getTotalDistance() == null && from.getTotalDistance() != null) {
            target.setTotalDistance(from.getTotalDistance());
        }
        if (target.getMovingTimeSeconds() == null && from.getMovingTimeSeconds() != null) {
            target.setMovingTimeSeconds(from.getMovingTimeSeconds());
        }
        if (target.getTitle() == null && from.getTitle() != null) target.setTitle(from.getTitle());
    }
}
