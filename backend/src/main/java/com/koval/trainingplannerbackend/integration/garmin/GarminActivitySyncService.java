package com.koval.trainingplannerbackend.integration.garmin;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import com.koval.trainingplannerbackend.training.history.SessionFitFileService;
import com.koval.trainingplannerbackend.integration.activity.ActivityImporter;
import com.koval.trainingplannerbackend.integration.activity.ActivityProvider;
import com.koval.trainingplannerbackend.training.history.fit.FitFileStore;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.Optional;

/**
 * Imports Garmin activities delivered by push notifications.
 *
 * <p>Garmin sends two feeds for one activity, in no guaranteed order: {@code activities} (the
 * JSON summary) and {@code activityFiles} (a {@code callbackURL} to the FIT file). The summary
 * creates the session; the file is attached to it, or creates it when it arrives first. The
 * unique {@code garminActivityId} index settles the race when both arrive together.
 */
@Service
public class GarminActivitySyncService {

    private static final Logger log = LoggerFactory.getLogger(GarminActivitySyncService.class);
    private static final int BACKFILL_LOOKBACK_DAYS = 30;

    private final GarminOAuthService oauthService;
    private final GarminApiClient apiClient;
    private final GarminActivityMapper mapper = new GarminActivityMapper();
    private final CompletedSessionRepository sessionRepository;
    private final ActivityImporter importer;
    private final SessionFitFileService fitFileService;
    private final FitFileStore fitFileStore;
    private final UserRepository userRepository;

    public GarminActivitySyncService(GarminOAuthService oauthService,
                                     GarminApiClient apiClient,
                                     CompletedSessionRepository sessionRepository,
                                     ActivityImporter importer,
                                     SessionFitFileService fitFileService,
                                     FitFileStore fitFileStore,
                                     UserRepository userRepository) {
        this.oauthService = oauthService;
        this.apiClient = apiClient;
        this.sessionRepository = sessionRepository;
        this.importer = importer;
        this.fitFileService = fitFileService;
        this.fitFileStore = fitFileStore;
        this.userRepository = userRepository;
    }

    /**
     * Asks Garmin to re-push the last {@value #BACKFILL_LOOKBACK_DAYS} days of activities. The
     * activities arrive later through the webhook; nothing is imported synchronously.
     */
    public BackfillResult requestHistoryBackfill(String userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));
        if (!GarminOAuthService.isConnected(user)) {
            throw new IllegalStateException("Garmin is not connected for this user");
        }
        Instant now = Instant.now();
        boolean accepted = apiClient.requestActivityBackfill(oauthService.ensureValidToken(user),
                now.minus(BACKFILL_LOOKBACK_DAYS, ChronoUnit.DAYS).getEpochSecond(), now.getEpochSecond());
        if (accepted) {
            user.setGarminLastSyncAt(LocalDateTime.now());
            userRepository.save(user);
        }
        return new BackfillResult(accepted);
    }

    /** Handles one entry of an {@code activities} push. Skips activities already imported. */
    public void importActivitySummary(User user, Map<String, Object> activity) {
        String activityId = activityId(activity);
        if (activityId == null || sessionRepository.existsByGarminActivityId(activityId)) return;
        try {
            importer.saveOrMerge(user.getId(), mapper.map(activity), ActivityProvider.GARMIN, true);
            log.info("Imported Garmin activity {} for user {}", activityId, user.getId());
        } catch (DuplicateKeyException e) {
            log.debug("Garmin activity {} imported concurrently", activityId);
        }
    }

    /**
     * Handles one entry of an {@code activityFiles} push: downloads the FIT file and attaches it
     * to the activity's session (creating the session from the file entry when needed).
     */
    public void importActivityFile(User user, Map<String, Object> file) {
        String activityId = activityId(file);
        Object fileType = file.get("fileType");
        if (activityId == null || (fileType != null && !"FIT".equalsIgnoreCase(String.valueOf(fileType)))) {
            return;
        }
        // The file would be dropped anyway when the activity's session belongs to another account
        // or already has a FIT: skip the download.
        Optional<CompletedSession> known = sessionRepository.findByGarminActivityId(activityId);
        if (known.isPresent() && (!user.getId().equals(known.get().getUserId()) || hasFit(known.get()))) return;

        Optional<byte[]> fit = apiClient.downloadActivityFile(
                oauthService.ensureValidToken(user), String.valueOf(file.get("callbackURL")));
        if (fit.isEmpty()) return;

        CompletedSession session = findOrCreateSession(user, activityId, file);
        if (session == null || hasFit(session)) return;
        try {
            fitFileStore.store(session, fit.get());
            fitFileService.recomputeMetricsAfterFitChange(session, fit.get());
        } catch (RuntimeException e) {
            log.warn("Failed to store FIT for Garmin activity {}: {}", activityId, e.getMessage());
        }
    }

    private CompletedSession findOrCreateSession(User user, String activityId, Map<String, Object> entry) {
        Optional<CompletedSession> existing = sessionRepository.findByGarminActivityId(activityId);
        if (existing.isPresent()) {
            return user.getId().equals(existing.get().getUserId()) ? existing.get() : null;
        }
        try {
            return importer.saveOrMerge(user.getId(), mapper.map(entry), ActivityProvider.GARMIN, true).session();
        } catch (DuplicateKeyException e) {
            return sessionRepository.findByGarminActivityId(activityId).orElse(null);
        }
    }

    private static boolean hasFit(CompletedSession session) {
        return session.getFitFileId() != null || session.getFitGcsObject() != null;
    }

    private static String activityId(Map<String, Object> entry) {
        Object id = entry.get("activityId");
        if (id == null) id = entry.get("summaryId");
        if (id == null) return null;
        String value = String.valueOf(id);
        return value.matches("[A-Za-z0-9_-]{1,64}") ? value : null;
    }

    public record BackfillResult(boolean accepted) {}
}
