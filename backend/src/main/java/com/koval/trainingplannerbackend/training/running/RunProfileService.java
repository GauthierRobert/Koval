package com.koval.trainingplannerbackend.training.running;

import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import com.koval.trainingplannerbackend.training.history.fit.FitFileStore;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

/**
 * Loads a user's runs with their {@link RunProfile}. A profile is computed from the FIT file the
 * first time a run is analysed and stored on the session (only that field is written, so a
 * concurrent edit of the session is never overwritten); later requests read it back.
 */
@Service
public class RunProfileService {

    private static final Logger log = LoggerFactory.getLogger(RunProfileService.class);
    static final String RUNNING = "RUNNING";

    private final CompletedSessionRepository sessionRepository;
    private final FitFileStore fitFileStore;
    private final MongoTemplate mongoTemplate;

    public RunProfileService(CompletedSessionRepository sessionRepository, FitFileStore fitFileStore,
                             MongoTemplate mongoTemplate) {
        this.sessionRepository = sessionRepository;
        this.fitFileStore = fitFileStore;
        this.mongoTemplate = mongoTemplate;
    }

    /** One run and its profile; {@code profile} is null when the run has no readable FIT file. */
    public record ProfiledRun(CompletedSession session, RunProfile profile) {}

    /** The user's runs completed between the two days (inclusive), oldest first, with profiles. */
    public List<ProfiledRun> runs(String userId, LocalDate from, LocalDate to) {
        return sessionRepository.findByUserIdAndSportTypeAndCompletedAtBetween(
                        userId, RUNNING, from.atStartOfDay(), to.plusDays(1).atStartOfDay())
                .stream()
                .filter(s -> s.getCompletedAt() != null)
                .sorted((a, b) -> a.getCompletedAt().compareTo(b.getCompletedAt()))
                .map(s -> new ProfiledRun(s, ensureProfile(s)))
                .toList();
    }

    /**
     * The run's profile, computed from its FIT file and stored when missing or outdated; null when
     * the session is not a run or has no readable FIT file.
     */
    public RunProfile profileOf(CompletedSession session) {
        if (session == null || !RUNNING.equalsIgnoreCase(session.getSportType())) return null;
        return ensureProfile(session);
    }

    private RunProfile ensureProfile(CompletedSession session) {
        RunProfile existing = session.getRunProfile();
        if (existing != null && existing.isCurrent()) return existing;
        if (session.getFitFileId() == null && session.getFitGcsObject() == null) return null;

        RunProfile computed = computeFromFit(session);
        if (computed == null) return null; // FIT unreadable right now: retry on a later request
        session.setRunProfile(computed);
        mongoTemplate.updateFirst(Query.query(Criteria.where("_id").is(session.getId())),
                Update.update("runProfile", computed), CompletedSession.class);
        return computed;
    }

    private RunProfile computeFromFit(CompletedSession session) {
        try {
            Optional<byte[]> bytes = fitFileStore.read(session);
            return bytes.map(b -> RunProfileCalculator.compute(FitRunExtractor.extract(b))).orElse(null);
        } catch (Exception e) {
            log.warn("Failed to compute run profile for session {}: {}", session.getId(), e.getMessage());
            return null;
        }
    }
}
