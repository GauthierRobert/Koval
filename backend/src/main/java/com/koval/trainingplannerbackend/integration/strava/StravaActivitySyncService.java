package com.koval.trainingplannerbackend.integration.strava;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import com.koval.trainingplannerbackend.training.history.SessionFitFileService;
import com.koval.trainingplannerbackend.training.history.SessionService;
import com.koval.trainingplannerbackend.training.history.fit.FitFileStore;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

@Service
public class StravaActivitySyncService {

    private static final Logger log = LoggerFactory.getLogger(StravaActivitySyncService.class);

    private final StravaApiClient stravaApiClient;
    private final StravaActivityMapper mapper = new StravaActivityMapper();
    private final CompletedSessionRepository sessionRepository;
    private final SessionService sessionService;
    private final SessionFitFileService fitFileService;
    private final UserRepository userRepository;
    private final FitFileStore fitFileStore;
    private final StravaUploadService uploadService;

    public StravaActivitySyncService(StravaApiClient stravaApiClient,
                                     CompletedSessionRepository sessionRepository,
                                     SessionService sessionService,
                                     SessionFitFileService fitFileService,
                                     UserRepository userRepository,
                                     FitFileStore fitFileStore,
                                     StravaUploadService uploadService) {
        this.stravaApiClient = stravaApiClient;
        this.sessionRepository = sessionRepository;
        this.sessionService = sessionService;
        this.fitFileService = fitFileService;
        this.userRepository = userRepository;
        this.fitFileStore = fitFileStore;
        this.uploadService = uploadService;
    }

    private static final int MAX_LOOKBACK_DAYS = 90;

    /**
     * Manual history import: imports the activities of the last {@code days} days
     * (clamped to [1, 90]) that are not in the history yet. The window always runs up to
     * now, so an activity the webhook missed (event lost, import failed) is recovered by a
     * re-import; activities already imported are skipped without any extra Strava call.
     * {@code stravaOldestImportedAt} records how far back history has been imported.
     */
    public SyncResult importHistory(String userId, int days) {
        return sessionService.importInBulk(userId, () -> doImportHistory(userId, days));
    }

    private SyncResult doImportHistory(String userId, int days) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        if (user.getStravaRefreshToken() == null || user.getStravaRefreshToken().isBlank()) {
            throw new IllegalStateException("Strava is not connected for this user");
        }

        int lookback = Math.min(Math.max(days, 1), MAX_LOOKBACK_DAYS);
        LocalDateTime now = LocalDateTime.now();
        LocalDateTime windowStart = now.minusDays(lookback);

        long afterEpoch = windowStart.toEpochSecond(ZoneOffset.UTC);
        long beforeEpoch = now.toEpochSecond(ZoneOffset.UTC);

        // Fetch activities from Strava
        List<Map<String, Object>> activities = stravaApiClient.fetchActivitiesBetween(user, afterEpoch, beforeEpoch);

        // Load existing Strava activity IDs for deduplication
        Set<String> existingIds = sessionRepository.findStravaActivityIdsByUserId(userId)
                .stream()
                .map(CompletedSession::getStravaActivityId)
                .collect(Collectors.toSet());

        int skippedDuplicates = 0;
        int skippedErrors = 0;
        List<CompletedSession> importedSessions = new ArrayList<>();

        for (Map<String, Object> activity : activities) {
            String stravaId = String.valueOf(activity.get("id"));

            if (existingIds.contains(stravaId) || uploadService.claimUploadedActivity(userId, activity)) {
                // Already in the history, or a ride Koval uploaded to Strava itself.
                skippedDuplicates++;
                continue;
            }
            if (sessionRepository.existsByStravaActivityId(stravaId)) {
                // Unique index on stravaActivityId: another account already holds this activity.
                log.warn("Strava activity {} is already attached to another account — skipping", stravaId);
                skippedErrors++;
                continue;
            }

            try {
                CompletedSession session = mapper.map(activity);

                // Fetch laps for per-lap block breakdown (non-fatal)
                boolean deviceWatts = Boolean.TRUE.equals(activity.get("device_watts"));
                List<Map<String, Object>> laps = List.of();
                try {
                    laps = stravaApiClient.fetchLaps(user, stravaId);
                    List<CompletedSession.BlockSummary> lapBlocks = mapper.mapLaps(laps, session.getSportType(), deviceWatts);
                    if (lapBlocks != null) {
                        session.setBlockSummaries(lapBlocks);
                    }
                } catch (RuntimeException lapEx) {
                    log.warn("Failed to fetch laps for Strava activity {}: {}", stravaId, lapEx.getMessage());
                }

                CompletedSession saved = sessionService.saveSession(session, userId, false);

                // Fetch streams and build FIT file (non-fatal if it fails)
                try {
                    saved = buildAndStoreFit(saved, user, laps);
                } catch (RuntimeException fitEx) {
                    log.warn("Failed to build FIT for Strava activity {}: {}", stravaId, fitEx.getMessage());
                }

                importedSessions.add(saved);
            } catch (RuntimeException e) {
                log.warn("Failed to import Strava activity {} for user {}", stravaId, userId, e);
                skippedErrors++;
            }
        }

        LocalDateTime oldestImported = user.getStravaOldestImportedAt();
        if (oldestImported == null || windowStart.isBefore(oldestImported)) {
            user.setStravaOldestImportedAt(windowStart);
        }
        user.setStravaLastSyncAt(LocalDateTime.now());
        userRepository.save(user);

