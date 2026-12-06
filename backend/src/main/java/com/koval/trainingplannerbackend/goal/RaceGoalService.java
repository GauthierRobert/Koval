package com.koval.trainingplannerbackend.goal;

import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.race.Race;
import com.koval.trainingplannerbackend.race.RaceService;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Objects;

@Service
public class RaceGoalService {

    private final RaceGoalRepository repository;
    private final RaceService raceService;
    private final CompletedSessionRepository sessionRepository;

    public RaceGoalService(RaceGoalRepository repository, RaceService raceService,
                           CompletedSessionRepository sessionRepository) {
        this.repository = repository;
        this.raceService = raceService;
        this.sessionRepository = sessionRepository;
    }

    /** Goals of an athlete, soonest first; goals without any date (race or target) come last. */
    public List<RaceGoalResponse> getGoalsForAthlete(String athleteId) {
        Map<String, String> sessionByRace = raceEffortSessionsByRaceId(athleteId);
        return repository.findByAthleteId(athleteId).stream()
                .map(goal -> toResponse(goal, sessionByRace))
                .sorted(Comparator.comparing(RaceGoalResponse::date,
                        Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();
    }

    public RaceGoal createGoal(String athleteId, RaceGoal goal) {
        requireLinkableRace(athleteId, goal.getRaceId(), null);
        // Never honour a client-supplied id on create: save() would overwrite that document,
        // possibly another athlete's goal.
        goal.setId(null);
        goal.setAthleteId(athleteId);
        goal.setCreatedAt(LocalDateTime.now());
        return repository.save(goal);
    }

    public RaceGoal updateGoal(String id, String athleteId, RaceGoal update) {
        RaceGoal existing = loadOwned(id, athleteId);
        requireLinkableRace(athleteId, update.getRaceId(), id);
        update.setId(id);
        update.setAthleteId(athleteId);
        update.setCreatedAt(existing.getCreatedAt());
        return repository.save(update);
    }

    public void deleteGoal(String id, String athleteId) {
        loadOwned(id, athleteId);
        repository.deleteById(id);
    }

    /** Get a single race goal by id, scoped to the owning athlete. */
    public RaceGoalResponse getGoal(String id, String athleteId) {
        return toResponse(loadOwned(id, athleteId), raceEffortSessionsByRaceId(athleteId));
    }

    /** Links a goal to a catalog race; the race must exist and not already be another of the athlete's goals. */
    public RaceGoal linkToRace(String goalId, String athleteId, String raceId) {
        RaceGoal goal = loadOwned(goalId, athleteId);
        if (raceId == null || raceId.isBlank()) {
            throw new ValidationException("A race id is required", "RACE_ID_REQUIRED");
        }
        requireLinkableRace(athleteId, raceId, goalId);
        goal.setRaceId(raceId);
        return repository.save(goal);
    }

    private RaceGoal loadOwned(String id, String athleteId) {
        RaceGoal goal = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Goal not found"));
        if (!goal.getAthleteId().equals(athleteId)) {
            throw new ForbiddenOperationException("Not authorized");
        }
        return goal;
    }

    /**
     * A goal may reference a race only if the race exists and no other goal of the athlete
     * already references it. {@code goalId} is the goal being changed (null on create).
     */
    private void requireLinkableRace(String athleteId, String raceId, String goalId) {
        if (raceId == null || raceId.isBlank()) return;
        if (loadRaceQuietly(raceId) == null) {
            throw new ResourceNotFoundException("Race not found");
        }
        boolean duplicate = goalId == null
                ? repository.existsByAthleteIdAndRaceId(athleteId, raceId)
                : repository.existsByAthleteIdAndRaceIdAndIdNot(athleteId, raceId, goalId);
        if (duplicate) {
            throw new ValidationException("This race is already in your goals", "DUPLICATE_RACE_GOAL");
        }
    }

    /**
     * Races the athlete has set as goals whose scheduledDate matches {@code date}.
     * Used by session classification to surface a "Mark as race?" prompt on race day.
     */
    public List<Race> findRacesForAthleteOnDate(String athleteId, LocalDate date) {
        String iso = date.toString();
        return repository.findByAthleteId(athleteId).stream()
                .map(RaceGoal::getRaceId)
                .filter(Objects::nonNull)
                .map(this::loadRaceQuietly)
                .filter(Objects::nonNull)
                .filter(r -> iso.equals(r.getScheduledDate()))
                .toList();
    }

    /** True iff the athlete has set this race as a goal (used to authorize classification). */
    public boolean isRaceInGoals(String athleteId, String raceId) {
        return repository.existsByAthleteIdAndRaceId(athleteId, raceId);
    }

    /**
     * The race the athlete has set as a goal, or {@code null} if absent / not one of their goals.
     * Used by session classification to derive a session title from the event on RACE classification.
     */
    public Race findGoalRace(String athleteId, String raceId) {
        if (raceId == null || raceId.isBlank() || !isRaceInGoals(athleteId, raceId)) return null;
        return loadRaceQuietly(raceId);
    }

    private Race loadRaceQuietly(String raceId) {
        try {
            return raceService.getRaceById(raceId);
        } catch (NoSuchElementException e) {
            return null;
        }
    }

    /**
     * The goal as the API returns it, with its race embedded: the goal's date is the race's
     * scheduledDate, so a response without the race shows a goal without a date.
     */
    public RaceGoalResponse toResponse(RaceGoal goal) {
        return toResponse(goal, raceEffortSessionsByRaceId(goal.getAthleteId()));
    }

    private RaceGoalResponse toResponse(RaceGoal goal, Map<String, String> sessionByRace) {
        Race race = null;
        String linkedSessionId = null;
        if (goal.getRaceId() != null) {
            try {
                race = raceService.getRaceById(goal.getRaceId());
            } catch (NoSuchElementException ignored) {}
            linkedSessionId = sessionByRace.get(goal.getRaceId());
        }
        return RaceGoalResponse.from(goal, race, linkedSessionId);
    }

    /**
     * Maps each race the athlete classified a session against (raceRole=RACE) to that session's id.
     * When a race day spans multiple race-effort sessions (e.g. a triathlon chain), the earliest wins.
     */
    private Map<String, String> raceEffortSessionsByRaceId(String athleteId) {
        Map<String, String> byRace = new HashMap<>();
        sessionRepository.findRaceEffortsByUserId(athleteId).stream()
                .filter(s -> s.getRaceId() != null)
                .sorted(Comparator.comparing(CompletedSession::getCompletedAt,
                        Comparator.nullsLast(Comparator.naturalOrder())))
                .forEach(s -> byRace.putIfAbsent(s.getRaceId(), s.getId()));
        return byRace;
    }
}
