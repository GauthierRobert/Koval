package com.koval.trainingplannerbackend.integration.wahoo;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.integration.activity.ActivityImporter;
import com.koval.trainingplannerbackend.integration.activity.ActivityProvider;
import com.koval.trainingplannerbackend.integration.activity.ImportedActivityLookup;
import com.koval.trainingplannerbackend.integration.activity.SyncResult;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import com.koval.trainingplannerbackend.training.history.SessionService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Imports Wahoo workouts into CompletedSession storage, from the manual history backfill and from
 * {@code workout_summary} webhooks. Each summary's {@code file.url} is downloaded so the regular
 * FIT pipeline computes power/HR/pace metrics. Dedupes on the Wahoo workout id, and merges an
 * activity another app already imported (see {@link ActivityImporter}).
 *
 * <p>Wahoo lists planned workouts too: a workout without a summary is not done yet and is skipped.
 * Workouts recorded by third-party apps are not shared by Wahoo at all.
 */
@Service
public class WahooActivitySyncService {

    private static final Logger log = LoggerFactory.getLogger(WahooActivitySyncService.class);
    private static final Pattern WORKOUT_ID = Pattern.compile("^[0-9]{1,20}$");
    static final Duration HISTORY_WINDOW = Duration.ofDays(30);
    /** Caps the list calls of one backfill (Wahoo allows 200 API calls per 5 minutes per app). */
    private static final int MAX_PAGES = 5;

    private final WahooOAuthService oauthService;
    private final WahooApiClient apiClient;
    private final WahooActivityMapper mapper = new WahooActivityMapper();
    private final CompletedSessionRepository sessionRepository;
    private final SessionService sessionService;
    private final ActivityImporter importer;
    private final UserRepository userRepository;
    private final ImportedActivityLookup importedActivityLookup;

    public WahooActivitySyncService(WahooOAuthService oauthService,
                                    WahooApiClient apiClient,
                                    CompletedSessionRepository sessionRepository,
                                    SessionService sessionService,
                                    ActivityImporter importer,
                                    UserRepository userRepository,
                                    ImportedActivityLookup importedActivityLookup) {
        this.oauthService = oauthService;
        this.apiClient = apiClient;
        this.sessionRepository = sessionRepository;
        this.sessionService = sessionService;
        this.importer = importer;
        this.userRepository = userRepository;
        this.importedActivityLookup = importedActivityLookup;
    }

    /** Imports the workouts of the last 30 days. Idempotent. */
    public SyncResult importHistory(String userId) {
        return sessionService.importInBulk(userId, () -> doImportHistory(userId));
    }

    private SyncResult doImportHistory(String userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));
        if (user.getWahooUserId() == null) {
            throw new IllegalStateException("Wahoo is not connected for this user");
        }
        String token = oauthService.ensureValidToken(user);
        List<Map<String, Object>> workouts = recentWorkouts(token);

        Set<String> existing = importedActivityLookup.find(userId, ActivityProvider.WAHOO,
                workouts.stream().map(WahooActivitySyncService::workoutId).filter(Objects::nonNull).toList()).mine();

        int imported = 0;
        int duplicates = 0;
        int errors = 0;
        int fetched = 0;
        for (Map<String, Object> workout : workouts) {
            String workoutId = workoutId(workout);
            if (workoutId == null) {
                errors++;
                fetched++;
                continue;
            }
            if (existing.contains(workoutId)) {
                duplicates++;
                fetched++;
                continue;
            }
            try {
                Map<String, Object> summary = summaryOf(workout, token, workoutId);
                if (summary == null) continue; // planned, not done yet
                fetched++;
                if (importOne(user, workout, summary, false).merged()) duplicates++;
                else imported++;
            } catch (RuntimeException e) {
                log.warn("Failed to import Wahoo workout {}: {}", workoutId, e.getMessage());
                fetched++;
                errors++;
            }
        }
        user.setWahooLastSyncAt(LocalDateTime.now());
        userRepository.save(user);
        return new SyncResult(fetched, imported, duplicates, errors);
    }

    /** Workouts that started within {@link #HISTORY_WINDOW} and not in the future, newest first. */
    private List<Map<String, Object>> recentWorkouts(String token) {
        Instant now = Instant.now();
        Instant since = now.minus(HISTORY_WINDOW);
        List<Map<String, Object>> recent = new ArrayList<>();
        for (int page = 1; page <= MAX_PAGES; page++) {
            WahooApiClient.WorkoutPage result = apiClient.listWorkouts(token, page);
            boolean reachedOlder = false;
            for (Map<String, Object> workout : result.workouts()) {
                Instant start = WahooActivityMapper.instant(workout.get("starts"));
                if (start == null || start.isAfter(now)) continue;
                if (start.isBefore(since)) {
                    reachedOlder = true;
                    break;
                }
                recent.add(workout);
            }
            if (reachedOlder || result.workouts().isEmpty()
                    || page * WahooApiClient.PAGE_SIZE >= result.total()) break;
        }
        return recent;
    }

    /** The workout's summary: from the list entry when present, else from {@code GET /v1/workouts/:id}. */
    @SuppressWarnings("unchecked")
    private Map<String, Object> summaryOf(Map<String, Object> workout, String token, String workoutId) {
        if (workout.get("workout_summary") instanceof Map<?, ?> summary && summary.get("file") != null) {
            return (Map<String, Object>) summary;
        }
        Object fetched = apiClient.getWorkout(token, workoutId).get("workout_summary");
        return fetched instanceof Map<?, ?> summary ? (Map<String, Object>) summary : null;
    }

    /**
     * Imports one {@code workout_summary} pushed by the Wahoo webhook (the workout is nested under
     * {@code workout}). Skips workouts already imported: Wahoo re-sends a summary when its file changes.
     */
    @SuppressWarnings("unchecked")
    public void importPushedSummary(User user, Map<String, Object> summary) {
        if (!(summary.get("workout") instanceof Map<?, ?> nested)) return;
        Map<String, Object> workout = (Map<String, Object>) nested;
        String workoutId = workoutId(workout);
        if (workoutId == null || sessionRepository.existsByWahooActivityId(workoutId)) return;
        try {
            importOne(user, workout, summary, true);
            log.info("Imported Wahoo workout {} for user {}", workoutId, user.getId());
        } catch (DuplicateKeyException e) {
            log.debug("Wahoo workout {} imported concurrently", workoutId);
        }
    }

    private ActivityImporter.Outcome importOne(User user, Map<String, Object> workout,
                                               Map<String, Object> summary, boolean notifyUser) {
        String fitUrl = fitUrl(summary);
        return importer.importActivity(user.getId(), mapper.map(workout, summary), ActivityProvider.WAHOO, notifyUser,
                fitUrl == null ? null : () -> apiClient.downloadFit(fitUrl));
    }

    private static String fitUrl(Map<String, Object> summary) {
        if (summary.get("file") instanceof Map<?, ?> file && file.get("url") != null) {
            return String.valueOf(file.get("url"));
        }
        return null;
    }

    static String workoutId(Map<String, Object> workout) {
        Object id = workout.get("id");
        if (id == null) return null;
        String value = id instanceof Number n ? String.valueOf(n.longValue()) : String.valueOf(id);
        return WORKOUT_ID.matcher(value).matches() ? value : null;
    }
}