        return new SyncResult(
                activities.size(),
                importedSessions.size(),
                skippedDuplicates,
                skippedErrors,
                importedSessions);
    }

    /**
     * Import a single activity from Strava (called by webhook).
     * Skips if already imported. Does NOT update stravaLastSyncAt.
     */
    public void importSingleActivity(User user, String stravaActivityId) {
        if (sessionRepository.existsByUserIdAndStravaActivityId(user.getId(), stravaActivityId)) {
            log.debug("Strava activity {} already imported, skipping", stravaActivityId);
            return;
        }

        Map<String, Object> activity = stravaApiClient.fetchActivity(user, stravaActivityId);
        if (activity.isEmpty()) {
            log.warn("Strava activity {} returned empty response", stravaActivityId);
            return;
        }
        // The webhook is unauthenticated and the user's token can read other athletes' public
        // activities: only import an activity that this user's Strava athlete actually owns.
        if (!isOwnedBy(activity, user)) {
            log.warn("Strava activity {} does not belong to athlete {} — skipping", stravaActivityId, user.getStravaId());
            return;
        }
        if (uploadService.claimUploadedActivity(user.getId(), activity)) {
            // A home-trainer ride Koval uploaded: linked to its session instead of imported twice.
            log.debug("Strava activity {} was uploaded by Koval, linked to its session", stravaActivityId);
            return;
        }
        if (sessionRepository.existsByStravaActivityId(stravaActivityId)) {
            // Strava activity ids are globally unique (unique index): another account already
            // holds this one, e.g. a row written before client-supplied ids were stripped.
            log.warn("Strava activity {} is already attached to another account — skipping", stravaActivityId);
            return;
        }

        CompletedSession session = mapper.map(activity);

        boolean deviceWatts = Boolean.TRUE.equals(activity.get("device_watts"));
        List<Map<String, Object>> laps = List.of();
        try {
            laps = stravaApiClient.fetchLaps(user, stravaActivityId);
            List<CompletedSession.BlockSummary> lapBlocks = mapper.mapLaps(laps, session.getSportType(), deviceWatts);
            if (lapBlocks != null) {
                session.setBlockSummaries(lapBlocks);
            }
        } catch (RuntimeException lapEx) {
            log.warn("Failed to fetch laps for Strava activity {}: {}", stravaActivityId, lapEx.getMessage());
        }

        CompletedSession saved = sessionService.saveSession(session, user.getId());

        try {
            buildAndStoreFit(saved, user, laps);
        } catch (RuntimeException fitEx) {
            log.warn("Failed to build FIT for Strava activity {}: {}", stravaActivityId, fitEx.getMessage());
        }
    }

    /** True when the fetched activity's {@code athlete.id} equals the user's linked Strava athlete id. */
    static boolean isOwnedBy(Map<String, Object> activity, User user) {
        if (user.getStravaId() == null) return false;
        Object athlete = activity.get("athlete");
        if (!(athlete instanceof Map<?, ?> athleteMap)) return false;
        Object id = athleteMap.get("id");
        if (id == null) return false;
        String athleteId = id instanceof Number n ? String.valueOf(n.longValue()) : String.valueOf(id);
        return user.getStravaId().equals(athleteId);
    }

    public SyncStatus getSyncStatus(String userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        boolean connected = user.getStravaRefreshToken() != null && !user.getStravaRefreshToken().isBlank();
        return new SyncStatus(connected, user.getStravaLastSyncAt(), user.getCreatedAt());
    }

    /**
     * Fetch Strava streams for a session and build+store a FIT file.
     * Returns the updated session with fitFileId set.
     */
    public CompletedSession buildFitForSession(String sessionId, String userId) {
        CompletedSession session = sessionRepository.findById(sessionId)
                .filter(s -> userId.equals(s.getUserId()))
                .orElseThrow(() -> new ResourceNotFoundException("Session not found"));

        if (session.getStravaActivityId() == null) {
            throw new IllegalStateException("Session is not a Strava import");
        }
        if (session.getFitFileId() != null) {
            return session; // already has FIT
        }

        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        List<Map<String, Object>> laps = List.of();
        try {
            laps = stravaApiClient.fetchLaps(user, session.getStravaActivityId());
        } catch (RuntimeException lapEx) {
            log.warn("Failed to fetch laps for Strava activity {}: {}", session.getStravaActivityId(), lapEx.getMessage());
        }

        return buildAndStoreFit(session, user, laps);
    }

    /**
     * Fetch Strava streams, build a FIT binary, hand it to the storage layer, and update the session.
     */
    private CompletedSession buildAndStoreFit(CompletedSession session, User user, List<Map<String, Object>> laps) {
        Map<String, List<? extends Number>> streams =
                stravaApiClient.fetchStreams(user, session.getStravaActivityId());

        if (streams.isEmpty() || !streams.containsKey("time")) {
            throw new IllegalStateException("No stream data available for activity " + session.getStravaActivityId());
        }

        FitFileBuilder builder = new FitFileBuilder();
        byte[] fitBytes = builder.buildFromStreams(
                streams, session.getSportType(), session.getCompletedAt(),
                session.getTotalDurationSeconds(), session.getMovingTimeSeconds(),
                session.getAvgPower(), session.getAvgHR(),
                session.getAvgCadence(), session.getAvgSpeed(),
                laps);

        fitFileStore.store(session, fitBytes);
        return fitFileService.recomputeMetricsAfterFitChange(session);
    }

    public record SyncResult(
            int totalFetched,
            int newlyImported,
            int skippedDuplicates,
            int skippedErrors,
            List<CompletedSession> importedSessions) {
    }

    public record SyncStatus(
            boolean stravaConnected,
            LocalDateTime lastSyncAt,
            LocalDateTime memberSince) {
    }
}
