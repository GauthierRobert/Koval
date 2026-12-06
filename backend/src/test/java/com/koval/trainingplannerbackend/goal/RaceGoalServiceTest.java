package com.koval.trainingplannerbackend.goal;

import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.race.Race;
import com.koval.trainingplannerbackend.race.RaceService;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class RaceGoalServiceTest {

    private static final String ATHLETE = "athlete-1";
    private static final String OTHER = "athlete-2";

    @Mock private RaceGoalRepository repository;
    @Mock private RaceService raceService;
    @Mock private CompletedSessionRepository sessionRepository;

    private RaceGoalService service;

    @BeforeEach
    void setUp() {
        service = new RaceGoalService(repository, raceService, sessionRepository);
        lenient().when(repository.save(any(RaceGoal.class))).thenAnswer(inv -> inv.getArgument(0));
        lenient().when(sessionRepository.findRaceEffortsByUserId(anyString())).thenReturn(List.of());
        // Every race exists unless a test says otherwise.
        lenient().when(raceService.getRaceById(anyString()))
                .thenAnswer(inv -> race(inv.getArgument(0), "2026-06-01"));
    }

    @Test
    void createGoal_givenUnknownRace_throwsNotFound() {
        when(raceService.getRaceById("missing")).thenThrow(new NoSuchElementException("Race not found"));

        assertThatThrownBy(() -> service.createGoal(ATHLETE, goal(null, null, "missing")))
                .isInstanceOf(ResourceNotFoundException.class);
        verify(repository, never()).save(any());
    }

    @Test
    void updateGoal_givenRaceAlreadyInAnotherGoal_throwsValidation() {
        when(repository.findById("g1")).thenReturn(Optional.of(goal("g1", ATHLETE, null)));
        when(repository.existsByAthleteIdAndRaceIdAndIdNot(ATHLETE, "race-2", "g1")).thenReturn(true);

        assertThatThrownBy(() -> service.updateGoal("g1", ATHLETE, goal(null, null, "race-2")))
                .isInstanceOf(ValidationException.class);
        verify(repository, never()).save(any());
    }

    @Test
    void linkToRace_givenRaceAlreadyInAnotherGoal_throwsValidation() {
        when(repository.findById("g1")).thenReturn(Optional.of(goal("g1", ATHLETE, null)));
        when(repository.existsByAthleteIdAndRaceIdAndIdNot(ATHLETE, "race-2", "g1")).thenReturn(true);

        assertThatThrownBy(() -> service.linkToRace("g1", ATHLETE, "race-2"))
                .isInstanceOf(ValidationException.class);
        verify(repository, never()).save(any());
    }

    private static RaceGoal goal(String id, String athleteId, String raceId) {
        RaceGoal g = new RaceGoal();
        g.setId(id);
        g.setAthleteId(athleteId);
        g.setTitle("Goal " + id);
        g.setRaceId(raceId);
        return g;
    }

    private static Race race(String id, String date) {
        Race r = new Race();
        r.setId(id);
        r.setScheduledDate(date);
        return r;
    }

    private static CompletedSession raceEffort(String id, String raceId, LocalDateTime completedAt) {
        CompletedSession s = new CompletedSession();
        s.setId(id);
        s.setRaceId(raceId);
        s.setCompletedAt(completedAt);
        return s;
    }

    // --- create ---

    @Test
    void createGoal_givenClientSuppliedIdAndAthlete_ignoresIdAndForcesCaller() {
        RaceGoal input = goal("someone-elses-goal", OTHER, null);

        RaceGoal saved = service.createGoal(ATHLETE, input);

        assertThat(saved.getId()).isNull();
        assertThat(saved.getAthleteId()).isEqualTo(ATHLETE);
        assertThat(saved.getCreatedAt()).isNotNull();
        verify(repository, never()).existsByAthleteIdAndRaceId(anyString(), anyString());
    }

    @Test
    void createGoal_givenRaceAlreadyInGoals_throwsValidation() {
        when(repository.existsByAthleteIdAndRaceId(ATHLETE, "race-1")).thenReturn(true);

        assertThatThrownBy(() -> service.createGoal(ATHLETE, goal(null, null, "race-1")))
                .isInstanceOf(ValidationException.class);
        verify(repository, never()).save(any());
    }

    @Test
    void createGoal_givenNewRace_savesWithRaceId() {
        when(repository.existsByAthleteIdAndRaceId(ATHLETE, "race-1")).thenReturn(false);

        RaceGoal saved = service.createGoal(ATHLETE, goal(null, null, "race-1"));

        assertThat(saved.getRaceId()).isEqualTo("race-1");
    }

    // --- update ---

    @Test
    void updateGoal_givenOwner_keepsIdOwnerAndCreatedAt() {
        RaceGoal existing = goal("g1", ATHLETE, null);
        LocalDateTime created = LocalDateTime.of(2026, 1, 1, 10, 0);
        existing.setCreatedAt(created);
        when(repository.findById("g1")).thenReturn(Optional.of(existing));
        RaceGoal update = goal("ignored", OTHER, "race-9");
        update.setTitle("New title");
        update.setCreatedAt(LocalDateTime.of(2030, 1, 1, 0, 0));

        RaceGoal saved = service.updateGoal("g1", ATHLETE, update);

        assertThat(saved.getId()).isEqualTo("g1");
        assertThat(saved.getAthleteId()).isEqualTo(ATHLETE);
        assertThat(saved.getCreatedAt()).isEqualTo(created);
        assertThat(saved.getTitle()).isEqualTo("New title");
        assertThat(saved.getRaceId()).isEqualTo("race-9");
    }

    @Test
    void updateGoal_givenOtherAthletesGoal_throwsForbidden() {
        when(repository.findById("g1")).thenReturn(Optional.of(goal("g1", OTHER, null)));

        assertThatThrownBy(() -> service.updateGoal("g1", ATHLETE, new RaceGoal()))
                .isInstanceOf(ForbiddenOperationException.class);
        verify(repository, never()).save(any());
    }

    @Test
    void updateGoal_givenUnknownId_throwsNotFound() {
        when(repository.findById("missing")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.updateGoal("missing", ATHLETE, new RaceGoal()))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    // --- delete ---

    @Test
    void deleteGoal_givenOwner_deletes() {
        when(repository.findById("g1")).thenReturn(Optional.of(goal("g1", ATHLETE, null)));

        service.deleteGoal("g1", ATHLETE);

        verify(repository).deleteById("g1");
    }

    @Test
    void deleteGoal_givenOtherAthletesGoal_throwsForbiddenAndKeepsGoal() {
        when(repository.findById("g1")).thenReturn(Optional.of(goal("g1", OTHER, null)));

        assertThatThrownBy(() -> service.deleteGoal("g1", ATHLETE))
                .isInstanceOf(ForbiddenOperationException.class);
        verify(repository, never()).deleteById(anyString());
    }

    @Test
    void deleteGoal_givenUnknownId_throwsNotFound() {
        when(repository.findById("missing")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.deleteGoal("missing", ATHLETE))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    // --- get ---

    @Test
    void getGoal_givenOwnerAndLinkedRace_embedsRaceAndLinkedSession() {
        when(repository.findById("g1")).thenReturn(Optional.of(goal("g1", ATHLETE, "race-1")));
        when(raceService.getRaceById("race-1")).thenReturn(race("race-1", "2026-06-01"));
        when(sessionRepository.findRaceEffortsByUserId(ATHLETE))
                .thenReturn(List.of(raceEffort("s1", "race-1", LocalDateTime.now())));

        RaceGoalResponse response = service.getGoal("g1", ATHLETE);

        assertThat(response.raceDate()).isEqualTo("2026-06-01");
        assertThat(response.linkedSessionId()).isEqualTo("s1");
    }

    @Test
    void getGoal_givenOtherAthletesGoal_throwsForbidden() {
        when(repository.findById("g1")).thenReturn(Optional.of(goal("g1", OTHER, null)));

        assertThatThrownBy(() -> service.getGoal("g1", ATHLETE))
                .isInstanceOf(ForbiddenOperationException.class);
    }

    @Test
    void getGoal_givenUnknownId_throwsNotFound() {
        when(repository.findById("missing")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.getGoal("missing", ATHLETE))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void getGoal_givenLinkedRaceDeleted_returnsGoalWithoutRace() {
        when(repository.findById("g1")).thenReturn(Optional.of(goal("g1", ATHLETE, "gone")));
        when(raceService.getRaceById("gone")).thenThrow(new NoSuchElementException("Race not found"));

        RaceGoalResponse response = service.getGoal("g1", ATHLETE);

        assertThat(response.race()).isNull();
        assertThat(response.raceDate()).isNull();
        assertThat(response.raceId()).isEqualTo("gone");
    }

    // --- list ---

    @Test
    void getGoalsForAthlete_givenMixedDates_sortsByRaceDateWithUndatedLast() {
        when(repository.findByAthleteId(ATHLETE)).thenReturn(List.of(
                goal("undated", ATHLETE, null),
                goal("late", ATHLETE, "r-late"),
                goal("early", ATHLETE, "r-early")));
        when(raceService.getRaceById("r-late")).thenReturn(race("r-late", "2026-09-01"));
        when(raceService.getRaceById("r-early")).thenReturn(race("r-early", "2026-03-01"));

        List<RaceGoalResponse> goals = service.getGoalsForAthlete(ATHLETE);

        assertThat(goals).extracting(RaceGoalResponse::id).containsExactly("early", "late", "undated");
    }

    @Test
    void getGoalsForAthlete_givenSeveralRaceEfforts_linksEarliestSessionPerRace() {
        when(repository.findByAthleteId(ATHLETE)).thenReturn(List.of(goal("g1", ATHLETE, "race-1")));
        when(raceService.getRaceById("race-1")).thenReturn(race("race-1", "2026-06-01"));
        LocalDateTime t0 = LocalDateTime.of(2026, 6, 1, 8, 0);
        when(sessionRepository.findRaceEffortsByUserId(ATHLETE)).thenReturn(List.of(
                raceEffort("bike", "race-1", t0.plusHours(1)),
                raceEffort("no-date", "race-1", null),
                raceEffort("swim", "race-1", t0),
                raceEffort("unlinked", null, t0.minusHours(5))));

        List<RaceGoalResponse> goals = service.getGoalsForAthlete(ATHLETE);

        assertThat(goals).singleElement()
                .extracting(RaceGoalResponse::linkedSessionId).isEqualTo("swim");
    }

    @Test
    void getGoalsForAthlete_givenNoGoals_returnsEmpty() {
        when(repository.findByAthleteId(ATHLETE)).thenReturn(List.of());

        assertThat(service.getGoalsForAthlete(ATHLETE)).isEmpty();
    }

    // --- link ---

    @Test
    void linkToRace_givenOwner_setsRaceId() {
        when(repository.findById("g1")).thenReturn(Optional.of(goal("g1", ATHLETE, null)));

        RaceGoal saved = service.linkToRace("g1", ATHLETE, "race-5");

        assertThat(saved.getRaceId()).isEqualTo("race-5");
    }

    @Test
    void linkToRace_givenOtherAthletesGoal_throwsForbidden() {
        when(repository.findById("g1")).thenReturn(Optional.of(goal("g1", OTHER, null)));

        assertThatThrownBy(() -> service.linkToRace("g1", ATHLETE, "race-5"))
                .isInstanceOf(ForbiddenOperationException.class);
        verify(repository, never()).save(any());
    }

    @Test
    void linkToRace_givenUnknownGoal_throwsNotFound() {
        when(repository.findById("missing")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.linkToRace("missing", ATHLETE, "race-5"))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    // --- race lookups ---

    @Test
    void findRacesForAthleteOnDate_givenGoalsOnVariousDates_returnsOnlyMatchingExistingRaces() {
        when(repository.findByAthleteId(ATHLETE)).thenReturn(List.of(
                goal("g1", ATHLETE, "today"),
                goal("g2", ATHLETE, "other-day"),
                goal("g3", ATHLETE, null),
                goal("g4", ATHLETE, "deleted")));
        when(raceService.getRaceById("today")).thenReturn(race("today", "2026-05-10"));
        when(raceService.getRaceById("other-day")).thenReturn(race("other-day", "2026-05-11"));
        when(raceService.getRaceById("deleted")).thenThrow(new NoSuchElementException());

        List<Race> races = service.findRacesForAthleteOnDate(ATHLETE, LocalDate.of(2026, 5, 10));

        assertThat(races).extracting(Race::getId).containsExactly("today");
    }

    @Test
    void isRaceInGoals_delegatesToRepository() {
        when(repository.existsByAthleteIdAndRaceId(ATHLETE, "race-1")).thenReturn(true);

        assertThat(service.isRaceInGoals(ATHLETE, "race-1")).isTrue();
    }

    @Test
    void findGoalRace_givenNullOrBlankRaceId_returnsNullWithoutLookup() {
        assertThat(service.findGoalRace(ATHLETE, null)).isNull();
        assertThat(service.findGoalRace(ATHLETE, "  ")).isNull();
        verify(repository, never()).existsByAthleteIdAndRaceId(anyString(), anyString());
    }

    @Test
    void findGoalRace_givenRaceNotInGoals_returnsNull() {
        when(repository.existsByAthleteIdAndRaceId(ATHLETE, "race-1")).thenReturn(false);

        assertThat(service.findGoalRace(ATHLETE, "race-1")).isNull();
        verify(raceService, never()).getRaceById(anyString());
    }

    @Test
    void findGoalRace_givenRaceInGoals_returnsRace() {
        when(repository.existsByAthleteIdAndRaceId(ATHLETE, "race-1")).thenReturn(true);
        when(raceService.getRaceById("race-1")).thenReturn(race("race-1", "2026-06-01"));

        assertThat(service.findGoalRace(ATHLETE, "race-1")).extracting(Race::getId).isEqualTo("race-1");
    }

    @Test
    void findGoalRace_givenGoalRaceDeleted_returnsNull() {
        when(repository.existsByAthleteIdAndRaceId(ATHLETE, "race-1")).thenReturn(true);
        when(raceService.getRaceById("race-1")).thenThrow(new NoSuchElementException());

        assertThat(service.findGoalRace(ATHLETE, "race-1")).isNull();
    }

    @Test
    void toResponse_givenGoal_usesGoalOwnersRaceEfforts() {
        RaceGoal g = goal("g1", ATHLETE, "race-1");
        when(raceService.getRaceById("race-1")).thenReturn(race("race-1", "2026-06-01"));
        when(sessionRepository.findRaceEffortsByUserId(ATHLETE))
                .thenReturn(List.of(raceEffort("s1", "race-1", LocalDateTime.now())));

        RaceGoalResponse response = service.toResponse(g);

        assertThat(response.linkedSessionId()).isEqualTo("s1");
        ArgumentCaptor<String> userCaptor = ArgumentCaptor.forClass(String.class);
        verify(sessionRepository).findRaceEffortsByUserId(userCaptor.capture());
        assertThat(userCaptor.getValue()).isEqualTo(ATHLETE);
    }
}
