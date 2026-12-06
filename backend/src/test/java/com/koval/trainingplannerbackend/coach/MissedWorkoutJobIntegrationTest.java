package com.koval.trainingplannerbackend.coach;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.Instant;
import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.assertEquals;

class MissedWorkoutJobIntegrationTest extends BaseIntegrationTest {

    private static final LocalDate TODAY = LocalDate.of(2026, 12, 6);
    /** 10:00 UTC: 11:00 on the 6th in Brussels, 23:00 on the 5th in Pago Pago, 00:00 on the 7th in Kiritimati. */
    private static final Instant NOW = Instant.parse("2026-12-06T10:00:00Z");

    @Autowired private MissedWorkoutJob job;
    @Autowired private ScheduledWorkoutRepository repository;
    @Autowired private UserRepository userRepository;

    private ScheduledWorkout save(LocalDate date, ScheduleStatus status) {
        return save("ath-1", date, status);
    }

    private ScheduledWorkout save(String athleteId, LocalDate date, ScheduleStatus status) {
        ScheduledWorkout sw = new ScheduledWorkout();
        sw.setAthleteId(athleteId);
        sw.setTrainingId("t-1");
        sw.setScheduledDate(date);
        sw.setStatus(status);
        return repository.save(sw);
    }

    private void saveUser(String id, String timeZone) {
        User user = new User();
        user.setId(id);
        user.setTimeZone(timeZone);
        userRepository.save(user);
    }

    private ScheduleStatus statusOf(ScheduledWorkout sw) {
        return repository.findById(sw.getId()).orElseThrow().getStatus();
    }

    @Test
    void markOverdueAsMissed_givenPendingBeforeYesterday_marksOnlyThoseMissed() {
        ScheduledWorkout old = save(TODAY.minusDays(3), ScheduleStatus.PENDING);
        ScheduledWorkout yesterday = save(TODAY.minusDays(1), ScheduleStatus.PENDING);
        ScheduledWorkout today = save(TODAY, ScheduleStatus.PENDING);
        ScheduledWorkout oldCompleted = save(TODAY.minusDays(5), ScheduleStatus.COMPLETED);
        ScheduledWorkout oldSkipped = save(TODAY.minusDays(5), ScheduleStatus.SKIPPED);

        long updated = job.markOverdueAsMissed(NOW);

        assertEquals(1, updated);
        assertEquals(ScheduleStatus.MISSED, statusOf(old));
        assertEquals(ScheduleStatus.PENDING, statusOf(yesterday));
        assertEquals(ScheduleStatus.PENDING, statusOf(today));
        assertEquals(ScheduleStatus.COMPLETED, statusOf(oldCompleted));
        assertEquals(ScheduleStatus.SKIPPED, statusOf(oldSkipped));
    }

    @Test
    void markOverdueAsMissed_usesEachAthletesLocalDate() {
        saveUser("ath-ahead", "Pacific/Kiritimati");   // UTC+14: local day is the 7th
        saveUser("ath-behind", "Pacific/Pago_Pago");   // UTC-11: local day is the 5th
        saveUser("ath-bad-zone", "Not/AZone");         // falls back to Europe/Brussels: the 6th

        ScheduledWorkout aheadYesterday = save("ath-ahead", TODAY.minusDays(1), ScheduleStatus.PENDING);
        ScheduledWorkout aheadToday = save("ath-ahead", TODAY, ScheduleStatus.PENDING);
        ScheduledWorkout behindTwoDaysAgo = save("ath-behind", TODAY.minusDays(2), ScheduleStatus.PENDING);
        ScheduledWorkout behindThreeDaysAgo = save("ath-behind", TODAY.minusDays(3), ScheduleStatus.PENDING);
        ScheduledWorkout defaultTwoDaysAgo = save("ath-bad-zone", TODAY.minusDays(2), ScheduleStatus.PENDING);
        ScheduledWorkout defaultYesterday = save("ath-bad-zone", TODAY.minusDays(1), ScheduleStatus.PENDING);

        long updated = job.markOverdueAsMissed(NOW);

        assertEquals(3, updated);
        assertEquals(ScheduleStatus.MISSED, statusOf(aheadYesterday));
        assertEquals(ScheduleStatus.PENDING, statusOf(aheadToday));
        assertEquals(ScheduleStatus.PENDING, statusOf(behindTwoDaysAgo));
        assertEquals(ScheduleStatus.MISSED, statusOf(behindThreeDaysAgo));
        assertEquals(ScheduleStatus.MISSED, statusOf(defaultTwoDaysAgo));
        assertEquals(ScheduleStatus.PENDING, statusOf(defaultYesterday));
    }

    @Test
    void markOverdueAsMissed_isIdempotent() {
        save(TODAY.minusDays(4), ScheduleStatus.PENDING);
        assertEquals(1, job.markOverdueAsMissed(NOW));
        assertEquals(0, job.markOverdueAsMissed(NOW));
    }
}
