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
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.Semaphore;

/**
 * Loads a user's runs with their {@link RunProfile}. A profile is computed from the FIT file the
 * first time a run is analysed and stored on the session (only that field is written, so a
 * concurrent edit of the session is never overwritten); later requests read it back.
 */
@Service
public class RunProfileService {

    private static final Logger log = LoggerFactory.getLogger(RunProfileService.class);
    static final String RUNNING = "RUNNING";
    /**
     * Profiles computed at once across the whole instance: each one holds a downloaded FIT file and
     * its parsed records in memory, so concurrent requests share these permits.
     */
    static final int MAX_PARALLEL_COMPUTATIONS = 4;
    private final Semaphore fitPermits = new Semaphore(MAX_PARALLEL_COMPUTATIONS);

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
        // Projected and sorted by the database; the sessions are never saved.
        List<CompletedSession> sessions = sessionRepository.findRunProfileInputs(
                        userId, RUNNING, from.atStartOfDay(), to.plusDays(1).atStartOfDay())
                .stream()
                .filter(s -> s.getCompletedAt() != null)
                .toList();
        List<RunProfile> profiles = ensureProfiles(sessions);
        List<ProfiledRun> runs = new ArrayList<>(sessions.size());
        for (int i = 0; i < sessions.size(); i++) {
            runs.add(new ProfiledRun(sessions.get(i), profiles.get(i)));
        }
        return runs;
    }

    /**
     * {@link #profileOf} for many sessions at once, the missing profiles computed in parallel.
     * Keyed by session instance; a value is null where {@link #profileOf} returns null.
     */
    public Map<CompletedSession, RunProfile> profilesOf(Collection<CompletedSession> sessions) {
        List<CompletedSession> runs = sessions.stream()
                .filter(s -> s != null && RUNNING.equalsIgnoreCase(s.getSportType()))
                .toList();
        List<RunProfile> profiles = ensureProfiles(runs);
        Map<CompletedSession, RunProfile> bySession = new IdentityHashMap<>();
        for (CompletedSession s : sessions) bySession.put(s, null);
        for (int i = 0; i < runs.size(); i++) bySession.put(runs.get(i), profiles.get(i));
        return bySession;
    }

    /**
     * Like {@link #profilesOf} but never reads a FIT file: a run gets its stored profile when it is
     * current, null otherwise (see {@link RunProfileBackfill} to compute the missing ones).
     */
    public Map<CompletedSession, RunProfile> storedProfilesOf(Collection<CompletedSession> sessions) {
        Map<CompletedSession, RunProfile> bySession = new IdentityHashMap<>();
        for (CompletedSession s : sessions) {
            RunProfile stored = s == null || !RUNNING.equalsIgnoreCase(s.getSportType()) ? null : s.getRunProfile();
            bySession.put(s, stored != null && stored.isCurrent() ? stored : null);
        }
        return bySession;
    }

    /**
     * The run's profile, computed from its FIT file and stored when missing or outdated; null when
     * the session is not a run or has no readable FIT file.
     */
    public RunProfile profileOf(CompletedSession session) {
        if (session == null || !RUNNING.equalsIgnoreCase(session.getSportType())) return null;
        return ensureProfile(session);
    }

    /**
     * {@link #ensureProfile} for each session, in the same order. Profiles that must be computed
     * from a FIT file are computed in parallel (at most {@link #MAX_PARALLEL_COMPUTATIONS} at once
     * in the instance); a failure is rethrown for the first failing session in list order.
     */
    private List<RunProfile> ensureProfiles(List<CompletedSession> sessions) {
        List<Integer> toCompute = new ArrayList<>();
        for (int i = 0; i < sessions.size(); i++) {
            if (needsComputation(sessions.get(i))) toCompute.add(i);
        }
        if (toCompute.size() <= 1) {
            return sessions.stream().map(this::ensureProfile).toList();
        }
        List<RunProfile> profiles = new ArrayList<>(sessions.size());
        Map<Integer, Future<RunProfile>> futures = new HashMap<>();
        try (ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor()) {
            for (int i : toCompute) {
                CompletedSession session = sessions.get(i);
                futures.put(i, executor.submit(() -> ensureProfile(session)));
            }
            for (int i = 0; i < sessions.size(); i++) {
                Future<RunProfile> future = futures.get(i);
                profiles.add(future == null ? ensureProfile(sessions.get(i)) : await(future));
            }
        }
        return profiles;
    }

    private static RunProfile await(Future<RunProfile> future) {
        try {
            return future.get();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Interrupted while computing run profiles", e);
        } catch (ExecutionException e) {
            if (e.getCause() instanceof RuntimeException re) throw re;
            if (e.getCause() instanceof Error err) throw err;
            throw new IllegalStateException(e.getCause());
        }
    }

    /** Whether {@link #ensureProfile} would read the FIT file. */
    static boolean needsComputation(CompletedSession session) {
        RunProfile existing = session.getRunProfile();
        if (existing != null && existing.isCurrent()) return false;
        return hasFit(session);
    }

    private static boolean hasFit(CompletedSession session) {
        return session.getFitFileId() != null || session.getFitGcsObject() != null;
    }

    private RunProfile ensureProfile(CompletedSession session) {
        RunProfile existing = session.getRunProfile();
        if (existing != null && existing.isCurrent()) return existing;
        if (!hasFit(session)) return null;

        RunProfile computed = computeFromFit(session);
        if (computed == null) return null; // FIT unreadable right now: retry on a later request
        session.setRunProfile(computed);
        mongoTemplate.updateFirst(Query.query(Criteria.where("_id").is(session.getId())),
                Update.update("runProfile", computed), CompletedSession.class);
        return computed;
    }

    private RunProfile computeFromFit(CompletedSession session) {
        try {
            fitPermits.acquire();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return null;
        }
        try {
            Optional<byte[]> bytes = fitFileStore.read(session);
            return bytes.map(b -> RunProfileCalculator.compute(FitRunExtractor.extract(b))).orElse(null);
        } catch (Exception e) {
            log.warn("Failed to compute run profile for session {}: {}", session.getId(), e.getMessage());
            return null;
        } finally {
            fitPermits.release();
        }
    }
}
