package com.koval.trainingplannerbackend.integration.strava;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import com.koval.trainingplannerbackend.training.history.fit.FitFileStore;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClientException;

import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Uploads rides recorded in Koval (home-trainer sessions) to the athlete's Strava account.
 *
 * <p>The FIT file stored with the session is sent to Strava's upload API with
 * {@code external_id = koval-<sessionId>.fit}. Strava processes it in a few seconds; the
 * activity id is then stored on the session ({@code stravaActivityId}), which is also what
 * stops the Strava webhook from importing the ride back as a duplicate. If processing takes
 * longer than the short wait here, {@link #claimUploadedActivity} links it when the webhook
 * (or a manual import) sees the activity.
 */
@Service
public class StravaUploadService {

    private static final Logger log = LoggerFactory.getLogger(StravaUploadService.class);
    static final String EXTERNAL_ID_PREFIX = "koval-";
    private static final String EXTERNAL_ID_SUFFIX = ".fit";
    private static final String DESCRIPTION = "Home-trainer ride recorded with Koval";
    private static final Pattern DUPLICATE_OF = Pattern.compile("duplicate of .*?(\\d{3,})");
    private static final int POLL_ATTEMPTS = 6;
    private static final long POLL_INTERVAL_MS = 2000;

    public enum Status {
        /** Strava accepted and processed the ride: it is on the athlete's feed. */
        UPLOADED,
        /** Strava accepted the ride and is still processing it; the webhook will link it. */
        PROCESSING,
        /** The ride was already on Strava (uploaded before, or a duplicate Strava detected). */
        ALREADY_ON_STRAVA,
        /** Strava is not linked to this account. */
        NOT_CONNECTED,
        /** Strava is linked without upload permission: the athlete must reconnect Strava. */
        RECONNECT_REQUIRED,
        /** The session has no FIT file to upload. */
        NO_FIT,
        /** Strava rejected or failed to process the file. */
        FAILED
    }

    public record UploadResult(Status status, String stravaActivityId) {
        static UploadResult of(Status status) {
            return new UploadResult(status, null);
        }
    }

    private final StravaApiClient stravaApiClient;
    private final CompletedSessionRepository sessionRepository;
    private final UserRepository userRepository;
    private final FitFileStore fitFileStore;

    public StravaUploadService(StravaApiClient stravaApiClient,
                               CompletedSessionRepository sessionRepository,
                               UserRepository userRepository,
                               FitFileStore fitFileStore) {
        this.stravaApiClient = stravaApiClient;
        this.sessionRepository = sessionRepository;
        this.userRepository = userRepository;
        this.fitFileStore = fitFileStore;
    }

    /** Uploads one of the caller's sessions to Strava. Safe to call twice: never uploads twice. */
    public UploadResult upload(String sessionId, String userId) {
        CompletedSession session = sessionRepository.findByIdAndUserId(sessionId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Session", sessionId));
        if (session.getStravaActivityId() != null) {
            return new UploadResult(Status.ALREADY_ON_STRAVA, session.getStravaActivityId());
        }
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User", userId));
        if (user.getStravaRefreshToken() == null || user.getStravaRefreshToken().isBlank()) {
            return UploadResult.of(Status.NOT_CONNECTED);
        }
        Optional<byte[]> fit = fitFileStore.read(session);
        if (fit.isEmpty()) return UploadResult.of(Status.NO_FIT);

        Map<String, Object> upload;
        try {
            upload = stravaApiClient.uploadFit(user, fit.get(), session.getTitle(), DESCRIPTION,
                    externalIdFor(sessionId), true);
        } catch (HttpClientErrorException.Unauthorized | HttpClientErrorException.Forbidden e) {
            log.info("Strava upload refused for user {} (missing activity:write?): {}", userId, e.getStatusCode());
            return UploadResult.of(Status.RECONNECT_REQUIRED);
        } catch (RestClientException e) {
            log.warn("Strava upload failed for session {}: {}", sessionId, e.getMessage());
            return UploadResult.of(Status.FAILED);
        }
        return awaitProcessing(user, session, upload);
    }

    /**
     * When a Strava activity is one Koval uploaded (its {@code external_id} names one of the
     * user's sessions), links it to that session and returns true: the caller must not import it.
     */
    public boolean claimUploadedActivity(String userId, Map<String, Object> activity) {
        Optional<String> sessionId = sessionIdFromExternalId(activity.get("external_id"));
        if (sessionId.isEmpty()) return false;
        Optional<CompletedSession> session = sessionRepository.findByIdAndUserId(sessionId.get(), userId);
        if (session.isEmpty()) return false; // deleted in Koval since: import it as any other ride
        Object id = activity.get("id");
        if (id != null) link(session.get(), id instanceof Number n ? String.valueOf(n.longValue()) : String.valueOf(id));
        return true;
    }

    static String externalIdFor(String sessionId) {
        return EXTERNAL_ID_PREFIX + sessionId + EXTERNAL_ID_SUFFIX;
    }

    static Optional<String> sessionIdFromExternalId(Object externalId) {
        if (!(externalId instanceof String s) || !s.startsWith(EXTERNAL_ID_PREFIX)) return Optional.empty();
        String id = s.substring(EXTERNAL_ID_PREFIX.length());
        if (id.endsWith(EXTERNAL_ID_SUFFIX)) id = id.substring(0, id.length() - EXTERNAL_ID_SUFFIX.length());
        return id.isBlank() ? Optional.empty() : Optional.of(id);
    }

    /** Strava reports duplicates as "… duplicate of <a href='…/activities/123'>123</a>". */
    static Optional<String> duplicateActivityId(Object error) {
        if (!(error instanceof String s)) return Optional.empty();
        Matcher m = DUPLICATE_OF.matcher(s);
        return m.find() ? Optional.of(m.group(1)) : Optional.empty();
    }

    /** Polls the upload briefly (Strava usually needs a few seconds) to link the new activity. */
    private UploadResult awaitProcessing(User user, CompletedSession session, Map<String, Object> upload) {
        Object uploadId = upload.get("id_str") != null ? upload.get("id_str") : upload.get("id");
        for (int attempt = 0; ; attempt++) {
            Optional<UploadResult> done = interpret(session, upload);
            if (done.isPresent()) return done.get();
            if (uploadId == null || attempt >= POLL_ATTEMPTS) break;
            try {
                Thread.sleep(POLL_INTERVAL_MS);
                upload = stravaApiClient.fetchUpload(user, String.valueOf(uploadId));
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                break;
            } catch (RestClientException e) {
                log.debug("Strava upload {} status check failed: {}", uploadId, e.getMessage());
                break;
            }
        }
        return UploadResult.of(Status.PROCESSING);
    }

    private Optional<UploadResult> interpret(CompletedSession session, Map<String, Object> upload) {
        Object activityId = upload.get("activity_id");
        if (activityId instanceof Number n) {
            String id = String.valueOf(n.longValue());
            return Optional.of(new UploadResult(link(session, id) ? Status.UPLOADED : Status.ALREADY_ON_STRAVA, id));
        }
        Object error = upload.get("error");
        if (error != null) {
            Optional<String> duplicate = duplicateActivityId(error);
            if (duplicate.isPresent()) {
                link(session, duplicate.get());
                return Optional.of(new UploadResult(Status.ALREADY_ON_STRAVA, duplicate.get()));
            }
            log.warn("Strava could not process the upload of session {}: {}", session.getId(), error);
            return Optional.of(UploadResult.of(Status.FAILED));
        }
        return Optional.empty();
    }

    /** Stores the Strava id on the session; false when another session already holds it. */
    private boolean link(CompletedSession session, String stravaActivityId) {
        // Re-read: the webhook may have linked it meanwhile, and saving a stale copy would
        // overwrite metrics written since.
        CompletedSession fresh = sessionRepository.findById(session.getId()).orElse(session);
        if (stravaActivityId.equals(fresh.getStravaActivityId())) return true;
        if (fresh.getStravaActivityId() != null) return false;
        if (sessionRepository.existsByStravaActivityId(stravaActivityId)) return false;
        fresh.setStravaActivityId(stravaActivityId);
        try {
            sessionRepository.save(fresh);
            return true;
        } catch (DuplicateKeyException e) {
            log.info("Strava activity {} was linked concurrently", stravaActivityId);
            return false;
        }
    }
}
