package com.koval.trainingplannerbackend.training.history;

import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.coach.CoachService;
import com.koval.trainingplannerbackend.training.history.fit.FitFileStore;
import com.koval.trainingplannerbackend.training.metrics.NormalizedSpeedService;
import com.koval.trainingplannerbackend.training.model.SportType;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.InputStream;
import java.util.Optional;
import java.util.OptionalDouble;
import java.util.concurrent.Semaphore;

/**
 * Owns the lifecycle of FIT files attached to completed sessions: storage
 * (delegated to {@link FitFileStore}), access checks, and the metric refresh
 * that must follow any FIT change.
 */
@Service
public class SessionFitFileService {

    private static final Logger log = LoggerFactory.getLogger(SessionFitFileService.class);

    /**
     * Uploads processed at once in this instance: each holds the whole file (up to the 25 MB
     * multipart limit) and its parsed records on a 256 MB heap. Others wait their turn (virtual
     * threads, so waiting is cheap); per-user upload limits live in RateLimitRules.
     */
    static final int MAX_CONCURRENT_UPLOADS = 3;
    private final Semaphore uploadPermits = new Semaphore(MAX_CONCURRENT_UPLOADS);

    private final CompletedSessionRepository repository;
    private final FitFileStore fitFileStore;
    private final AnalyticsService analyticsService;
    private final NormalizedSpeedService normalizedSpeedService;
    private final UserRepository userRepository;
    private final CoachService coachService;

    public SessionFitFileService(CompletedSessionRepository repository,
                                 FitFileStore fitFileStore,
                                 AnalyticsService analyticsService,
                                 NormalizedSpeedService normalizedSpeedService,
                                 UserRepository userRepository,
                                 CoachService coachService) {
        this.repository = repository;
        this.fitFileStore = fitFileStore;
        this.analyticsService = analyticsService;
        this.normalizedSpeedService = normalizedSpeedService;
        this.userRepository = userRepository;
        this.coachService = coachService;
    }

    /** FIT file binary data plus a suggested download filename. */
    public record FitFileResult(byte[] data, String filename) {}

    /**
     * Upload a FIT file and attach it to an existing session, replacing any previously attached file.
     * Returns {@code null} when the session is not found or not owned by the user.
     */
    public CompletedSession uploadFitFile(String sessionId, String userId, InputStream data) throws IOException {
        CompletedSession session = repository.findById(sessionId)
                .filter(s -> userId.equals(s.getUserId()))
                .orElse(null);
        if (session == null) return null;

        try {
            uploadPermits.acquire();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException("Interrupted while waiting to process the FIT upload", e);
        }
        try {
            byte[] bytes = data.readAllBytes();
            fitFileStore.store(session, bytes);
            return recomputeMetricsAfterFitChange(session, bytes);
        } finally {
            uploadPermits.release();
        }
    }

    /**
     * After a FIT file has been attached to a session, recompute its normalized speed
     * (NGP for running, NSS for swimming) and resulting TSS/IF, then refresh user load.
     * Caller is responsible for setting the storage pointers on the session before invoking.
     */
    public CompletedSession recomputeMetricsAfterFitChange(CompletedSession session) {
        return recomputeMetrics(session, null);
    }

    /**
     * Same as {@link #recomputeMetricsAfterFitChange(CompletedSession)} right after
     * {@code fitFileStore.store(session, storedBytes)}: the metrics are computed from
     * {@code storedBytes} instead of reading the file back from storage. When the store attached
     * no copy to the session (no storage pointer set), nothing is read back either, as before.
     */
    public CompletedSession recomputeMetricsAfterFitChange(CompletedSession session, byte[] storedBytes) {
        boolean stored = session.getFitFileId() != null || session.getFitGcsObject() != null;
        return recomputeMetrics(session, stored ? Optional.ofNullable(storedBytes) : Optional.empty());
    }

    /** @param fit the FIT content to use, or null to read it from storage. */
    private CompletedSession recomputeMetrics(CompletedSession session, Optional<byte[]> fit) {
        refreshNormalizedSpeedAndMetrics(session, fit);
        // The stored curve (or its "no power data" marker) belongs to the previous FIT.
        session.setPowerCurve(null);
        session.setRunProfile(null);
        session.setRideProfile(null);
        CompletedSession saved = repository.save(session);
        if (saved.getUserId() != null) {
            analyticsService.recomputeAndSaveUserLoad(saved.getUserId());
        }
        return saved;
    }

    /**
     * Download the FIT file attached to a session, accessible by the session owner or their coach.
     * Returns empty when the session is missing, has no FIT file, or the requester lacks access.
     */
    public Optional<FitFileResult> downloadFitFile(String sessionId, String userId) {
        // Only the owner and the FIT pointers are needed (and FitFileStore.read reads nothing else).
        return repository.findFitPointersById(sessionId)
                .filter(s -> userId.equals(s.getUserId()) || isCoachOfOwner(userId, s.getUserId()))
                .flatMap(s -> fitFileStore.read(s)
                        .map(bytes -> new FitFileResult(bytes, s.getId() + ".fit")));
    }

    /**
     * Delete the FIT file attached to a session from every backend that holds a copy.
     * Logs and swallows failures so cleanup paths don't fail loudly. Mutates the session's
     * pointer fields but does NOT save — the caller is expected to be in the middle of a
     * larger update (delete session, replace FIT, etc).
     */
    public void deleteFitFileQuietly(CompletedSession session) {
        if (session == null) return;
        fitFileStore.delete(session);
    }

    private void refreshNormalizedSpeedAndMetrics(CompletedSession session, Optional<byte[]> fit) {
        SportType sport = SportType.fromString(session.getSportType());
        if (sport == SportType.CYCLING || sport == SportType.BRICK) {
            OptionalDouble np = fit == null
                    ? normalizedSpeedService.computeNormalizedPowerFromFit(session, sport)
                    : normalizedSpeedService.computeNormalizedPowerFromFit(fit.orElse(null), sport);
            np.ifPresent(session::setNormalizedPower);
        }
        if (sport != SportType.CYCLING) {
            OptionalDouble normalizedSpeed = fit == null
                    ? normalizedSpeedService.computeFromFit(session, sport)
                    : normalizedSpeedService.computeFromFit(fit.orElse(null), sport);
            normalizedSpeed.ifPresent(session::setNormalizedSpeed);
        }
        // Force IF/TSS recompute against the freshly-derived NP/NGP/NSS — the
        // previously persisted values were based on raw averages and would
        // otherwise survive the FIT upload.
        session.setTss(null);
        session.setIntensityFactor(null);
        session.setTssFromRpe(null);
        session.setTssSource(null);
        userRepository.findById(session.getUserId())
                .ifPresent(user -> analyticsService.computeAndAttachMetrics(session, user));
    }

    private boolean isCoachOfOwner(String coachId, String athleteId) {
        try {
            return coachService.isCoachOfAthlete(coachId, athleteId);
        } catch (IllegalArgumentException | IllegalStateException e) {
            return false;
        }
    }
}
